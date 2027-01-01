use crate::{anu::Anu, pmd};
use anyhow::{bail, ensure, Context, Result};
use std::{ffi::OsString, fs, io::Write, os::windows::ffi::OsStringExt, path::PathBuf};
use windows_sys::Win32::UI::Controls::Dialogs::*;
use wry::http::{Request, Response};

pub struct Desktop {
    pub root: PathBuf,
    pub anu: Anu,
    pub startup: Option<PathBuf>,
    pub owner: isize,
    pub destinations: std::sync::Mutex<Vec<(PathBuf, std::time::SystemTime)>>,
}

type Reply = Response<Vec<u8>>;

pub fn response(status: u16, mime: &str, content: Vec<u8>) -> Reply {
    Response::builder().status(status).header("Content-Type",mime)
        .header("Content-Security-Policy","default-src 'self'; connect-src 'self'; img-src data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'")
        .header("Cache-Control","no-store")
        .body(content).unwrap()
}

// Local lookup key only. Do not expose the filesystem path to the editor.
fn publication_key(path: &std::path::Path) -> String {
    use std::hash::{Hash, Hasher};
    let mut key = std::collections::hash_map::DefaultHasher::new();
    path.to_string_lossy().to_lowercase().hash(&mut key);
    format!("{:016x}", key.finish())
}

fn open_publication(app: &Desktop, path: &std::path::Path) -> Result<Reply> {
    let path = fs::canonicalize(path)?;
    let ext = path.extension().and_then(|s|s.to_str()).unwrap_or("").to_ascii_lowercase();
    ensure!(matches!(ext.as_str(),"pmd"|"pm6"|"p65"|"akshara"),"Unsupported publication type");
    let info=fs::metadata(&path)?;
    ensure!(info.is_file() && info.len()<=128*1024*1024,"Expected a publication up to 128 MB");
    let name=path.file_name().unwrap().to_string_lossy().bytes()
        .map(|b|format!("%{b:02X}")).collect::<String>();
    let mut reply=response(200,"application/octet-stream",fs::read(&path)?);
    reply.headers_mut().insert("X-Publication",name.parse()?);
    if ext=="pmd" {
        reply.headers_mut().insert("X-Table-Key",publication_key(&path).parse()?);
        let mut paths=app.destinations.lock().map_err(|_|anyhow::anyhow!("Open unavailable"))?;
        reply.headers_mut().insert("X-Destination",paths.len().to_string().parse()?);
        paths.push((path,info.modified()?));
    }
    Ok(reply)
}

// Only resolve local TIFF basenames under the user-opened publication.
// Do not follow embedded absolute paths, directory junctions or file symlinks.
fn sibling_tiff(publication: &std::path::Path, name: &str, size: u64) -> Option<Vec<u8>> {
    use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
    use std::io::Read;
    const REPARSE: u32 = 0x400;
    let root = publication.parent()?.canonicalize().ok()?;
    let path = std::path::Path::new(name);
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if !matches!(ext.as_str(), "tif" | "tiff") || path.file_name()?.to_str()? != name
        || name.contains([':', '/', '\\', '\0']) || !(8..=8*1024*1024).contains(&size)
        || !matches!(root.components().next()?,std::path::Component::Prefix(p)
            if matches!(p.kind(),std::path::Prefix::Disk(_)|std::path::Prefix::VerbatimDisk(_))) {
        return None;
    }
    let mut found = None;
    for dir in [root.clone(), root.join("Links"), root.join("Images")] {
        let Ok(meta) = dir.symlink_metadata() else { continue };
        if !meta.is_dir() || meta.file_attributes() & REPARSE != 0 { continue; }
        let candidate = dir.join(name);
        let Ok(info) = candidate.symlink_metadata() else { continue };
        if !info.is_file() || info.len()!=size || info.file_attributes() & REPARSE != 0 { continue; }
        let file = fs::OpenOptions::new().read(true).custom_flags(0x00200000).open(candidate).ok()?;
        if file.metadata().ok()?.file_attributes() & REPARSE != 0 { continue; }
        let mut bytes = Vec::new();
        file.take(size+1).read_to_end(&mut bytes).ok()?;
        if bytes.len() as u64 != size || !(bytes.starts_with(b"II*\0") || bytes.starts_with(b"MM\0*")) { continue; }
        if found.as_ref().is_some_and(|old|old!=&bytes) { return None; }
        found=Some(bytes);
    }
    found
}

fn choose_publication(app: &Desktop) -> Result<Reply> {
    let mut buf=vec![0u16;32768];
    let filter:Vec<u16>="PageMaker publications\0*.pmd;*.pm6;*.p65\0\0".encode_utf16().collect();
    let mut dialog=OPENFILENAMEW{
        lStructSize:std::mem::size_of::<OPENFILENAMEW>() as u32,
        hwndOwner:app.owner as _, lpstrFilter:filter.as_ptr(),
        lpstrFile:buf.as_mut_ptr(),nMaxFile:buf.len() as u32,
        Flags:OFN_FILEMUSTEXIST|OFN_PATHMUSTEXIST|OFN_NOCHANGEDIR|OFN_HIDEREADONLY,
        ..Default::default()
    };
    if unsafe {GetOpenFileNameW(&mut dialog)}==0 {
        ensure!(unsafe{CommDlgExtendedError()}==0,"Open dialog failed");
        return Ok(response(204,"text/plain",vec![]));
    }
    let end=buf.iter().position(|&c|c==0).unwrap_or(buf.len());
    open_publication(app,&PathBuf::from(OsString::from_wide(&buf[..end])))
}

fn save(app: &Desktop, bytes: &[u8], token: Option<usize>, new_copy: bool) -> Result<Reply> {
    ensure!(!new_copy || token.is_none(), "Choose a new file for the working copy");
    ensure!(bytes.starts_with(&[208,207,17,224,161,177,26,225]), "Expected a PageMaker compound file");
    let mut destinations = app.destinations.lock().map_err(|_| anyhow::anyhow!("Save unavailable"))?;
    // An opaque index can only refer to a path chosen in the native dialog.
    if let Some(i) = token {
        let (path, saved) = destinations.get_mut(i).context("Use Save As to select a file")?;
        ensure!(fs::metadata(&*path).and_then(|m| m.modified()).ok() == Some(*saved),
            "The file changed outside this tab. Use Save As to avoid overwriting changes.");
        let mut reply = write_publication(path.clone(), bytes, "pmd")?;
        reply.headers_mut().insert("X-Table-Key",publication_key(path).parse()?);
        *saved = fs::metadata(&*path)?.modified()?;
        return Ok(reply);
    }
    let owner = app.owner;
    let mut buf = vec![0u16; 32768];
    let filter: Vec<u16> = "PageMaker publication\0*.pmd\0\0".encode_utf16().collect();
    let extension = "pmd";
    let ext: Vec<u16> = format!("{extension}\0").encode_utf16().collect();
    let mut dialog = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        hwndOwner: owner as _,
        lpstrFile: buf.as_mut_ptr(),
        nMaxFile: buf.len() as u32,
        lpstrFilter: filter.as_ptr(),
        lpstrDefExt: ext.as_ptr(),
        Flags: OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR | OFN_OVERWRITEPROMPT,
        ..Default::default()
    };
    // The dialog is synchronous. Its UTF-16 buffers live through the call.
    if unsafe { GetSaveFileNameW(&mut dialog) } == 0 {
        ensure!(unsafe { CommDlgExtendedError() } == 0, "Save dialog failed");
        return Ok(response(204, "text/plain", vec![]));
    }
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let path = PathBuf::from(OsString::from_wide(&buf[..end]));
    let mut result = if new_copy {
        write_copy(&path, bytes)?
    } else {
        write_publication(path.clone(), bytes, extension)?
    };
    result.headers_mut().insert("X-Destination", destinations.len().to_string().parse()?);
    result.headers_mut().insert("X-Table-Key",publication_key(&fs::canonicalize(&path)?).parse()?);
    let modified = fs::metadata(&path)?.modified()?;
    destinations.push((path,modified));
    Ok(result)
}

fn write_copy(path: &std::path::Path, bytes: &[u8]) -> Result<Reply> {
    ensure!(path.extension().is_some_and(|e| e.eq_ignore_ascii_case("pmd")), "Save with the .pmd extension");
    let mut tmp = tempfile::NamedTempFile::new_in(path.parent().context("Missing folder")?)?;
    tmp.write_all(bytes)?;
    tmp.as_file().sync_all()?;
    tmp.persist_noclobber(path).context("Cannot create working copy. Choose an unused file name in a writable folder.")?;
    Ok(response(200, "text/plain; charset=utf-8", path.file_name().unwrap().to_string_lossy().as_bytes().to_vec()))
}

fn write_publication(path: PathBuf, bytes: &[u8], extension: &str) -> Result<Reply> {
    ensure!(
        path.extension()
            .is_some_and(|e| e.eq_ignore_ascii_case(extension)),
        "Save with the .{extension} extension"
    );
    let mut tmp = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
    tmp.write_all(bytes)?;
    tmp.as_file().sync_all()?;
    if path.exists() {
        // Keep one previous version, atomically, before touching the live PMD.
        let mut backup=tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
        let mut original=fs::File::open(&path)?;
        if original.metadata()?.len()==bytes.len() as u64 {
            use std::io::{Read,Seek};
            let mut data=Vec::with_capacity(bytes.len());
            original.read_to_end(&mut data)?;
            if data==bytes {
                return Ok(response(200,"text/plain; charset=utf-8",path.file_name().unwrap().to_string_lossy().as_bytes().to_vec()));
            }
            original.rewind()?;
        }
        std::io::copy(&mut original,&mut backup)?;
        backup.as_file().sync_all()?;
        backup.persist(path.with_extension("pmd.bak")).context("Could not create the .pmd.bak recovery copy")?;
    }
    tmp.persist(&path)?;
    Ok(response(
        200,
        "text/plain; charset=utf-8",
        path.file_name()
            .unwrap()
            .to_string_lossy()
            .as_bytes()
            .to_vec(),
    ))
}

#[test]
fn save_and_replace_pmd() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let path = tmp.path().join("Publication.PMD");
    let data = include_bytes!("../sample.pmd");
    let copy = tmp.path().join("Working.PMD");
    write_copy(&copy, data)?;
    assert!(write_copy(&copy, b"must not replace").is_err());
    assert_eq!(fs::read(&copy)?, data);
    let saved = write_publication(path.clone(), data, "pmd")?;
    assert_eq!(saved.body(), b"Publication.PMD");
    assert_eq!(fs::read(&path)?, data);
    fs::write(&path, b"old contents")?;
    write_publication(path.clone(), data, "pmd")?;
    assert_eq!(fs::read(&path)?, data);
    write_publication(path.clone(), data, "pmd")?;
    assert_eq!(fs::read(path.with_extension("pmd.bak"))?,b"old contents");
    assert!(write_publication(path.clone(), b"wrong extension", "akshara").is_err());
    assert_eq!(fs::read(&path)?, data);
    Ok(())
}

impl Desktop {
    pub fn route(&self, req: Request<Vec<u8>>) -> Result<Reply> {
        let json = "application/json";
        let (mime, bytes) = match (req.method().as_str(), req.uri().path()) {
            ("POST", "/voice") => {
                ensure!(req.headers().get("X-Akshara-Voice").is_some_and(|v|v=="1"), "Missing voice header");
                return Ok(response(200,"text/plain; charset=utf-8",crate::voice::recognize(&self.root,req.body())?.into_bytes()));
            }
            ("GET", "/voice.js") => ("text/javascript", include_bytes!("../voice.js").to_vec()),
            ("GET", "/mic.js") => ("text/javascript", include_bytes!("../mic.js").to_vec()),
            ("GET", "/") => (
                "text/html; charset=utf-8",
                include_bytes!("../index.html").to_vec(),
            ),
            ("GET", "/style.css") => ("text/css", include_bytes!("../style.css").to_vec()),
            ("GET", "/sample.pmd") => ("application/octet-stream", include_bytes!("../sample.pmd").to_vec()),
            ("GET", "/pmd-writer.js") => (
                "text/javascript; charset=utf-8",
                include_bytes!("../pmd-writer.js").to_vec(),
            ),
            ("GET", "/press.js") => (
                "text/javascript; charset=utf-8",
                include_bytes!("../press.js").to_vec(),
            ),
            ("GET", "/publishing.js") => (
                "text/javascript; charset=utf-8",
                include_bytes!("../publishing.js").to_vec(),
            ),
            ("GET", "/workspace.js") => ("text/javascript", include_bytes!("../workspace.js").to_vec()),
            ("GET", "/editor.js") => (
                "text/javascript; charset=utf-8",
                include_bytes!("../editor.js").to_vec(),
            ),
            ("GET", "/app.js") => (
                "text/javascript; charset=utf-8",
                include_bytes!("../app.js").to_vec(),
            ),
            ("GET", "/layouts.js") => ("text/javascript", include_bytes!("../layouts.js").to_vec()),
            ("GET", "/legacy.js") => ("text/javascript", include_bytes!("../legacy.js").to_vec()),
            ("GET", "/languages/NotoSansKannada.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansKannada.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansTamil.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansTamil.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansMalayalam.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansMalayalam.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansDevanagari.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansDevanagari.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansBengali.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansBengali.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansGujarati.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansGujarati.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansGurmukhi.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansGurmukhi.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansOriya.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansOriya.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansArabic.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansArabic.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansSinhala.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansSinhala.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansThai.ttf") => (
                "font/ttf",
                include_bytes!("../languages/NotoSansThai.ttf").to_vec(),
            ),
            ("GET", "/languages/NotoSansArmenian.ttf") => ("font/ttf", include_bytes!("../languages/NotoSansArmenian.ttf").to_vec()),
            ("GET", "/languages/NotoSansBrahmi.ttf") => ("font/ttf", include_bytes!("../languages/NotoSansBrahmi.ttf").to_vec()),
            ("GET", "/languages/NotoSansEthiopic.ttf") => ("font/ttf", include_bytes!("../languages/NotoSansEthiopic.ttf").to_vec()),
            ("GET", "/languages/NotoSansGeorgian.ttf") => ("font/ttf", include_bytes!("../languages/NotoSansGeorgian.ttf").to_vec()),
            ("GET", "/languages/NotoSansHebrew.ttf") => ("font/ttf", include_bytes!("../languages/NotoSansHebrew.ttf").to_vec()),
            ("GET", "/languages/NotoSansKhmer.ttf") => ("font/ttf", include_bytes!("../languages/NotoSansKhmer.ttf").to_vec()),
            ("GET", "/languages/NotoSansLao.ttf") => ("font/ttf", include_bytes!("../languages/NotoSansLao.ttf").to_vec()),
            ("GET", "/languages/NotoSansMyanmar.ttf") => ("font/ttf", include_bytes!("../languages/NotoSansMyanmar.ttf").to_vec()),
            ("GET", "/NotoSerifTelugu.ttf") => (
                "font/ttf",
                include_bytes!("../NotoSerifTelugu.ttf").to_vec(),
            ),
            ("GET", "/legacy") => (json, serde_json::to_vec(&self.anu.manifest())?),
            ("GET", path) if path.starts_with("/font/") => {
                let index = path[6..].parse::<usize>()?;
                let Some(path) = self.anu.fonts.values().nth(index) else {
                    bail!("Font not found")
                };
                ("font/ttf", fs::read(path)?)
            }
            ("GET", "/startup") => return match &self.startup {
                Some(path)=>open_publication(self,path),
                None=>Ok(response(204,"text/plain",vec![]))
            },
            ("POST", "/open-pmd") => return choose_publication(self),
            ("POST", "/linked-tiff") => {
                let i=req.headers().get("X-Destination").context("Missing publication")?.to_str()?.parse::<usize>()?;
                let path=self.destinations.lock().map_err(|_|anyhow::anyhow!("Open unavailable"))?
                    .get(i).context("Unknown publication")?.0.clone();
                let (name,size):(String,u64)=serde_json::from_slice(req.body())?;
                return Ok(match sibling_tiff(&path,&name,size) {
                    Some(data)=>response(200,"image/tiff",data),
                    None=>response(204,"text/plain",vec![]),
                });
            }
            ("GET", "/recent-pmd") => {
                let i=req.headers().get("X-Destination").context("Missing publication")?.to_str()?.parse::<usize>()?;
                let path=self.destinations.lock().map_err(|_|anyhow::anyhow!("Open unavailable"))?
                    .get(i).context("Unknown publication")?.0.clone();
                return open_publication(self,&path);
            }
            ("GET", "/profiles") => (json, serde_json::to_vec(&crate::press::profiles())?),
            ("POST", "/inks") => ("application/octet-stream", crate::press::inks(req.body())?),
            ("POST", "/import") => (
                json,
                serde_json::to_vec(&pmd::convert(&self.root, req.body(), &self.anu)?)?,
            ),
            ("POST", "/save-pmd") => {
                let token = req.headers().get("X-Destination").map(|v| v.to_str()?.parse::<usize>().map_err(anyhow::Error::from)).transpose()?;
                return save(self, req.body(), token, req.headers().contains_key("X-New-Copy"))
            }
            _ => return Ok(response(404, "text/plain", vec![])),
        };
        Ok(response(200, mime, bytes))
    }
}

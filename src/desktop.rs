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

fn save(app: &Desktop, bytes: &[u8], token: Option<usize>) -> Result<Reply> {
    ensure!(bytes.starts_with(&[208,207,17,224,161,177,26,225]), "Expected a PageMaker compound file");
    let mut destinations = app.destinations.lock().map_err(|_| anyhow::anyhow!("Save unavailable"))?;
    // An opaque index can only refer to a path chosen in the native dialog.
    if let Some(i) = token {
        let (path, saved) = destinations.get_mut(i).context("Use Save As to select a file")?;
        ensure!(fs::metadata(&*path).and_then(|m| m.modified()).ok() == Some(*saved),
            "The file changed outside this tab. Use Save As to avoid overwriting changes.");
        let reply = write_publication(path.clone(), bytes, "pmd")?;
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
    let mut result = write_publication(path.clone(), bytes, extension)?;
    result.headers_mut().insert("X-Destination", destinations.len().to_string().parse()?);
    let modified = fs::metadata(&path)?.modified()?;
    destinations.push((path,modified));
    Ok(result)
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
    let saved = write_publication(path.clone(), data, "pmd")?;
    assert_eq!(saved.body(), b"Publication.PMD");
    assert_eq!(fs::read(&path)?, data);
    fs::write(&path, b"old contents")?;
    write_publication(path.clone(), data, "pmd")?;
    assert_eq!(fs::read(&path)?, data);
    assert!(write_publication(path.clone(), b"wrong extension", "akshara").is_err());
    assert_eq!(fs::read(&path)?, data);
    Ok(())
}

impl Desktop {
    pub fn route(&self, req: Request<Vec<u8>>) -> Result<Reply> {
        let json = "application/json";
        let (mime, bytes) = match (req.method().as_str(), req.uri().path()) {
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
            ("GET", "/startup") => {
                let Some(path) = &self.startup else {
                    return Ok(response(204, "text/plain", vec![]));
                };
                let ext = path
                    .extension()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_ascii_lowercase();
                ensure!(
                    matches!(ext.as_str(), "pmd" | "pm6" | "p65" | "akshara"),
                    "Unsupported publication type"
                );
                let name = path
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .bytes()
                    .map(|b| format!("%{b:02X}"))
                    .collect::<String>();
                let mut r = response(200, "application/octet-stream", fs::read(path)?);
                r.headers_mut().insert("X-Publication", name.parse()?);
                return Ok(r);
            }
            ("GET", "/profiles") => (json, serde_json::to_vec(&crate::press::profiles())?),
            ("POST", "/inks") => ("application/octet-stream", crate::press::inks(req.body())?),
            ("POST", "/import") => (
                json,
                serde_json::to_vec(&pmd::convert(&self.root, req.body(), &self.anu)?)?,
            ),
            ("POST", "/save-pmd") => {
                let token = req.headers().get("X-Destination").map(|v| v.to_str()?.parse::<usize>().map_err(anyhow::Error::from)).transpose()?;
                return save(self, req.body(), token)
            }
            _ => return Ok(response(404, "text/plain", vec![])),
        };
        Ok(response(200, mime, bytes))
    }
}

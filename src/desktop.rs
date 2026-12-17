use crate::{anu::Anu, pmd};
use anyhow::{bail, ensure, Result};
use std::{ffi::OsString, fs, io::Write, os::windows::ffi::OsStringExt, path::PathBuf};
use windows_sys::Win32::UI::Controls::Dialogs::*;
use wry::http::{Request, Response};

pub struct Desktop {
    pub root: PathBuf,
    pub anu: Anu,
    pub startup: Option<PathBuf>,
    pub owner: isize,
}

type Reply = Response<Vec<u8>>;

pub fn response(status: u16, mime: &str, content: Vec<u8>) -> Reply {
    Response::builder().status(status).header("Content-Type",mime)
        .header("Content-Security-Policy","default-src 'self'; connect-src 'self' https://raw.githubusercontent.com/notofonts/noto-fonts/; img-src data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'")
        .header("Cache-Control","no-store")
        .body(content).unwrap()
}

fn save(owner: isize, bytes: &[u8], pmd: bool) -> Result<Reply> {
    let mut buf = vec![0u16; 32768];
    let filter: Vec<u16> = if pmd {
        "PageMaker publication\0*.pmd\0\0"
    } else {
        "Akshara publication\0*.akshara\0\0"
    }
    .encode_utf16()
    .collect();
    let extension = if pmd { "pmd" } else { "akshara" };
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
    write_publication(path, bytes, extension)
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
            ("GET", "/pmd-blank") => {
                // Use the installed publication template only on the user's computer.
                let path = PathBuf::from(std::env::var_os("WINDIR").unwrap_or_default())
                    .join(r"ShellNew\PageMaker.pmd");
                if !path.is_absolute() || fs::metadata(&path).map(|m| m.len()).ok() != Some(62976) {
                    return Ok(response(204, "text/plain", vec![]));
                }
                ("application/octet-stream", fs::read(path)?)
            }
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
            ("POST", "/save") => return save(self.owner, req.body(), false),
            ("POST", "/save-pmd") => return save(self.owner, req.body(), true),
            _ => return Ok(response(404, "text/plain", vec![])),
        };
        Ok(response(200, mime, bytes))
    }
}

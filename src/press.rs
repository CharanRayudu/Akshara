use anyhow::{ensure, Context, Result};
use std::{os::windows::ffi::OsStrExt, path::PathBuf};
use windows_sys::Win32::UI::ColorSystem::*;

fn directory() -> PathBuf {
    PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into()))
        .join("System32/spool/drivers/color")
}
pub fn profiles() -> Vec<String> {
    use std::io::Read;
    let mut list = vec![];
    for entry in std::fs::read_dir(directory())
        .into_iter()
        .flatten()
        .flatten()
    {
        let path = entry.path();
        if !path
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case("icm") || x.eq_ignore_ascii_case("icc"))
        {
            continue;
        }
        let mut header = [0; 40];
        if std::fs::File::open(&path)
            .and_then(|mut f| f.read_exact(&mut header))
            .is_ok()
            && &header[16..20] == b"CMYK"
            && &header[36..40] == b"acsp"
        {
            list.push(entry.file_name().to_string_lossy().to_string())
        }
    }
    list.sort();
    list
}
struct Handle(isize);
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            CloseColorProfile(self.0);
        }
    }
}
fn profile(name: &str) -> Result<Handle> {
    let mut filename: Vec<u16> = directory()
        .join(name)
        .as_os_str()
        .encode_wide()
        .chain([0])
        .collect();
    let p = PROFILE {
        dwType: PROFILE_FILENAME,
        pProfileData: filename.as_mut_ptr().cast(),
        cbDataSize: (filename.len() * 2) as u32,
    };
    // OPEN_EXISTING and FILE_SHARE_READ. Paths come only from the color directory.
    let h = unsafe { OpenColorProfileW(&p, PROFILE_READ, 1, 3) };
    ensure!(h != 0, "Cannot open color profile {name}");
    Ok(Handle(h))
}
pub fn inks(data: &[u8]) -> Result<Vec<u8>> {
    let (name, bytes) = data
        .split_at_checked(
            data.iter()
                .position(|c| *c == 0)
                .context("Missing color profile")?,
        )
        .unwrap();
    let bytes = &bytes[1..];
    ensure!(
        bytes.len() % 3 == 0 && bytes.len() <= 3 * 262144 && !bytes.is_empty(),
        "Unexpected RGB buffer size"
    );
    let name = std::str::from_utf8(name)?;
    ensure!(
        profiles().iter().any(|v| v == name),
        "Install the CMYK profile in Windows and try again"
    );
    let rgb = profile("sRGB Color Space Profile.icm")?;
    let cmyk = profile(name)?;
    let input: Vec<COLOR> = bytes
        .chunks_exact(3)
        .map(|c| COLOR {
            rgb: RGBCOLOR {
                red: 257 * c[0] as u16,
                green: 257 * c[1] as u16,
                blue: 257 * c[2] as u16,
            },
        })
        .collect();
    let mut out = vec![COLOR::default(); input.len()];
    // Both profiles and buffers remain alive until the transform has been deleted.
    unsafe {
        let t = CreateMultiProfileTransform(
            [rgb.0, cmyk.0].as_ptr(),
            2,
            &INTENT_RELATIVE_COLORIMETRIC,
            1,
            BEST_MODE,
            0,
        );
        ensure!(t != 0, "Windows could not build this ICC transform");
        let ok = TranslateColors(
            t,
            input.as_ptr(),
            input.len() as u32,
            COLOR_RGB,
            out.as_mut_ptr(),
            COLOR_CMYK,
        );
        DeleteColorTransform(t);
        ensure!(ok != 0, "Windows ICC conversion failed");
        Ok(out
            .iter()
            .flat_map(|x| {
                let c = x.cmyk;
                [c.cyan, c.magenta, c.yellow, c.black].map(|v| ((v as u32 + 128) / 257) as u8)
            })
            .collect())
    }
}
#[cfg(test)]
#[test]
fn windows_plate_conversion() {
    let list = profiles();
    if let Some(name) = list.iter().find(|s| s.eq_ignore_ascii_case("RSWOP.icm")) {
        let mut rgb = name.as_bytes().to_vec();
        rgb.extend([0, 255, 255, 255, 0, 0, 0, 255, 0, 0]);
        let c = inks(&rgb).unwrap();
        assert_eq!(c.len(), 12);
        assert!(c[7] > c[3] && c[9] > c[8]);
    }
}

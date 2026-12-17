use anyhow::{ensure, Result};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

pub struct Anu {
    pub fonts: BTreeMap<String, PathBuf>,
    pub keys: Value,
}

fn family(data: &[u8]) -> Option<String> {
    let word = |i: usize| Some(u16::from_be_bytes(data.get(i..i + 2)?.try_into().ok()?) as usize);
    for table in 0..word(4)? {
        let p = 12 + table * 16;
        if data.get(p..p + 4)? != b"name" {
            continue;
        }
        let base = u32::from_be_bytes(data.get(p + 8..p + 12)?.try_into().ok()?) as usize;
        for i in 0..word(base + 2)? {
            let rec = base + 6 + i * 12;
            if word(rec)? == 3 && word(rec + 6)? == 1 {
                let start = base + word(base + 4)? + word(rec + 10)?;
                let raw = data.get(start..start + word(rec + 8)?)?;
                let units = raw
                    .chunks_exact(2)
                    .map(|b| u16::from_be_bytes([b[0], b[1]]))
                    .collect::<Vec<_>>();
                return String::from_utf16(&units).ok();
            }
        }
    }
    None
}

fn keyboard(data: &[u8], hindi: bool) -> Result<Value> {
    ensure!(
        data.len() >= 52 && data.len() % 52 == 0,
        "Incomplete Anu table"
    );
    let mut rules = json!({});
    // Last record is an unencoded copy of the final rule.
    for (i, block) in data[..data.len() - 52].chunks_exact(52).enumerate() {
        let mut row = [0; 52];
        for (j, v) in block.iter().enumerate() {
            row[j] = v.wrapping_sub((65 + 17 * i + j) as u8);
        }
        let end = if hindi {
            50
        } else if row[42] == b':' {
            42
        } else {
            43
        };
        let key: String = row[40..end]
            .iter()
            .copied()
            .take_while(|v| *v != 0)
            .map(char::from)
            .collect();
        let mut codes = Vec::new();
        for bytes in row[..40].chunks_exact(4) {
            let code = u8::try_from(u32::from_le_bytes(bytes.try_into()?))?;
            if code != 0 {
                codes.push(code)
            }
        }
        rules[key.trim_end_matches(' ')] = json!(codes);
    }
    Ok(rules)
}

impl Anu {
    pub fn load(root: &Path) -> Self {
        let dir = root.join("Telugu typing/AnuSM");
        let mut fonts = BTreeMap::new();
        for entry in fs::read_dir(dir.join("ttf"))
            .into_iter()
            .flatten()
            .flatten()
        {
            let path = entry.path();
            if path
                .extension()
                .is_some_and(|s| s.eq_ignore_ascii_case("ttf"))
            {
                if let Some(name) = fs::read(&path).ok().and_then(|d| family(&d)) {
                    fonts.insert(name, path);
                }
            }
        }
        let mut keys = json!({});
        for (i, name) in ["doe", "apple", "modular", "roma"].iter().enumerate() {
            if let Ok(raw) = fs::read(dir.join(format!("telugu_{}.key", i + 1))) {
                if let Ok(rules) = keyboard(&raw, false) {
                    keys[*name] = rules;
                }
            }
        }
        for (lang, count) in [("kannada", 4), ("tamil", 5), ("hindi", 1)] {
            for i in 1..=count {
                let id = format!("{lang}_{i}");
                if let Ok(raw) = fs::read(dir.join(format!("{id}.key"))) {
                    if let Ok(table) = keyboard(&raw, lang == "hindi") {
                        keys[id] = table
                    }
                }
            }
        }
        Self { fonts, keys }
    }
    pub fn manifest(&self) -> Value {
        json!({"fonts":self.fonts.keys().collect::<Vec<_>>(),"keys":self.keys})
    }
}

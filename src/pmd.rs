use crate::anu::Anu;
use anyhow::{anyhow, bail, ensure, Context, Result};
use serde_json::{json, Value};
use std::{fs, os::windows::process::CommandExt, path::Path, process::Command, time::Duration};
use wait_timeout::ChildExt;

fn western(bytes: &[u8]) -> String {
    encoding_rs::WINDOWS_1252
        .decode_without_bom_handling(bytes)
        .0
        .into_owned()
}

#[derive(Default)]
struct Story {
    bounds: [f64; 4],
    angle: Option<f64>,
    raw: Vec<u8>,
    offset: usize,
    align: Option<&'static str>,
    paragraphs: Vec<Value>,
    runs: Vec<Value>,
}
impl Story {
    fn run(&mut self, args: &[&str], anu: &Anu) -> Result<()> {
        ensure!(args.len() >= 6, "Missing font properties");
        let end = self
            .offset
            .saturating_add(args[0].parse()?)
            .min(self.raw.len());
        let bytes = &self.raw[self.offset..end];
        if bytes.is_empty() {
            return Ok(());
        }
        self.offset = end;
        let name = match args.get(6) {
            Some(hex) => western(&hex::decode(hex)?),
            None => "Arial".into(),
        };
        let text = if anu.fonts.contains_key(&name) {
            bytes
                .iter()
                .map(|&b| {
                    if b > 32 {
                        char::from_u32(0xf000 + b as u32).unwrap()
                    } else {
                        char::from(b)
                    }
                })
                .collect()
        } else {
            western(bytes)
        };
        let size = args[1].parse::<f64>()?;
        let color = format!("#{:06x}", args[5].parse::<u32>()?);
        let flags = args[4].parse::<u8>()?;
        let mut run = json!({"font":name,"text":text.replace('\r',"\n"),"size":if size>0.0{size}else{12.0},
            "bold":args[2]!="0","italic":args[3]!="0","underline":flags & 1 != 0,"color":color});
        if flags & 6 != 0 {
            run["script"] = json!(if flags & 2 != 0 { "super" } else { "sub" });
        }
        self.runs.push(run);
        Ok(())
    }

    fn finish(mut self) -> Option<Value> {
        if self.offset < self.raw.len() {
            self.runs.push(json!({"font":"Arial","text":western(&self.raw[self.offset..]).replace('\r',"\n"),"size":12,"color":"#000000"}))
        }
        let mut main = self
            .runs
            .iter()
            .rev()
            .max_by_key(|r| r["text"].as_str().unwrap().chars().count())?
            .clone();
        let text: String = self
            .runs
            .iter()
            .filter_map(|r| r["text"].as_str())
            .collect();
        let [x, y, w, h] = self.bounds;
        let props = json!({"x":x,"y":y,"w":w.max(1.0),"h":h.max(1.0),"kind":"text","leading":1.14,
            "align":self.align.unwrap_or("left"),"imported":true,"text":text});
        main.as_object_mut()?.extend(props.as_object()?.clone());
        if let Some(angle) = self.angle { main["angle"] = json!(angle); }
        if let Some(first) = self.paragraphs.first() {
            for key in ["leftIndent","firstLine","rightIndent"] {
                if !first[key].is_null() { main[key] = first[key].clone(); }
            }
        }
        if self.paragraphs.len() > 1 {
            main["paragraphs"] = Value::Array(self.paragraphs);
        }
        if self.runs.len() > 1 {
            main["runs"] = Value::Array(self.runs)
        }
        Some(main)
    }
}

fn stories(stream: &str, anu: &Anu) -> Result<Vec<Vec<Value>>> {
    let mut pages: Vec<Vec<Story>> = vec![];
    for line in stream.lines().filter_map(|l| l.strip_prefix("AK ")) {
        let a = line.split_ascii_whitespace().collect::<Vec<_>>();
        if a.first() == Some(&"page") {
            pages.push(vec![]);
            continue;
        }
        if a.first() == Some(&"pasteboard") { continue; }
        let page = pages.last_mut().context("Missing page")?;
        match a.first().copied() {
            Some("box") if a.len() >= 5 => {
                page.push(Story {
                    bounds: [a[1].parse()?, a[2].parse()?, a[3].parse()?, a[4].parse()?],
                    raw: hex::decode(a.get(5).unwrap_or(&""))?,
                    ..Default::default()
                });
            }
            Some("angle") if a.len() == 2 => page.last_mut().context("Missing rotated frame")?.angle = Some(a[1].parse()?),
            Some("para") if a.len() >= 3 => {
                let story = page.last_mut().context("Missing paragraph frame")?;
                let align = match a[2] {
                    "1" => "right",
                    "2" => "center",
                    "3" | "4" => "justify",
                    _ => "left",
                };
                story.align.get_or_insert(align);
                let mut para = json!({"length":a[1].parse::<usize>()?,"align":align});
                for (k, v) in ["firstLine","leftIndent","rightIndent"].iter().zip(a.iter().skip(3)) {
                    let value = v.parse::<f64>()?;
                    if value != 0.0 { para[*k] = json!(value); }
                }
                story.paragraphs.push(para);
            }
            Some("run") => page
                .last_mut()
                .context("Missing text frame")?
                .run(&a[1..], anu)?,
            _ => bail!("Invalid PMD record"),
        }
    }
    Ok(pages
        .into_iter()
        .map(|p| p.into_iter().filter_map(Story::finish).collect())
        .collect())
}

pub fn convert(root: &Path, data: &[u8], anu: &Anu) -> Result<Value> {
    ensure!(
        !data.is_empty() && data.len() <= 128 * 1024 * 1024,
        "Select a nonempty PMD up to 128 MB"
    );
    let temp = tempfile::tempdir()?;
    let dir = temp.path();
    fs::write(dir.join("input.pmd"), data)?;
    let mut child = Command::new(root.join("ucrt64/bin/pmd2svg.exe"))
        .current_dir(dir)
        .arg("input.pmd")
        .env("AKSHARA_STORIES", "1")
        .creation_flags(0x08000000)
        .stdout(fs::File::create(dir.join("art"))?)
        .stderr(fs::File::create(dir.join("text"))?)
        .spawn()
        .context("Cannot start the PageMaker converter")?;
    match child.wait_timeout(Duration::from_secs(30))? {
        None => {
            let _ = child.kill();
            let _ = child.wait();
            bail!("PMD conversion timed out")
        }
        Some(s) => ensure!(
            s.success(),
            "Damaged, encrypted or unsupported PageMaker file"
        ),
    }
    let text = fs::read_to_string(dir.join("text"))?;
    let mut frames = stories(&text, anu)?.into_iter();
    let xml = fs::read_to_string(dir.join("art"))?;
    let mut pages = vec![];
    // Ignore the converter's XHTML doctype without enabling DTD processing.
    let xml = &xml[xml.find("<html ").context("Invalid converter output")?..];
    let doc = roxmltree::Document::parse(xml)?;
    for node in doc
        .descendants()
        .filter(|n| n.has_tag_name(("http://www.w3.org/2000/svg", "svg")))
    {
        let bounds = node
            .attribute("viewBox")
            .context("Missing page dimensions")?
            .split_ascii_whitespace()
            .map(str::parse::<f64>)
            .collect::<Result<Vec<_>, _>>()?;
        ensure!(bounds.len() == 4, "Invalid dimensions");
        let runs = frames
            .next()
            .ok_or_else(|| anyhow!("Page count mismatch"))?;
        let empty = runs.is_empty() && !node.children().any(|n| n.is_element());
        pages.push(json!({"w":bounds[2],"h":bounds[3],"frames":runs,"art":&xml[node.range()],"emptyImport":empty}));
    }
    ensure!(
        !pages.is_empty() && frames.next().is_none(),
        "No matching PMD pages"
    );
    if text.lines().any(|line| line == "AK pasteboard") {
        ensure!(pages.len() > 1, "Missing page directory");
        let board = pages.pop().unwrap();
        pages[0]["pasteboard"] = board;
    }
    Ok(Value::Array(pages))
}

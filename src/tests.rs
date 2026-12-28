use super::*;
use std::{fs, path::Path};

#[test]
fn public_sample_and_invalid_input() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let anu = anu::Anu::load(root);
    let pages = pmd::convert(root, include_bytes!("../sample.pmd"), &anu).unwrap();
    assert_eq!(pages[0]["frames"][0]["text"], "Hello");
    assert!(pages[0]["art"].as_str().unwrap().contains("svg:polygon"));
    assert!(pmd::convert(root, b"bad PMD", &anu).is_err());
}

#[test]
#[ignore = "requires local Anu assets and private publications"]
fn local_documents() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let anu = anu::Anu::load(root);
    assert_eq!(anu.fonts.len(), 105);
    for (layout, sequence) in [("apple", "suaixi"), ("doe", "lzngig")] {
        let mut result = vec![];
        for i in [0, 2, 4] {
            for key in [&sequence[i..i + 1], &sequence[i..i + 2]] {
                for code in anu.keys[layout][key].as_array().unwrap() {
                    let n = code.as_u64().unwrap();
                    if n == 8 {
                        result.pop().unwrap();
                    } else {
                        result.push(n)
                    }
                }
            }
        }
        assert_eq!(result, [96, 179, 129, 176, 81, 174, 176]);
    }
    let mut counts = vec![];
    for file in fs::read_dir(root.join("Telugu typing")).unwrap().flatten() {
        if file.path().extension().is_none_or(|e| !e.eq_ignore_ascii_case("pmd")) {
            continue;
        }
        let p = pmd::convert(root, &fs::read(file.path()).unwrap(), &anu).unwrap();
        let pages = p.as_array().unwrap();
        if !matches!(pages.len(), 17 | 41) { continue; }
        counts.push(pages.len());
        if pages.len() == 17 {
            assert!(pages[0]["pasteboard"]["frames"][0]["x"].as_f64().unwrap()>594.);
            assert_eq!(pages[10]["frames"].as_array().unwrap().len(),10);
            assert_eq!(pages[3]["frames"][0]["paragraphs"][0]["align"], "center");
            assert_eq!(pages[3]["frames"][0]["paragraphs"][1]["align"], "justify");
        }
        let frames = pages
            .iter()
            .flat_map(|p| p["frames"].as_array().unwrap())
            .collect::<Vec<_>>();
        // The working 41-page fixture gained two more stories after Adobe edits.
        assert_eq!(frames.len(), if pages.len()==17 {61} else {141});
        assert!(frames.iter().any(|f| f["text"]
            .as_str()
            .unwrap()
            .chars()
            .any(|c| (0xf020..=0xf0ff).contains(&(c as u32)))));
        assert_eq!(
            pages.iter().filter(|p| p["emptyImport"] == true).count(),
            1
        );
    }
    counts.sort();
    assert_eq!(counts, [17, 41]);
}

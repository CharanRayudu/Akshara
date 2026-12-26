//! Koyal Telugu FP32, greedy token-and-duration decoding. Input never touches disk.
use anyhow::{ensure, Context, Result};
use ort::{session::Session, value::Tensor};
use std::{fs, path::Path, sync::Mutex};

struct Voice {
    frontend: Session,
    encoder: Session,
    decoder: Session,
    tokens: Vec<String>,
}

static ENGINE: Mutex<Option<Voice>> = Mutex::new(None);

pub fn recognize(root: &Path, bytes: &[u8]) -> Result<String> {
    ensure!(
        bytes.len() % 4 == 0 && bytes.len() <= 4 * 16000 * 30,
        "Invalid audio length"
    );
    let mut engine = ENGINE
        .lock()
        .map_err(|_| anyhow::anyhow!("Restart Akshara Voice"))?;
    if engine.is_none() {
        *engine = Some(
            Voice::load(&root.join("voice"))
                .context("Cannot load Koyal FP32. Reinstall the offline Voice package.")?,
        );
    }
    let audio: Vec<_> = bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes(b.try_into().unwrap()))
        .collect();
    ensure!(audio.iter().all(|s| s.is_finite()), "Invalid audio samples");
    if audio.len() < 3200 || !audio.iter().any(|x| x.abs() > 0.002) {
        return Ok(String::new());
    }
    engine.as_mut().unwrap().decode(audio)
}

fn best(scores: &[f32]) -> usize {
    (1..scores.len()).fold(0, |a, b| if scores[b] > scores[a] { b } else { a })
}
impl Voice {
    fn load(dir: &Path) -> Result<Self> {
        ort::init_from(dir.join("onnxruntime.dll"))?.commit();
        let open = |name: &str| -> Result<Session> {
            Ok(Session::builder()?
                .with_intra_threads(6)
                .map_err(|e| anyhow::anyhow!(e.to_string()))?
                .with_inter_threads(1)
                .map_err(|e| anyhow::anyhow!(e.to_string()))?
                .commit_from_file(dir.join(name))?)
        };
        let tokens = fs::read_to_string(dir.join("vocab.txt"))?
            .lines()
            .map(|s| s.rsplit_once(' ').map_or("", |v| v.0).replace('▁', " "))
            .collect::<Vec<_>>();
        ensure!(
            tokens.len() == 513 && tokens[512] == "<blk>",
            "Invalid Telugu vocabulary"
        );
        Ok(Self {
            frontend: open("nemo80.onnx")?,
            encoder: open("encoder-model.onnx")?,
            decoder: open("decoder_joint-model.onnx")?,
            tokens,
        })
    }
    fn decode(&mut self, audio: Vec<f32>) -> Result<String> {
        let n = audio.len();
        let features = self.frontend.run(ort::inputs![
            Tensor::from_array(([1, n], audio))?,
            Tensor::from_array(([1], vec![n as i64]))?
        ])?;
        let encoded = self.encoder.run(ort::inputs![
            &features["features"],
            &features["features_lens"]
        ])?;
        let (shape, matrix) = encoded["outputs"].try_extract_tensor::<f32>()?;
        let frames = encoded["encoded_lengths"].try_extract_tensor::<i64>()?.1[0] as usize;
        ensure!(
            shape.len() == 3 && shape[0] == 1 && shape[1] == 512 && frames <= shape[2] as usize
        );
        let mut state = [vec![0f32; 640], vec![0f32; 640]];
        let (mut t, mut emitted, mut last) = (0, 0, 512);
        let mut text = String::new();
        while t < frames {
            let column = (0..512)
                .map(|i| matrix[i * shape[2] as usize + t])
                .collect::<Vec<_>>();
            let out = self.decoder.run(ort::inputs![
                Tensor::from_array(([1, 512, 1], column))?,
                Tensor::from_array(([1, 1], vec![last as i32]))?,
                Tensor::from_array(([1], vec![1i32]))?,
                Tensor::from_array(([1, 1, 640], state[0].clone()))?,
                Tensor::from_array(([1, 1, 640], state[1].clone()))?
            ])?;
            let scores = out["outputs"].try_extract_tensor::<f32>()?.1;
            ensure!(scores.len() == 518);
            let token = best(&scores[..513]);
            let step = best(&scores[513..]);
            if token != 512 {
                text.push_str(&self.tokens[token]);
                last = token;
                emitted += 1;
                state[0].copy_from_slice(out["output_states_1"].try_extract_tensor::<f32>()?.1);
                state[1].copy_from_slice(out["output_states_2"].try_extract_tensor::<f32>()?.1);
            }
            if step > 0 || token == 512 || emitted == 10 {
                t += step.max(1);
                emitted = 0;
            }
        }
        Ok(text.trim().to_string())
    }
}

# `zealakit-media-audio`

Pure-Rust audio probing (`probe_audio_bytes`), WAV/OGG/MP3 decoding (`decode_audio_to_f32`), resampling & WAV/OGG conversion (`convert_audio_bytes`), EBU R128 loudness metering/normalization (`measure_loudness`, `normalize_audio`), silence trimming (`trim_silence_pcm`), speaker-turn hints (`detect_speaker_hints`), and STT chunk splitting (`split_for_stt`). Zero `unsafe` code on native Rust builds; optional `wasm-abi` feature powers `@zealakit/media-audio` on npm.

- Crate version: `1.0.0-beta.4`
- npm counterpart: `@zealakit/media-audio`
- License: MIT (`nqhed - Huy Ed. Nguyen`)

## Install

```toml
[dependencies]
zealakit-media-audio = "1.0.0-beta.4"
```

## Example

```rust
use zealakit_media_audio::{measure_loudness, normalize_audio, NormalizeAudioOpts};

let lufs = measure_loudness(&wav_bytes)?;
let (out, meta) = normalize_audio(&wav_bytes, &NormalizeAudioOpts::default())?;
```

# `zealakit-media-video`

Pure-Rust ISO-BMFF/MP4 and WebM probing (`probe_video`), keyframe trimming (`trim_mp4_buffer`), multi-cut splicing (`splice_video_keyframe`), audio demuxing (`demux_audio_track`), zero-reencode audio assignment (`assign_audio_to_video`), `.srt`/`.vtt` subtitles, and GIF/Animated WebP export (`export_animation_from_rgba`). Zero `unsafe` code on native Rust builds; optional `wasm-abi` feature powers `@zealakit/media-video` on npm.

- Crate version: `1.0.0-beta.1`
- npm counterpart: `@zealakit/media-video`
- License: MIT (`nqhed - Huy Ed. Nguyen`)

## Install

```toml
[dependencies]
zealakit-media-video = "1.0.0-beta.1"
```

## Example

```rust
use zealakit_media_video::{assign_audio_to_video, probe_video, AssignAudioOpts};

let info = probe_video(&mp4_bytes)?;
let (muxed, meta) = assign_audio_to_video(&mp4_bytes, &audio_bytes, &AssignAudioOpts::default())?;
```

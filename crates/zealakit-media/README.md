# `zealakit-media`

Unified native Rust facade for the `@zealakit/media` processing engine: pure-Rust image, AVIF, video, and audio processing with zero `unsafe` code by default.

- Crate version: `1.0.0-beta.1`
- npm counterparts: `@zealakit/media-image`, `@zealakit/media-video`, `@zealakit/media-audio`
- License: MIT (`nqhed - Huy Ed. Nguyen`)

## Install

```toml
[dependencies]
zealakit-media = "1.0.0-beta.1"
# Optional feature flags: default = ["image", "video", "audio"], full = ["image", "avif", "video", "audio"]
```

## Example

```rust
use zealakit_media::image::{probe_image, LimitsOpts};
use zealakit_media::video::probe_video;
use zealakit_media::audio::measure_loudness;

let img = probe_image(&png_bytes, &LimitsOpts::default())?;
let vid = probe_video(&mp4_bytes)?;
let lufs = measure_loudness(&wav_bytes)?;
```

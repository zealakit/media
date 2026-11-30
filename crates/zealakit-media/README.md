# `zealakit-media`

Unified pure-Rust facade crate combining image, video, audio, optional AVIF encoding, and optional sandboxed SVG rasterization — zero C/C++/FFmpeg system dependencies, and `#![forbid(unsafe_code)]` on native Rust builds.

- **Crate version:** `1.0.0-beta.1`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)
- **Repository:** https://github.com/zealakit/media

## Install

By default, `zealakit-media` enables `image`, `video`, and `audio`:

```toml
[dependencies]
zealakit-media = "1.0.0-beta.1"
```

To also include optional AVIF encoding and SVG rasterization:

```toml
[dependencies]
zealakit-media = { version = "1.0.0-beta.1", features = ["full"] }
```

## Feature Flags & Crate Map

| Feature | Re-export module | Backing crate | Purpose |
| --- | --- | --- | --- |
| Always enabled | `zealakit_media::common` | `zealakit-media-common` | Format sniffing (`sniff_format`), EXIF parsing, limits, `MediaError` |
| `image` (default) | `zealakit_media::image` | `zealakit-media-image` | Probe, resize, crop, orient, metadata policy, redact, grid, analyze |
| `video` (default) | `zealakit_media::video` | `zealakit-media-video` | MP4/MOV/WebM probe, keyframe trim, splice, demux/mux, subtitles, GIF/WebP |
| `audio` (default) | `zealakit_media::audio` | `zealakit-media-audio` | Probe, convert, EBU R128 normalize, speech enhance, silence/STT split |
| `avif` (`full`) | `zealakit_media::avif` | `zealakit-media-image-avif` | Pure-Rust AVIF encoder |
| `svg` (`full`) | `zealakit_media::svg` | `zealakit-media-image-svg` | Sandboxed static SVG 1.1 XML validator & rasterizer |

> **Why are there separate sub-crates?**
> Use `zealakit-media` in native apps when you want one import (`zealakit_media::{image, video, audio}`). Depend on a single sub-crate (e.g. `zealakit-media-image`) if you want minimal compile time or smaller Wasm binaries.

## Quick Example

```rust
use zealakit_media::common::sniff_format;
use zealakit_media::image::{probe_image, transform_image, LimitsOpts, ResizeOpts, TransformOpts};
use zealakit_media::audio::{measure_loudness, normalize_audio, NormalizeAudioOpts};
use zealakit_media::video::probe_video;

# fn demo(img_bytes: &[u8], wav_bytes: &[u8], mp4_bytes: &[u8]) -> Result<(), zealakit_media::MediaError> {
let kind = sniff_format(img_bytes)?;
let img_meta = probe_image(img_bytes, &LimitsOpts::default())?;
let resized = transform_image(
    img_bytes,
    None,
    &TransformOpts {
        resize: Some(ResizeOpts { width: Some(800), height: None, ..Default::default() }),
        ..Default::default()
    },
)?;

let lufs = measure_loudness(wav_bytes)?;
let (normalized, _meta) = normalize_audio(wav_bytes, &NormalizeAudioOpts::default())?;
let video_info = probe_video(mp4_bytes)?;
# let _ = (kind, img_meta, resized, lufs, normalized, video_info);
# Ok(())
# }
```

With `features = ["full"]`:

```rust
# #[cfg(feature = "svg")]
# fn demo_svg(svg_bytes: &[u8]) -> Result<(), zealakit_media::MediaError> {
use zealakit_media::svg::{rasterize_svg, SvgRasterizeOpts};

let out = rasterize_svg(
    svg_bytes,
    &SvgRasterizeOpts {
        width: Some(512),
        format: Some("png".to_string()),
        ..Default::default()
    },
)?;
# let _ = out;
# Ok(())
# }
```

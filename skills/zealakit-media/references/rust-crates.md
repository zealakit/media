# Native Rust Crates Reference

All Rust crates stay pinned at `1.0.0-beta.4` (`MIT`, `nqhed - Huy Ed. Nguyen`), enforce `#![deny(clippy::unwrap_used, clippy::expect_used)]`, and use `#![forbid(unsafe_code)]` on native builds (`wasm-abi` is strictly opt-in for `wasm32-unknown-unknown`).

---

## 1. Umbrella vs Sub-Crates (Why So Many Crates?)

- Install **`zealakit-media`** (the umbrella facade crate) in application binaries or multi-domain services when you want a single dependency with clean module paths (`zealakit_media::{image, video, audio, common, avif, svg}`).
- Install a **single sub-crate** (`zealakit-media-image`, `zealakit-media-video`, `zealakit-media-audio`, etc.) in focused libraries or minimal microservices to minimize compile time and binary size.
- `zealakit-media-common` holds shared foundation types (`sniff_format`, `MediaContainer`, `MediaError`, `MediaWasmError`, EXIF IFD guard, default limits) shared across all domain crates without pulling in codecs.

### Crate Inventory

| Crate name (`crates.io`) | Workspace dir | Feature flag on `zealakit-media` | Purpose |
| --- | --- | --- | --- |
| `zealakit-media` | `crates/zealakit-media` | _(umbrella)_ | Re-exports enabled domain crates cleanly |
| `zealakit-media-common` | `crates/media-common` | Always enabled (`::common`) | Format sniffing, EXIF summary, safety limits, `MediaError` |
| `zealakit-media-image` | `crates/media-image-wasm` | `image` (default) | Probe, orient, resize, crop, adjust, redact, grid, analyze |
| `zealakit-media-image-avif` | `crates/media-image-avif-wasm` | `avif` (`full`) | Pure-Rust AVIF encoder (`encode_rgba_to_avif`) |
| `zealakit-media-image-svg` | `crates/media-image-svg-wasm` | `svg` (`full`) | Static SVG 1.1 validator (`validate_svg_safety`) & rasterizer (`rasterize_svg`) |
| `zealakit-media-video` | `crates/media-video-wasm` | `video` (default) | ISO-BMFF/WebM probe, keyframe trim, splice, demux, assign audio, SRT/VTT, GIF/WebP |
| `zealakit-media-audio` | `crates/media-audio-wasm` | `audio` (default) | Probe, decode WAV/OGG/MP3, resample, EBU R128 normalize, speech enhance, STT split |

> **Never enable `wasm-abi` manually for native apps** — it adds C-ABI memory allocation shims intended only for `scripts/build-wasm.mjs`.

---

## 2. Cargo.toml Snippets

Default (`image` + `video` + `audio` + `common`):

```toml
[dependencies]
zealakit-media = "1.0.0-beta.4"
```

Everything enabled (including AVIF & SVG rasterizer):

```toml
[dependencies]
zealakit-media = { version = "1.0.0-beta.4", features = ["full"] }
```

Image + SVG only:

```toml
[dependencies]
zealakit-media = { version = "1.0.0-beta.4", default-features = false, features = ["image", "svg"] }
```

---

## 3. Native Rust Usage Examples

```rust
use zealakit_media::common::sniff_format;
use zealakit_media::image::{probe_image, transform_image, LimitsOpts, ResizeOpts, TransformOpts};
use zealakit_media::video::{assign_audio_to_video, probe_video, AssignAudioOpts};
use zealakit_media::audio::{measure_loudness, normalize_audio, NormalizeAudioOpts};
use zealakit_media::svg::{rasterize_svg, validate_svg_safety, SvgRasterizeOpts};
use zealakit_media::MediaError;

pub fn process_assets(
    img_bytes: &[u8],
    svg_bytes: &[u8],
    mp4_bytes: &[u8],
    wav_bytes: &[u8],
) -> Result<(), MediaError> {
    let _container = sniff_format(img_bytes)?;
    let _img_meta = probe_image(img_bytes, &LimitsOpts::default())?;
    let _resized = transform_image(
        img_bytes,
        None,
        &TransformOpts {
            resize: Some(ResizeOpts { width: Some(512), height: None, ..Default::default() }),
            ..Default::default()
        },
    )?;

    validate_svg_safety(svg_bytes)?;
    let _svg_png = rasterize_svg(
        svg_bytes,
        &SvgRasterizeOpts {
            width: Some(512),
            format: Some("png".to_string()),
            ..Default::default()
        },
    )?;

    let _v_info = probe_video(mp4_bytes)?;
    let (_muxed, _mux_meta) = assign_audio_to_video(mp4_bytes, wav_bytes, &AssignAudioOpts::default())?;

    let _lufs = measure_loudness(wav_bytes)?;
    let (_norm, _norm_meta) = normalize_audio(wav_bytes, &NormalizeAudioOpts::default())?;
    Ok(())
}
```

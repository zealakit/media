# `zealakit-media-image`

Pure-Rust image probing (`probe_image`), EXIF auto-orientation, Lanczos3 resize, crop, adjustments, permanent ROI PII redaction (`redact_image`), multi-image grid compositing (`composite_image_grid`), and JPEG/PNG/WebP encoding. Zero `unsafe` code on native Rust builds; optional `wasm-abi` feature powers `@zealakit/media-image` on npm.

- Crate version: `1.0.0-beta.2`
- npm counterpart: `@zealakit/media-image`
- License: MIT (`nqhed - Huy Ed. Nguyen`)

## Install

```toml
[dependencies]
zealakit-media-image = "1.0.0-beta.2"
```

## Example

```rust
use zealakit_media_image::{probe_image, transform_image, LimitsOpts, ResizeOpts, TransformOpts};

let meta = probe_image(&bytes, &LimitsOpts::default())?;
let out = transform_image(
    &bytes,
    None,
    &TransformOpts {
        resize: Some(ResizeOpts { width: Some(512), height: None, ..Default::default() }),
        ..Default::default()
    },
)?;
```

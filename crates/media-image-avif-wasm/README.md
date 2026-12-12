# `zealakit-media-image-avif`

Pure-Rust AVIF RGBA8 encoder sidecar crate (`encode_rgba_to_avif`) for `zealakit-media-image`. Zero `unsafe` code on native Rust builds; optional `wasm-abi` feature powers the lazy AVIF encoder module in `@zealakit/media-image` on npm.

- Crate version: `1.0.0-beta.4`
- npm counterpart: `@zealakit/media-image`
- License: MIT (`nqhed - Huy Ed. Nguyen`)

## Install

```toml
[dependencies]
zealakit-media-image-avif = "1.0.0-beta.4"
```

## Example

```rust
use zealakit_media_image_avif::encode_rgba_to_avif;

let avif_bytes = encode_rgba_to_avif(&rgba, width, height, 60, false)?;
```

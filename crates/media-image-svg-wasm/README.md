# `zealakit-media-image-svg`

Sandboxed pure-Rust SVG 1.1 static XML validator and rasterizer (`crates/media-image-svg-wasm`), backing the lazy SVG sidecar in `@zealakit/media-image` (`rasterizeVector`) and the optional `svg` feature in `zealakit-media`.

- **Crate version:** `1.0.0-beta.4`
- **npm counterpart:** `@zealakit/media-image` (`rasterizeVector`)
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

## Install

```toml
[dependencies]
zealakit-media-image-svg = "1.0.0-beta.4"
```

## Example

```rust
use zealakit_media_image_svg::{rasterize_svg, validate_svg_safety, SvgRasterizeOpts};

# fn demo(svg_bytes: &[u8]) -> Result<(), zealakit_media_image_svg::MediaError> {
validate_svg_safety(svg_bytes)?;

let out = rasterize_svg(
    svg_bytes,
    &SvgRasterizeOpts {
        width: Some(512),
        format: Some("png".to_string()),
        ..Default::default()
    },
)?;
println!("Rendered {}x{} ({} bytes)", out.width, out.height, out.data.len());
# Ok(())
# }
```

Rejects `<script>`, inline event handlers (`onload=`, `onclick=`), `<foreignObject>`, and external network URLs before rasterizing SVG geometry to PNG, JPEG, or WebP.

# `zealakit-media-common`

Shared pure-Rust media primitives for the `zealakit-media` suite: container magic-byte sniffing (`sniff_format`), bounded EXIF IFD parsing (`parse_exif_summary`), default safety limits, structured `MediaError` / `MediaWasmError` types (`std::error::Error` + `Display`), and optional linear-memory Wasm ABI (`wasm-abi` feature).

- Crate version: `1.0.0-beta.4`
- License: MIT (`nqhed - Huy Ed. Nguyen`)
- Repository: https://github.com/zealakit/media

## Install

```toml
[dependencies]
zealakit-media-common = "1.0.0-beta.4"
```

## Example

```rust
use zealakit_media_common::{sniff_format, MediaContainer};

let container = sniff_format(&bytes)?;
if container == MediaContainer::Png {
    println!("Detected PNG");
}
```

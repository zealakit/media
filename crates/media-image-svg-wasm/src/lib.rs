#![deny(clippy::unwrap_used, clippy::expect_used)]
#![cfg_attr(not(feature = "wasm-abi"), forbid(unsafe_code))]
#![cfg_attr(feature = "wasm-abi", deny(unsafe_code))]

pub mod rasterize;
pub mod sanitize;

pub use rasterize::{rasterize_svg, RasterizedSvg, SvgRasterizeOpts};
pub use sanitize::validate_svg_safety;
pub use zealakit_media_common::{MediaDomain, MediaError, MediaWasmError};

#[cfg(feature = "wasm-abi")]
pub use zealakit_media_common::wasm_abi::{alloc_bytes, dealloc_bytes, result_header_ptr};

#[cfg(feature = "wasm-abi")]
use zealakit_media_common::wasm_abi::{with_input_bytes, write_err, write_ok};

use serde_json::json;

pub fn run_rasterize_svg(
    bytes: &[u8],
    opts_bytes: &[u8],
) -> Result<(Vec<u8>, Vec<u8>), MediaWasmError> {
    let opts: SvgRasterizeOpts = if opts_bytes.is_empty() {
        SvgRasterizeOpts::default()
    } else {
        serde_json::from_slice(opts_bytes)
            .map_err(|_| MediaWasmError::svg_rasterize_unsafe("invalid rasterize options"))?
    };
    let res = rasterize_svg(bytes, &opts)?;
    let meta = serde_json::to_vec(&json!({
        "format": res.format,
        "mimeType": res.mime_type,
        "width": res.width,
        "height": res.height,
        "byteLength": res.data.len(),
        "metadataStripped": true,
    }))
    .unwrap_or_default();
    Ok((res.data, meta))
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn img_rasterize_svg(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    with_input_bytes(ptr, len, |bytes| {
        with_input_bytes(opts_ptr, opts_len, |opts| match run_rasterize_svg(bytes, opts) {
            Ok((out, meta)) => write_ok(out, meta),
            Err(err) => write_err(&err),
        })
    })
}

#![deny(clippy::unwrap_used, clippy::expect_used, unsafe_code)]

use media_common::error::{MediaDomain, MediaWasmError};
use media_common::wasm_abi::{with_input_bytes, write_err, write_ok};
use ravif::{Encoder, Img};
use rgb::RGBA8;
use serde_json::json;

pub use media_common::wasm_abi::{alloc_bytes, dealloc_bytes, result_header_ptr};

pub fn encode_rgba_to_avif(
    rgba: &[u8],
    width: u32,
    height: u32,
    quality: u8,
    lossless: bool,
) -> Result<Vec<u8>, MediaWasmError> {
    let expected_len = (width as usize)
        .checked_mul(height as usize)
        .and_then(|px| px.checked_mul(4))
        .ok_or_else(|| MediaWasmError::dimensions_exceeded(width, height, 16_384, 100_000_000))?;
    if rgba.len() != expected_len || width == 0 || height == 0 {
        return Err(MediaWasmError::new(
            "MD2004_CORRUPT_IMAGE",
            MediaDomain::Image,
            false,
            "Invalid RGBA buffer dimensions for AVIF encode.",
            json!({ "width": width, "height": height, "byteLength": rgba.len() }),
        ));
    }
    let pixels: Vec<RGBA8> = rgba
        .as_chunks::<4>()
        .0
        .iter()
        .map(|c| RGBA8::new(c[0], c[1], c[2], c[3]))
        .collect();
    let img = Img::new(pixels.as_slice(), width as usize, height as usize);
    let q = if lossless {
        100.0
    } else {
        quality.clamp(1, 100) as f32
    };
    let enc = Encoder::new()
        .with_quality(q)
        .with_alpha_quality(q)
        .with_speed(6)
        .with_num_threads(Some(1));
    let encoded = enc
        .encode_rgba(img)
        .map_err(|e| MediaWasmError::corrupt_image(&format!("AVIF encode failed: {e}")))?;
    let meta = json!({
        "format": "avif",
        "mimeType": "image/avif",
        "width": width,
        "height": height,
        "byteLength": encoded.avif_file.len(),
    });
    let _ = meta;
    Ok(encoded.avif_file)
}

#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn avif_encode_rgba(
    rgba_ptr: u32,
    rgba_len: u32,
    width: u32,
    height: u32,
    quality: u8,
    lossless: u8,
) -> u32 {
    with_input_bytes(rgba_ptr, rgba_len, |rgba| {
        match encode_rgba_to_avif(rgba, width, height, quality, lossless != 0) {
            Ok(bytes) => {
                let meta = serde_json::to_vec(&json!({
                    "format": "avif",
                    "mimeType": "image/avif",
                    "width": width,
                    "height": height,
                    "byteLength": bytes.len()
                }))
                .unwrap_or_default();
                write_ok(bytes, meta)
            }
            Err(err) => write_err(&err),
        }
    })
}

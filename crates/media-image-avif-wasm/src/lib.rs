#![deny(clippy::unwrap_used, clippy::expect_used)]
#![cfg_attr(not(feature = "wasm-abi"), forbid(unsafe_code))]
#![cfg_attr(feature = "wasm-abi", deny(unsafe_code))]

use ravif::{Encoder, Img};
use rgb::RGBA8;
#[cfg(feature = "wasm-abi")]
use serde_json::json;
pub use zealakit_media_common::{MediaDomain, MediaError, MediaWasmError};

#[cfg(feature = "wasm-abi")]
use zealakit_media_common::wasm_abi::{with_input_bytes, write_err, write_ok};

#[cfg(feature = "wasm-abi")]
pub use zealakit_media_common::wasm_abi::{
    alloc_bytes, dealloc_bytes, result_header_ptr, shrink_last_output,
};

/// Encode a tightly-packed RGBA8 buffer into AVIF bytes.
pub fn encode_rgba_to_avif(
    rgba: &[u8],
    width: u32,
    height: u32,
    quality: u8,
    lossless: bool,
) -> Result<Vec<u8>, MediaError> {
    let max_dim = zealakit_media_common::IMAGE_MAX_DIM;
    let max_pixels = zealakit_media_common::IMAGE_MAX_PIXELS;
    let pixels_total = u64::from(width).saturating_mul(u64::from(height));
    if width == 0 || height == 0 || width > max_dim || height > max_dim || pixels_total > max_pixels {
        return Err(MediaError::dimensions_exceeded(width, height, max_dim, max_pixels));
    }
    let expected_len = (width as usize)
        .checked_mul(height as usize)
        .and_then(|px| px.checked_mul(4))
        .ok_or_else(|| MediaError::dimensions_exceeded(width, height, max_dim, max_pixels))?;
    if rgba.len() != expected_len || width == 0 || height == 0 {
        return Err(MediaError::new(
            "MD2004_CORRUPT_IMAGE",
            MediaDomain::Image,
            false,
            "Invalid RGBA buffer dimensions for AVIF encode.",
            serde_json::json!({ "width": width, "height": height, "byteLength": rgba.len() }),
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
        .map_err(|e| MediaError::corrupt_image(&format!("AVIF encode failed: {e}")))?;
    Ok(encoded.avif_file)
}

#[cfg(feature = "wasm-abi")]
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

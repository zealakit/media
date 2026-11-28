#![deny(clippy::unwrap_used, clippy::expect_used, unsafe_code)]

pub mod adjust;
pub mod codec;
pub mod grid;
pub mod probe;
pub mod redact;
pub mod transform;

use crate::adjust::{apply_adjustments, ImageAdjustments};
use crate::codec::{decode_image_rgba, encode_image_rgba};
use crate::grid::{composite_image_grid, CompositeGridOpts};
use crate::probe::{probe_header, LimitsOpts};
use crate::redact::{apply_redactions, ImageRedactionRegion};
use crate::transform::{
    apply_crop, apply_flip, apply_orientation, apply_resize, apply_rotate, apply_watermark,
    CropOpts, ResizeOpts, WatermarkOpts,
};
use media_common::error::MediaWasmError;
use media_common::wasm_abi::{with_input_bytes, write_err, write_ok};
use serde::Deserialize;
use serde_json::json;

pub use media_common::wasm_abi::{alloc_bytes, dealloc_bytes, result_header_ptr};

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformOpts {
    pub auto_orient: Option<bool>,
    pub crop: Option<CropOpts>,
    pub resize: Option<ResizeOpts>,
    pub rotate: Option<f64>,
    pub flip_horizontal: Option<bool>,
    pub flip_vertical: Option<bool>,
    pub background: Option<[u8; 4]>,
    pub watermark: Option<WatermarkOpts>,
    pub adjustments: Option<ImageAdjustments>,
    pub redactions: Option<Vec<ImageRedactionRegion>>,
    pub format: Option<String>,
    pub quality: Option<u8>,
    pub lossless: Option<bool>,
    pub strip_all: Option<bool>,
    pub preserve_icc: Option<bool>,
    pub limits: Option<LimitsOpts>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecodeRgbaOpts {
    pub max_long_edge: Option<u32>,
    pub auto_orient: Option<bool>,
    pub limits: Option<LimitsOpts>,
}

pub fn run_probe(bytes: &[u8], opts_bytes: &[u8]) -> Result<Vec<u8>, MediaWasmError> {
    let limits: LimitsOpts = if opts_bytes.is_empty() {
        LimitsOpts::default()
    } else {
        serde_json::from_slice(opts_bytes)
            .map_err(|_| MediaWasmError::corrupt_image("invalid limits json"))?
    };
    let meta = probe_header(bytes, &limits)?;
    serde_json::to_vec(&meta)
        .map_err(|_| MediaWasmError::corrupt_image("probe serialize"))
}

pub fn run_transform(
    bytes: &[u8],
    overlay_bytes: &[u8],
    opts_bytes: &[u8],
) -> Result<(Vec<u8>, Vec<u8>), MediaWasmError> {
    let opts: TransformOpts = if opts_bytes.is_empty() {
        TransformOpts::default()
    } else {
        serde_json::from_slice(opts_bytes)
            .map_err(|_| MediaWasmError::corrupt_image("invalid transform opts"))?
    };
    let probe = probe_header(bytes, opts.limits.as_ref().unwrap_or(&LimitsOpts::default()))?;
    let decoded = decode_image_rgba(bytes, probe.format)?;
    let (mut w, mut h, mut rgba) = if opts.auto_orient.unwrap_or(true) {
        apply_orientation(&decoded.rgba, decoded.width, decoded.height, probe.orientation)
    } else {
        (decoded.width, decoded.height, decoded.rgba)
    };
    if let Some(crop) = &opts.crop {
        (w, h, rgba) = apply_crop(&rgba, w, h, crop)?;
    }
    if let Some(resize) = &opts.resize {
        (w, h, rgba) = apply_resize(rgba, w, h, resize)?;
    }
    if let Some(deg) = opts.rotate {
        (w, h, rgba) = apply_rotate(&rgba, w, h, deg);
    }
    rgba = apply_flip(
        &rgba,
        w,
        h,
        opts.flip_horizontal.unwrap_or(false),
        opts.flip_vertical.unwrap_or(false),
    );
    if !overlay_bytes.is_empty() {
        let ov_probe = probe_header(overlay_bytes, &LimitsOpts::default())?;
        let ov = decode_image_rgba(overlay_bytes, ov_probe.format)?;
        let default_wm = WatermarkOpts {
            anchor: Some("bottom-right".to_string()),
            x: None,
            y: None,
            unit: None,
            scale: None,
            opacity: None,
            margin_px: None,
        };
        let wm = opts.watermark.as_ref().unwrap_or(&default_wm);
        apply_watermark(&mut rgba, w, h, &ov.rgba, ov.width, ov.height, wm);
    }
    if let Some(adj) = &opts.adjustments {
        apply_adjustments(&mut rgba, w, h, adj);
    }
    if let Some(regions) = &opts.redactions {
        if !regions.is_empty() {
            apply_redactions(&mut rgba, w, h, regions)?;
        }
    }

    let out_fmt = opts.format.as_deref().unwrap_or(probe.format);
    if out_fmt == "avif" {
        let meta = serde_json::to_vec(&json!({
            "format": "avif",
            "needsAvifEncode": true,
            "width": w,
            "height": h,
            "byteLength": rgba.len(),
        }))
        .unwrap_or_default();
        return Ok((rgba, meta));
    }

    let quality = opts.quality.unwrap_or(82);
    let bg = opts.background.unwrap_or([255, 255, 255, 255]);
    let (out_bytes, mime) = encode_image_rgba(&rgba, w, h, out_fmt, quality, bg)?;
    let meta = serde_json::to_vec(&json!({
        "format": out_fmt,
        "mimeType": mime,
        "width": w,
        "height": h,
        "byteLength": out_bytes.len(),
        "metadataStripped": opts.strip_all.unwrap_or(true),
    }))
    .unwrap_or_default();
    Ok((out_bytes, meta))
}

pub fn run_decode_rgba(bytes: &[u8], opts_bytes: &[u8]) -> Result<(Vec<u8>, Vec<u8>), MediaWasmError> {
    let opts: DecodeRgbaOpts = if opts_bytes.is_empty() {
        DecodeRgbaOpts::default()
    } else {
        serde_json::from_slice(opts_bytes)
            .map_err(|_| MediaWasmError::corrupt_image("invalid decode opts"))?
    };
    let probe = probe_header(bytes, opts.limits.as_ref().unwrap_or(&LimitsOpts::default()))?;
    let decoded = decode_image_rgba(bytes, probe.format)?;
    let (mut w, mut h, mut rgba) = if opts.auto_orient.unwrap_or(true) {
        apply_orientation(&decoded.rgba, decoded.width, decoded.height, probe.orientation)
    } else {
        (decoded.width, decoded.height, decoded.rgba)
    };
    if let Some(max_edge) = opts.max_long_edge {
        if w > max_edge || h > max_edge {
            let resize = ResizeOpts {
                width: Some(max_edge),
                height: Some(max_edge),
                fit: Some("inside".to_string()),
                filter: Some("lanczos3".to_string()),
                without_enlargement: Some(true),
            };
            (w, h, rgba) = apply_resize(rgba, w, h, &resize)?;
        }
    }
    let meta = serde_json::to_vec(&json!({ "width": w, "height": h })).unwrap_or_default();
    Ok((rgba, meta))
}

#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn img_probe(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    with_input_bytes(ptr, len, |bytes| {
        with_input_bytes(opts_ptr, opts_len, |opts| match run_probe(bytes, opts) {
            Ok(meta) => write_ok(Vec::new(), meta),
            Err(err) => write_err(&err),
        })
    })
}

#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn img_transform(
    ptr: u32,
    len: u32,
    overlay_ptr: u32,
    overlay_len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    with_input_bytes(ptr, len, |bytes| {
        with_input_bytes(overlay_ptr, overlay_len, |overlay| {
            with_input_bytes(opts_ptr, opts_len, |opts| match run_transform(bytes, overlay, opts) {
                Ok((out, meta)) => write_ok(out, meta),
                Err(err) => write_err(&err),
            })
        })
    })
}

#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn img_decode_rgba(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    with_input_bytes(ptr, len, |bytes| {
        with_input_bytes(opts_ptr, opts_len, |opts| match run_decode_rgba(bytes, opts) {
            Ok((out, meta)) => write_ok(out, meta),
            Err(err) => write_err(&err),
        })
    })
}

pub fn run_redact(bytes: &[u8], opts_bytes: &[u8]) -> Result<(Vec<u8>, Vec<u8>), MediaWasmError> {
    #[derive(Debug, Default, Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RedactOpts {
        regions: Vec<ImageRedactionRegion>,
        format: Option<String>,
        quality: Option<u8>,
        auto_orient: Option<bool>,
    }
    let opts: RedactOpts = serde_json::from_slice(opts_bytes)
        .map_err(|_| MediaWasmError::corrupt_image("invalid redact opts"))?;
    let probe = probe_header(bytes, &LimitsOpts::default())?;
    let decoded = decode_image_rgba(bytes, probe.format)?;
    let (w, h, mut rgba) = if opts.auto_orient.unwrap_or(true) {
        apply_orientation(&decoded.rgba, decoded.width, decoded.height, probe.orientation)
    } else {
        (decoded.width, decoded.height, decoded.rgba)
    };
    apply_redactions(&mut rgba, w, h, &opts.regions)?;
    let out_fmt = opts.format.as_deref().unwrap_or(probe.format);
    let quality = opts.quality.unwrap_or(85);
    let (out_bytes, mime) = encode_image_rgba(&rgba, w, h, out_fmt, quality, [255, 255, 255, 255])?;
    let meta = serde_json::to_vec(&json!({
        "format": out_fmt,
        "mimeType": mime,
        "width": w,
        "height": h,
        "byteLength": out_bytes.len(),
        "metadataStripped": true,
        "redactedCount": opts.regions.len(),
    }))
    .unwrap_or_default();
    Ok((out_bytes, meta))
}

#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn img_redact(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    with_input_bytes(ptr, len, |bytes| {
        with_input_bytes(opts_ptr, opts_len, |opts| match run_redact(bytes, opts) {
            Ok((out, meta)) => write_ok(out, meta),
            Err(err) => write_err(&err),
        })
    })
}

/// Packed image list buffer: `[u32 count][u32 len0, bytes0, u32 len1, bytes1, ...]`
pub fn run_composite_grid(packed: &[u8], opts_bytes: &[u8]) -> Result<(Vec<u8>, Vec<u8>), MediaWasmError> {
    if packed.len() < 4 {
        return Err(MediaWasmError::invalid_grid_spec("empty packed image buffer"));
    }
    let count = u32::from_le_bytes([packed[0], packed[1], packed[2], packed[3]]) as usize;
    let mut pos = 4usize;
    let mut slices: Vec<&[u8]> = Vec::with_capacity(count);
    for _ in 0..count {
        if pos + 4 > packed.len() {
            return Err(MediaWasmError::invalid_grid_spec("truncated image length"));
        }
        let len = u32::from_le_bytes([packed[pos], packed[pos + 1], packed[pos + 2], packed[pos + 3]]) as usize;
        pos += 4;
        if pos + len > packed.len() {
            return Err(MediaWasmError::invalid_grid_spec("truncated image slice"));
        }
        slices.push(&packed[pos..pos + len]);
        pos += len;
    }
    let opts: CompositeGridOpts = if opts_bytes.is_empty() {
        CompositeGridOpts::default()
    } else {
        serde_json::from_slice(opts_bytes)
            .map_err(|_| MediaWasmError::invalid_grid_spec("invalid grid opts"))?
    };
    composite_image_grid(&slices, &opts)
}

#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn img_composite_grid(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    with_input_bytes(ptr, len, |packed| {
        with_input_bytes(opts_ptr, opts_len, |opts| match run_composite_grid(packed, opts) {
            Ok((out, meta)) => write_ok(out, meta),
            Err(err) => write_err(&err),
        })
    })
}

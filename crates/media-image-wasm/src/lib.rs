#![deny(clippy::unwrap_used, clippy::expect_used)]
#![cfg_attr(not(feature = "wasm-abi"), forbid(unsafe_code))]
#![cfg_attr(feature = "wasm-abi", deny(unsafe_code))]

pub mod adjust;
pub mod analyze;
pub mod codec;
pub mod grid;
pub mod metadata;
pub mod probe;
pub mod redact;
pub mod transform;

pub use adjust::{apply_adjustments, ImageAdjustments};
pub use analyze::{
    analyze_image, ImageAnalysisOpts, ImageAnalysisResult, ImageFingerprints, ImagePlaceholder,
    PaletteColor,
};
pub use codec::{decode_image_rgba, decode_image_rgba_with_limits, encode_image_rgba, DecodedRgba};
pub use grid::{composite_image_grid, CompositeGridOpts, GridTilePlacement};
pub use metadata::{evaluate_metadata_policy, ImageMetadataReport, MetadataPolicyOpts};
pub use probe::{effective_limits, probe_header, LimitsOpts, ProbeMeta};
pub use redact::{apply_redactions, ImagePolygonPoint, ImageRedactionMask, ImageRedactionRegion};
pub use transform::{
    apply_crop, apply_flip, apply_orientation, apply_resize, apply_rotate, apply_watermark,
    CropOpts, ResizeOpts, WatermarkOpts,
};
pub use zealakit_media_common::{CompressionStatus, MediaDomain, MediaError, MediaWasmError};

#[cfg(feature = "wasm-abi")]
pub use zealakit_media_common::wasm_abi::{
    alloc_bytes, dealloc_bytes, result_header_ptr, shrink_last_output,
};

#[cfg(feature = "wasm-abi")]
use zealakit_media_common::wasm_abi::{with_input_bytes, write_err, write_ok};

use serde::Deserialize;
use serde_json::json;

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
    pub metadata: Option<MetadataPolicyOpts>,
    pub limits: Option<LimitsOpts>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecodeRgbaOpts {
    pub max_long_edge: Option<u32>,
    pub auto_orient: Option<bool>,
    pub limits: Option<LimitsOpts>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactOpts {
    pub regions: Vec<ImageRedactionRegion>,
    pub format: Option<String>,
    pub quality: Option<u8>,
    pub auto_orient: Option<bool>,
    pub limits: Option<LimitsOpts>,
}

/// Output produced by [`transform_image`] and [`redact_image`].
#[derive(Debug, Clone)]
pub struct TransformedImage {
    pub data: Vec<u8>,
    pub format: String,
    pub mime_type: String,
    pub width: u32,
    pub height: u32,
    pub metadata_stripped: bool,
    pub metadata_report: ImageMetadataReport,
    pub redacted_region_count: usize,
    pub needs_avif_encode: bool,
}

/// Probe image header metadata without decoding full pixel buffers.
pub fn probe_image(bytes: &[u8], limits: &LimitsOpts) -> Result<ProbeMeta, MediaError> {
    probe_header(bytes, limits)
}

/// Transform an image (auto-orient, crop, resize, rotate, flip, watermark, adjustments, redactions, encode).
pub fn transform_image(
    bytes: &[u8],
    overlay_bytes: Option<&[u8]>,
    opts: &TransformOpts,
) -> Result<TransformedImage, MediaError> {
    let default_limits = LimitsOpts::default();
    let limits = opts.limits.as_ref().unwrap_or(&default_limits);
    let (_, max_dim, max_pixels) = effective_limits(limits);
    let probe = probe_header(bytes, limits)?;
    let decoded = decode_image_rgba_with_limits(bytes, probe.format, max_dim, max_pixels)?;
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
    if let Some(overlay) = overlay_bytes.filter(|b| !b.is_empty()) {
        let ov_probe = probe_header(overlay, limits)?;
        let ov = decode_image_rgba_with_limits(overlay, ov_probe.format, max_dim, max_pixels)?;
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

    let has_redactions = opts
        .redactions
        .as_ref()
        .is_some_and(|r| !r.is_empty());
    let redacted_count = opts.redactions.as_ref().map_or(0, Vec::len);
    let legacy_policy = MetadataPolicyOpts {
        strip_all: opts.strip_all,
        preserve_icc: opts.preserve_icc,
        strip_sensitive: None,
        retain_fields: None,
    };
    let effective_policy = opts.metadata.as_ref().unwrap_or(&legacy_policy);
    let out_fmt = opts.format.as_deref().unwrap_or(probe.format);
    if out_fmt == "avif" {
        let metadata_report = evaluate_metadata_policy(
            probe.has_exif,
            probe.has_gps,
            probe.has_icc,
            Some(effective_policy),
            has_redactions,
            None,
        );
        return Ok(TransformedImage {
            data: rgba,
            format: "avif".to_string(),
            mime_type: "image/avif".to_string(),
            width: w,
            height: h,
            metadata_stripped: metadata_report.metadata_stripped,
            metadata_report,
            redacted_region_count: redacted_count,
            needs_avif_encode: true,
        });
    }

    let quality = opts.quality.unwrap_or(82);
    let bg = opts.background.unwrap_or([255, 255, 255, 255]);
    let (out_bytes, mime) = encode_image_rgba(&rgba, w, h, out_fmt, quality, bg)?;
    let metadata_report = evaluate_metadata_policy(
        probe.has_exif,
        probe.has_gps,
        probe.has_icc,
        Some(effective_policy),
        has_redactions,
        Some(&out_bytes),
    );
    Ok(TransformedImage {
        data: out_bytes,
        format: out_fmt.to_string(),
        mime_type: mime.to_string(),
        width: w,
        height: h,
        metadata_stripped: metadata_report.metadata_stripped,
        metadata_report,
        redacted_region_count: redacted_count,
        needs_avif_encode: false,
    })
}

/// Decode an image to tightly-packed RGBA8 pixels with optional EXIF auto-orient and downscaling.
pub fn decode_rgba(bytes: &[u8], opts: &DecodeRgbaOpts) -> Result<DecodedRgba, MediaError> {
    let default_limits = LimitsOpts::default();
    let limits = opts.limits.as_ref().unwrap_or(&default_limits);
    let (_, max_dim, max_pixels) = effective_limits(limits);
    let probe = probe_header(bytes, limits)?;
    let decoded = decode_image_rgba_with_limits(bytes, probe.format, max_dim, max_pixels)?;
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
    Ok(DecodedRgba {
        width: w,
        height: h,
        rgba,
    })
}

/// Permanently redact regions of an image and re-encode with metadata stripped.
pub fn redact_image(bytes: &[u8], opts: &RedactOpts) -> Result<TransformedImage, MediaError> {
    let default_limits = LimitsOpts::default();
    let limits = opts.limits.as_ref().unwrap_or(&default_limits);
    let (_, max_dim, max_pixels) = effective_limits(limits);
    let probe = probe_header(bytes, limits)?;
    let decoded = decode_image_rgba_with_limits(bytes, probe.format, max_dim, max_pixels)?;
    let (w, h, mut rgba) = if opts.auto_orient.unwrap_or(true) {
        apply_orientation(&decoded.rgba, decoded.width, decoded.height, probe.orientation)
    } else {
        (decoded.width, decoded.height, decoded.rgba)
    };
    apply_redactions(&mut rgba, w, h, &opts.regions)?;
    let out_fmt = opts.format.as_deref().unwrap_or(probe.format);
    let quality = opts.quality.unwrap_or(85);
    let (out_bytes, mime) = encode_image_rgba(&rgba, w, h, out_fmt, quality, [255, 255, 255, 255])?;
    let metadata_report = evaluate_metadata_policy(
        probe.has_exif,
        probe.has_gps,
        probe.has_icc,
        None,
        true,
        Some(&out_bytes),
    );
    Ok(TransformedImage {
        data: out_bytes,
        format: out_fmt.to_string(),
        mime_type: mime.to_string(),
        width: w,
        height: h,
        metadata_stripped: true,
        metadata_report,
        redacted_region_count: opts.regions.len(),
        needs_avif_encode: false,
    })
}

pub fn run_probe(bytes: &[u8], opts_bytes: &[u8]) -> Result<Vec<u8>, MediaWasmError> {
    let limits: LimitsOpts = if opts_bytes.is_empty() {
        LimitsOpts::default()
    } else {
        serde_json::from_slice(opts_bytes)
            .map_err(|_| MediaWasmError::corrupt_image("invalid limits json"))?
    };
    let meta = probe_image(bytes, &limits)?;
    serde_json::to_vec(&meta).map_err(|_| MediaWasmError::corrupt_image("probe serialize"))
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
    let overlay = (!overlay_bytes.is_empty()).then_some(overlay_bytes);
    let res = transform_image(bytes, overlay, &opts)?;
    let meta = if res.needs_avif_encode {
        serde_json::to_vec(&json!({
            "format": "avif",
            "needsAvifEncode": true,
            "width": res.width,
            "height": res.height,
            "byteLength": res.data.len(),
        }))
    } else {
        serde_json::to_vec(&json!({
            "format": res.format,
            "mimeType": res.mime_type,
            "width": res.width,
            "height": res.height,
            "byteLength": res.data.len(),
            "metadataStripped": res.metadata_stripped,
            "metadataReport": res.metadata_report,
            "redactedRegionCount": res.redacted_region_count,
        }))
    }
    .unwrap_or_default();
    Ok((res.data, meta))
}

pub fn run_decode_rgba(bytes: &[u8], opts_bytes: &[u8]) -> Result<(Vec<u8>, Vec<u8>), MediaWasmError> {
    let opts: DecodeRgbaOpts = if opts_bytes.is_empty() {
        DecodeRgbaOpts::default()
    } else {
        serde_json::from_slice(opts_bytes)
            .map_err(|_| MediaWasmError::corrupt_image("invalid decode opts"))?
    };
    let decoded = decode_rgba(bytes, &opts)?;
    let meta = serde_json::to_vec(&json!({ "width": decoded.width, "height": decoded.height }))
        .unwrap_or_default();
    Ok((decoded.rgba, meta))
}

#[cfg(feature = "wasm-abi")]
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

#[cfg(feature = "wasm-abi")]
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

#[cfg(feature = "wasm-abi")]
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
    let opts: RedactOpts = serde_json::from_slice(opts_bytes)
        .map_err(|_| MediaWasmError::corrupt_image("invalid redact opts"))?;
    let res = redact_image(bytes, &opts)?;
    let meta = serde_json::to_vec(&json!({
        "format": res.format,
        "mimeType": res.mime_type,
        "width": res.width,
        "height": res.height,
        "byteLength": res.data.len(),
        "metadataStripped": true,
        "redactedCount": opts.regions.len(),
    }))
    .unwrap_or_default();
    Ok((res.data, meta))
}

#[cfg(feature = "wasm-abi")]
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
    let max_possible = (packed.len() - 4) / 4;
    if count > max_possible || count > 256 {
        return Err(MediaWasmError::invalid_grid_spec(
            "image count exceeds packed buffer bounds",
        ));
    }
    let mut pos = 4usize;
    let mut slices: Vec<&[u8]> = Vec::with_capacity(count);
    for _ in 0..count {
        let len_end = pos
            .checked_add(4)
            .ok_or_else(|| MediaWasmError::invalid_grid_spec("packed buffer offset overflow"))?;
        if len_end > packed.len() {
            return Err(MediaWasmError::invalid_grid_spec("truncated image length"));
        }
        let len = u32::from_le_bytes([packed[pos], packed[pos + 1], packed[pos + 2], packed[pos + 3]]) as usize;
        pos = len_end;
        let slice_end = pos
            .checked_add(len)
            .ok_or_else(|| MediaWasmError::invalid_grid_spec("packed buffer length overflow"))?;
        if slice_end > packed.len() {
            return Err(MediaWasmError::invalid_grid_spec("truncated image slice"));
        }
        slices.push(&packed[pos..slice_end]);
        pos = slice_end;
    }
    let opts: CompositeGridOpts = if opts_bytes.is_empty() {
        CompositeGridOpts::default()
    } else {
        serde_json::from_slice(opts_bytes)
            .map_err(|_| MediaWasmError::invalid_grid_spec("invalid grid opts"))?
    };
    composite_image_grid(&slices, &opts)
}

pub fn run_analyze(bytes: &[u8], opts_bytes: &[u8]) -> Result<Vec<u8>, MediaWasmError> {
    let opts: ImageAnalysisOpts = if opts_bytes.is_empty() {
        ImageAnalysisOpts::default()
    } else {
        serde_json::from_slice(opts_bytes)
            .map_err(|_| MediaWasmError::corrupt_image("invalid analyze opts"))?
    };
    let result = analyze_image(bytes, &opts)?;
    serde_json::to_vec(&result).map_err(|_| MediaWasmError::corrupt_image("analyze serialize"))
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn img_analyze(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    with_input_bytes(ptr, len, |bytes| {
        with_input_bytes(opts_ptr, opts_len, |opts| match run_analyze(bytes, opts) {
            Ok(meta) => write_ok(Vec::new(), meta),
            Err(err) => write_err(&err),
        })
    })
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressImageOpts {
    pub preset: Option<String>,
    pub max_width: Option<u32>,
    pub max_height: Option<u32>,
    pub quality: Option<u8>,
    pub format: Option<String>,
    pub max_bytes: Option<usize>,
    pub keep_original_if_smaller: Option<bool>,
    pub strip_all: Option<bool>,
    pub limits: Option<LimitsOpts>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageCompressMeta {
    pub original_width: u32,
    pub original_height: u32,
    pub target_width: u32,
    pub target_height: u32,
    pub original_bytes: usize,
    pub output_bytes: usize,
    pub mime_type: String,
    pub format: String,
    pub status: CompressionStatus,
    pub upscale_prevented: bool,
    pub metadata_stripped: bool,
}

fn resolve_image_preset(preset: Option<&str>) -> (Option<u32>, Option<u32>, u8) {
    match preset {
        Some("thumbnail") => (Some(320), Some(320), 72),
        Some("web-low") => (Some(800), Some(800), 65),
        Some("web-medium") => (Some(1280), Some(1280), 78),
        Some("web-high") => (Some(1920), Some(1920), 85),
        Some("archive") => (None, None, 92),
        _ => (None, None, 78),
    }
}

pub fn compress_image_bytes(
    bytes: &[u8],
    opts: &CompressImageOpts,
) -> Result<(Vec<u8>, ImageCompressMeta), MediaWasmError> {
    if opts.max_width == Some(0) || opts.max_height == Some(0) {
        return Err(MediaWasmError::corrupt_image(
            "maxWidth and maxHeight must be >= 1",
        ));
    }
    let default_limits = LimitsOpts::default();
    let limits = opts.limits.as_ref().unwrap_or(&default_limits);
    let (_, max_dim, max_pixels) = effective_limits(limits);
    let probe = probe_header(bytes, limits)?;
    let orig_w = probe.display_width;
    let orig_h = probe.display_height;
    let (preset_w, preset_h, preset_q) = resolve_image_preset(opts.preset.as_deref());
    let req_w = opts.max_width.or(preset_w);
    let req_h = opts.max_height.or(preset_h);
    let base_quality = opts.quality.unwrap_or(preset_q).clamp(1, 100);
    let keep_orig = opts.keep_original_if_smaller.unwrap_or(true);
    let strip_all = opts.strip_all.unwrap_or(true);
    let has_metadata =
        probe.has_exif || probe.has_gps || probe.has_icc || probe.has_extra_metadata;
    let must_strip = strip_all && has_metadata;
    let needs_orient = probe.orientation > 1;

    let (target_w, target_h, upscale_prevented) = match (req_w, req_h) {
        (None, None) => (orig_w, orig_h, false),
        _ => {
            let bw = req_w.unwrap_or(orig_w);
            let bh = req_h.unwrap_or(orig_h);
            if bw >= orig_w && bh >= orig_h {
                (orig_w, orig_h, bw > orig_w || bh > orig_h)
            } else {
                let scale = (f64::from(bw) / f64::from(orig_w))
                    .min(f64::from(bh) / f64::from(orig_h))
                    .min(1.0);
                let nw = ((f64::from(orig_w) * scale).floor().max(1.0) as u32).min(orig_w);
                let nh = ((f64::from(orig_h) * scale).floor().max(1.0) as u32).min(orig_h);
                (nw, nh, bw > orig_w || bh > orig_h)
            }
        }
    };

    let needs_resize = target_w < orig_w || target_h < orig_h;
    let out_fmt = opts
        .format
        .as_deref()
        .unwrap_or(if probe.format == "png" && !probe.has_alpha {
            "jpeg"
        } else if probe.format == "webp" {
            // image-webp 0.2.5 encodes lossless only; default to jpeg for lossy compression unless webp explicitly requested.
            "jpeg"
        } else {
            probe.format
        });

    if !needs_resize
        && !must_strip
        && !needs_orient
        && out_fmt == probe.format
        && opts.max_bytes.is_none()
        && opts.quality.is_none()
        && upscale_prevented
    {
        return Ok((
            bytes.to_vec(),
            ImageCompressMeta {
                original_width: orig_w,
                original_height: orig_h,
                target_width: orig_w,
                target_height: orig_h,
                original_bytes: bytes.len(),
                output_bytes: bytes.len(),
                mime_type: probe.mime_type.to_string(),
                format: probe.format.to_string(),
                status: CompressionStatus::SkippedNoUpscale,
                upscale_prevented: true,
                metadata_stripped: false,
            },
        ));
    }

    let decoded = decode_image_rgba_with_limits(bytes, probe.format, max_dim, max_pixels)?;
    let (oriented_w, oriented_h, oriented_rgba) = if needs_orient {
        let (ow, oh, buf) = apply_orientation(
            &decoded.rgba,
            decoded.width,
            decoded.height,
            probe.orientation,
        );
        (ow, oh, buf)
    } else {
        (decoded.width, decoded.height, decoded.rgba)
    };
    let (rw, rh, rgba) = if needs_resize {
        apply_resize(
            oriented_rgba,
            oriented_w,
            oriented_h,
            &ResizeOpts {
                width: Some(target_w),
                height: Some(target_h),
                fit: Some("inside".to_string()),
                filter: Some("lanczos3".to_string()),
                without_enlargement: Some(true),
            },
        )?
    } else {
        (oriented_w, oriented_h, oriented_rgba)
    };

    let mut q = base_quality;
    let (mut encoded, _) = encode_image_rgba(&rgba, rw, rh, out_fmt, q, [255, 255, 255, 255])?;
    if let Some(budget) = opts.max_bytes {
        if out_fmt == "jpeg" {
            while encoded.len() > budget && q > 20 {
                q = q.saturating_sub(12).max(20);
                (encoded, _) =
                    encode_image_rgba(&rgba, rw, rh, out_fmt, q, [255, 255, 255, 255])?;
            }
        }
    }

    if keep_orig
        && !needs_resize
        && !must_strip
        && !needs_orient
        && encoded.len() >= bytes.len()
        && out_fmt == probe.format
    {
        return Ok((
            bytes.to_vec(),
            ImageCompressMeta {
                original_width: orig_w,
                original_height: orig_h,
                target_width: orig_w,
                target_height: orig_h,
                original_bytes: bytes.len(),
                output_bytes: bytes.len(),
                mime_type: probe.mime_type.to_string(),
                format: probe.format.to_string(),
                status: CompressionStatus::KeptOriginalSmaller,
                upscale_prevented,
                metadata_stripped: false,
            },
        ));
    }

    let mime_type = match out_fmt {
        "png" => "image/png",
        "webp" => "image/webp",
        _ => "image/jpeg",
    }
    .to_string();
    let status = if upscale_prevented {
        CompressionStatus::ClampedNoUpscale
    } else {
        CompressionStatus::Compressed
    };
    let out_len = encoded.len();
    Ok((
        encoded,
        ImageCompressMeta {
            original_width: probe.width,
            original_height: probe.height,
            target_width: rw,
            target_height: rh,
            original_bytes: bytes.len(),
            output_bytes: out_len,
            mime_type,
            format: out_fmt.to_string(),
            status,
            upscale_prevented,
            metadata_stripped: true,
        },
    ))
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn img_compress(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    with_input_bytes(ptr, len, |bytes| {
        with_input_bytes(opts_ptr, opts_len, |opts_bytes| {
            let opts: CompressImageOpts = if opts_bytes.is_empty() {
                CompressImageOpts::default()
            } else {
                match serde_json::from_slice(opts_bytes) {
                    Ok(v) => v,
                    Err(_) => return write_err(&MediaWasmError::corrupt_image("invalid compress opts")),
                }
            };
            match compress_image_bytes(bytes, &opts) {
                Ok((out, meta)) => {
                    let meta_bytes = serde_json::to_vec(&meta).unwrap_or_default();
                    write_ok(out, meta_bytes)
                }
                Err(err) => write_err(&err),
            }
        })
    })
}

#[cfg(feature = "wasm-abi")]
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

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod compress_regression_tests {
    use super::*;

    fn make_jpeg_with_exif() -> Vec<u8> {
        let rgba = vec![120u8; 8 * 8 * 4];
        let (jpeg, _) = encode_image_rgba(&rgba, 8, 8, "jpeg", 85, [255, 255, 255, 255]).unwrap();
        // Inject a minimal APP1 Exif segment right after SOI (FF D8)
        let exif_payload = b"Exif\0\0MM\x00*\x00\x00\x00\x08\x00\x00";
        let seg_len = (exif_payload.len() + 2) as u16;
        let mut out = Vec::with_capacity(jpeg.len() + 4 + exif_payload.len());
        out.extend_from_slice(&jpeg[..2]);
        out.push(0xFF);
        out.push(0xE1);
        out.extend_from_slice(&seg_len.to_be_bytes());
        out.extend_from_slice(exif_payload);
        out.extend_from_slice(&jpeg[2..]);
        out
    }

    #[test]
    fn clean_passthrough_reports_metadata_stripped_false() {
        let rgba = vec![64u8; 16 * 16 * 4];
        let (png, _) = encode_image_rgba(&rgba, 16, 16, "png", 80, [255, 255, 255, 255]).unwrap();
        let (_out, meta) = compress_image_bytes(
            &png,
            &CompressImageOpts {
                max_width: Some(100),
                max_height: Some(100),
                format: Some("png".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(meta.status, CompressionStatus::SkippedNoUpscale);
        assert!(!meta.metadata_stripped);
    }

    #[test]
    fn strip_all_reencodes_jpeg_with_exif_instead_of_passthrough() {
        let jpeg_exif = make_jpeg_with_exif();
        let probed = probe_header(&jpeg_exif, &LimitsOpts::default()).unwrap();
        assert!(probed.has_exif);

        let (out_stripped, meta_stripped) = compress_image_bytes(
            &jpeg_exif,
            &CompressImageOpts {
                max_width: Some(100),
                max_height: Some(100),
                format: Some("jpeg".to_string()),
                strip_all: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        assert!(meta_stripped.metadata_stripped);
        let probed_out = probe_header(&out_stripped, &LimitsOpts::default()).unwrap();
        assert!(!probed_out.has_exif);

        let (_out_kept, meta_kept) = compress_image_bytes(
            &jpeg_exif,
            &CompressImageOpts {
                max_width: Some(100),
                max_height: Some(100),
                format: Some("jpeg".to_string()),
                strip_all: Some(false),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(meta_kept.status, CompressionStatus::SkippedNoUpscale);
        assert!(!meta_kept.metadata_stripped);
    }
}

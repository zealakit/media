use zealakit_media_common::error::MediaWasmError;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::codec::encode_image_rgba;
use crate::probe::{probe_header, LimitsOpts};
use crate::transform::{apply_orientation, apply_resize, ResizeOpts};

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompositeGridOpts {
    pub columns: Option<u32>,
    pub gap_px: Option<u32>,
    pub tile_width_px: Option<u32>,
    pub tile_height_px: Option<u32>,
    pub background: Option<[u8; 4]>,
    pub format: Option<String>,
    pub quality: Option<u8>,
    pub limits: Option<LimitsOpts>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GridTilePlacement {
    pub index: usize,
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

pub fn composite_image_grid(
    images: &[&[u8]],
    opts: &CompositeGridOpts,
) -> Result<(Vec<u8>, Vec<u8>), MediaWasmError> {
    if images.is_empty() {
        return Err(MediaWasmError::invalid_grid_spec(
            "at least 1 image is required",
        ));
    }
    let cols = opts.columns.unwrap_or(
        if images.len() <= 1 {
            1
        } else if images.len() <= 4 {
            2
        } else {
            3
        },
    );
    if cols == 0 || cols > 16 {
        return Err(MediaWasmError::invalid_grid_spec(
            "columns must be between 1 and 16",
        ));
    }
    let tile_w = opts.tile_width_px.unwrap_or(512).clamp(32, 4096);
    let tile_h = opts.tile_height_px.unwrap_or(512).clamp(32, 4096);
    let gap = opts.gap_px.unwrap_or(8).min(256);
    let rows = (images.len() as u32).div_ceil(cols);

    let canvas_w = cols
        .saturating_mul(tile_w)
        .saturating_add(gap.saturating_mul(cols.saturating_sub(1)));
    let canvas_h = rows
        .saturating_mul(tile_h)
        .saturating_add(gap.saturating_mul(rows.saturating_sub(1)));
    let max_dim = opts
        .limits
        .as_ref()
        .and_then(|l| l.max_dimension)
        .unwrap_or(16_384)
        .clamp(1, 16_384);
    let max_pixels = opts
        .limits
        .as_ref()
        .and_then(|l| l.max_pixels)
        .unwrap_or(64_000_000)
        .clamp(1, 64_000_000);
    let total_px = u64::from(canvas_w).saturating_mul(u64::from(canvas_h));
    if total_px > max_pixels || canvas_w > max_dim || canvas_h > max_dim {
        return Err(MediaWasmError::dimensions_exceeded(
            canvas_w,
            canvas_h,
            max_dim,
            max_pixels,
        ));
    }

    let bg = opts.background.unwrap_or([255, 255, 255, 255]);
    let mut canvas = vec![0u8; (canvas_w as usize) * (canvas_h as usize) * 4];
    for px in canvas.as_chunks_mut::<4>().0 {
        px.copy_from_slice(&bg);
    }

    let mut tiles = Vec::with_capacity(images.len());
    let default_limits = LimitsOpts::default();
    let eff_limits = opts.limits.as_ref().unwrap_or(&default_limits);
    let (_, eff_max_dim, eff_max_pixels) = crate::probe::effective_limits(eff_limits);
    for (idx, raw) in images.iter().enumerate() {
        let probe = probe_header(raw, eff_limits)?;
        let decoded = crate::codec::decode_image_rgba_with_limits(
            raw,
            probe.format,
            eff_max_dim,
            eff_max_pixels,
        )?;
        let (ow, oh, orient_rgba) =
            apply_orientation(&decoded.rgba, decoded.width, decoded.height, probe.orientation);
        let resize = ResizeOpts {
            width: Some(tile_w),
            height: Some(tile_h),
            fit: Some("contain".to_string()),
            filter: Some("lanczos3".to_string()),
            without_enlargement: Some(false),
        };
        let (tw, th, t_rgba) = apply_resize(orient_rgba, ow, oh, &resize)?;

        let col = (idx as u32) % cols;
        let row = (idx as u32) / cols;
        let cell_x = col * (tile_w + gap);
        let cell_y = row * (tile_h + gap);
        let dst_x = cell_x + (tile_w.saturating_sub(tw)) / 2;
        let dst_y = cell_y + (tile_h.saturating_sub(th)) / 2;

        for y in 0..th {
            let src_off = (y as usize) * (tw as usize) * 4;
            let dst_off = (((dst_y + y) as usize) * (canvas_w as usize) + (dst_x as usize)) * 4;
            let row_len = (tw as usize) * 4;
            canvas[dst_off..dst_off + row_len]
                .copy_from_slice(&t_rgba[src_off..src_off + row_len]);
        }
        tiles.push(GridTilePlacement {
            index: idx,
            x: dst_x,
            y: dst_y,
            width: tw,
            height: th,
        });
    }

    let out_fmt = opts.format.as_deref().unwrap_or("webp");
    let quality = opts.quality.unwrap_or(82);
    let (out_bytes, mime) = encode_image_rgba(&canvas, canvas_w, canvas_h, out_fmt, quality, bg)?;
    let meta = serde_json::to_vec(&json!({
        "format": out_fmt,
        "mimeType": mime,
        "width": canvas_w,
        "height": canvas_h,
        "byteLength": out_bytes.len(),
        "tileCount": tiles.len(),
        "tiles": tiles,
    }))
    .unwrap_or_default();
    Ok((out_bytes, meta))
}

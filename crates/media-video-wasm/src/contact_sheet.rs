use image_webp::{ColorType as WebpColor, WebPEncoder};
use serde::{Deserialize, Serialize};
use zealakit_media_common::error::MediaWasmError;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactSheetTileInput {
    pub timestamp_ms: f64,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactSheetOpts {
    pub columns: Option<u32>,
    pub cell_max_dimension: Option<u32>,
    pub gap_px: Option<u32>,
    pub show_timestamps: Option<bool>,
    pub tiles: Vec<ContactSheetTileInput>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactSheetRect {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactSheetTileMeta {
    pub index: usize,
    pub timestamp_ms: f64,
    pub rect_px: ContactSheetRect,
}

fn glyph_5x7(ch: char) -> [u8; 7] {
    match ch {
        '0' => [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
        '1' => [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
        '2' => [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F],
        '3' => [0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E],
        '4' => [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
        '5' => [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
        '6' => [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
        '7' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
        '8' => [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
        '9' => [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
        ':' => [0x00, 0x04, 0x04, 0x00, 0x04, 0x04, 0x00],
        _ => [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
    }
}

fn format_mm_ss(ms: f64) -> String {
    let total_s = (ms.max(0.0) / 1000.0).floor() as u64;
    let mins = (total_s / 60).min(99);
    let secs = total_s % 60;
    format!("{mins:02}:{secs:02}")
}

fn draw_badge(canvas: &mut [u8], cw: u32, ch: u32, bx: u32, by: u32, label: &str) {
    let badge_w = (label.len() as u32) * 6 + 6;
    let badge_h = 11u32;
    for y in by..(by + badge_h).min(ch) {
        for x in bx..(bx + badge_w).min(cw) {
            let idx = ((y * cw + x) * 4) as usize;
            canvas[idx] = 16;
            canvas[idx + 1] = 18;
            canvas[idx + 2] = 24;
            canvas[idx + 3] = 220;
        }
    }
    for (ci, ch_val) in label.chars().enumerate() {
        let rows = glyph_5x7(ch_val);
        let gx = bx + 3 + (ci as u32) * 6;
        let gy = by + 2;
        for (ry, &bits) in rows.iter().enumerate() {
            for rx in 0..5u32 {
                if (bits >> (4 - rx)) & 1 == 1 {
                    let px = gx + rx;
                    let py = gy + ry as u32;
                    if px < cw && py < ch {
                        let idx = ((py * cw + px) * 4) as usize;
                        canvas[idx] = 255;
                        canvas[idx + 1] = 255;
                        canvas[idx + 2] = 255;
                        canvas[idx + 3] = 255;
                    }
                }
            }
        }
    }
}

pub fn build_contact_sheet(
    packed_rgba: &[u8],
    opts: &ContactSheetOpts,
) -> Result<(Vec<u8>, u32, u32, Vec<ContactSheetTileMeta>), MediaWasmError> {
    if opts.tiles.is_empty() {
        return Err(MediaWasmError::invalid_container(
            "contact sheet requires at least 1 frame tile",
        ));
    }
    let cols = opts.columns.unwrap_or(4).clamp(1, 16);
    let gap = opts.gap_px.unwrap_or(8).min(64);
    let cell_max = opts.cell_max_dimension.unwrap_or(240).clamp(32, 1024);
    let show_ts = opts.show_timestamps.unwrap_or(true);

    let first = &opts.tiles[0];
    let aspect = f64::from(first.height.max(1)) / f64::from(first.width.max(1));
    let cell_w = if aspect <= 1.0 {
        cell_max
    } else {
        (f64::from(cell_max) / aspect).round().max(1.0) as u32
    };
    let cell_h = if aspect <= 1.0 {
        (f64::from(cell_max) * aspect).round().max(1.0) as u32
    } else {
        cell_max
    };

    let count = opts.tiles.len() as u32;
    let rows = count.div_ceil(cols);
    let out_w = cols.saturating_mul(cell_w).saturating_add(cols.saturating_add(1).saturating_mul(gap));
    let out_h = rows.saturating_mul(cell_h).saturating_add(rows.saturating_add(1).saturating_mul(gap));
    let out_pixels = (out_w as usize)
        .checked_mul(out_h as usize)
        .ok_or_else(|| MediaWasmError::dimensions_exceeded(out_w, out_h, 8192, zealakit_media_common::CONTACT_SHEET_MAX_PIXELS as u64))?;
    if out_pixels > zealakit_media_common::CONTACT_SHEET_MAX_PIXELS {
        return Err(MediaWasmError::dimensions_exceeded(
            out_w,
            out_h,
            8192,
            zealakit_media_common::CONTACT_SHEET_MAX_PIXELS as u64,
        ));
    }
    let rgba_bytes = out_pixels
        .checked_mul(4)
        .ok_or_else(|| MediaWasmError::dimensions_exceeded(out_w, out_h, 8192, zealakit_media_common::CONTACT_SHEET_MAX_PIXELS as u64))?;

    let mut canvas = vec![0u8; rgba_bytes];
    for px in canvas.as_chunks_mut::<4>().0 {
        px[0] = 18;
        px[1] = 20;
        px[2] = 26;
        px[3] = 255;
    }

    let mut offset = 0usize;
    let mut tile_metas = Vec::with_capacity(opts.tiles.len());
    for (idx, tile) in opts.tiles.iter().enumerate() {
        if tile.width == 0 || tile.height == 0 {
            return Err(MediaWasmError::invalid_container(
                "contact sheet tile dimensions must be >= 1",
            ));
        }
        let frame_bytes = (tile.width as usize)
            .checked_mul(tile.height as usize)
            .and_then(|p| p.checked_mul(4))
            .ok_or_else(|| MediaWasmError::invalid_container("contact sheet tile size overflow"))?;
        let end = offset
            .checked_add(frame_bytes)
            .ok_or_else(|| MediaWasmError::invalid_container("contact sheet buffer offset overflow"))?;
        if end > packed_rgba.len() {
            return Err(MediaWasmError::empty_or_truncated(packed_rgba.len()));
        }
        let frame = &packed_rgba[offset..end];
        offset = end;

        let col = (idx as u32) % cols;
        let row = (idx as u32) / cols;
        let dst_x = gap + col * (cell_w + gap);
        let dst_y = gap + row * (cell_h + gap);

        for ty in 0..cell_h {
            let sy = ((ty as u64 * tile.height as u64) / cell_h.max(1) as u64)
                .min(tile.height.saturating_sub(1) as u64) as u32;
            for tx in 0..cell_w {
                let sx = ((tx as u64 * tile.width as u64) / cell_w.max(1) as u64)
                    .min(tile.width.saturating_sub(1) as u64) as u32;
                let s_idx = ((sy * tile.width + sx) * 4) as usize;
                let d_idx = (((dst_y + ty) * out_w + (dst_x + tx)) * 4) as usize;
                canvas[d_idx..d_idx + 4].copy_from_slice(&frame[s_idx..s_idx + 4]);
            }
        }

        if show_ts {
            let label = format_mm_ss(tile.timestamp_ms);
            draw_badge(&mut canvas, out_w, out_h, dst_x + 4, dst_y + 4, &label);
        }

        tile_metas.push(ContactSheetTileMeta {
            index: idx,
            timestamp_ms: tile.timestamp_ms,
            rect_px: ContactSheetRect {
                x: dst_x,
                y: dst_y,
                width: cell_w,
                height: cell_h,
            },
        });
    }

    let mut webp_out = Vec::new();
    let enc = WebPEncoder::new(&mut webp_out);
    enc.encode(&canvas, out_w, out_h, WebpColor::Rgba8)
        .map_err(|e| MediaWasmError::invalid_container(&e.to_string()))?;

    Ok((webp_out, out_w, out_h, tile_metas))
}

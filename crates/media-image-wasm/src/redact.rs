use serde::Deserialize;
use zealakit_media_common::error::MediaWasmError;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImagePolygonPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageRedactionMask {
    pub shape: String,
    pub unit: Option<String>,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub width: Option<f64>,
    pub height: Option<f64>,
    pub points: Option<Vec<ImagePolygonPoint>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageRedactionRegion {
    pub unit: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub mask: Option<ImageRedactionMask>,
    pub mode: Option<String>,
    pub radius_px: Option<u32>,
    pub block_size_px: Option<u32>,
    pub color_rgba: Option<[u8; 4]>,
}

enum ResolvedShape {
    Rect,
    Ellipse { cx: f64, cy: f64, rx: f64, ry: f64 },
    Polygon { pts: Vec<(f64, f64)> },
}

fn point_in_polygon(x: f64, y: f64, pts: &[(f64, f64)]) -> bool {
    let mut inside = false;
    let n = pts.len();
    let mut j = n.saturating_sub(1);
    for i in 0..n {
        let (xi, yi) = pts[i];
        let (xj, yj) = pts[j];
        let intersect = ((yi > y) != (yj > y))
            && (x < (xj - xi) * (y - yi) / ((yj - yi) + 1e-12) + xi);
        if intersect {
            inside = !inside;
        }
        j = i;
    }
    inside
}

fn contains_pixel(shape: &ResolvedShape, px: usize, py: usize) -> bool {
    let fx = px as f64 + 0.5;
    let fy = py as f64 + 0.5;
    match shape {
        ResolvedShape::Rect => true,
        ResolvedShape::Ellipse { cx, cy, rx, ry } => {
            if *rx <= 0.0 || *ry <= 0.0 {
                return false;
            }
            let dx = (fx - cx) / rx;
            let dy = (fy - cy) / ry;
            dx * dx + dy * dy <= 1.0
        }
        ResolvedShape::Polygon { pts } => point_in_polygon(fx, fy, pts),
    }
}

const MAX_REDACTION_REGIONS: usize = 256;
const MAX_POLYGON_VERTICES: usize = 4096;

pub fn apply_redactions(
    rgba: &mut [u8],
    w: u32,
    h: u32,
    regions: &[ImageRedactionRegion],
) -> Result<(), MediaWasmError> {
    if w == 0 || h == 0 {
        return Err(MediaWasmError::invalid_crop_rect("empty image"));
    }
    if regions.len() > MAX_REDACTION_REGIONS {
        return Err(MediaWasmError::invalid_crop_rect(
            "redaction region count exceeds maximum limit of 256",
        ));
    }
    let wf = f64::from(w);
    let hf = f64::from(h);

    for reg in regions {
        let (px_x, px_y, px_w, px_h, shape) = if let Some(mask) = &reg.mask {
            let is_ratio = matches!(
                mask.unit.as_deref().or(reg.unit.as_deref()),
                Some("ratio" | "normalized")
            );
            match mask.shape.as_str() {
                "polygon" => {
                    let pts_raw = mask.points.as_deref().unwrap_or(&[]);
                    if pts_raw.len() < 3 {
                        return Err(MediaWasmError::invalid_mask_polygon(
                            pts_raw.len(),
                            "polygon mask requires at least 3 vertices",
                        ));
                    }
                    if pts_raw.len() > MAX_POLYGON_VERTICES {
                        return Err(MediaWasmError::invalid_mask_polygon(
                            pts_raw.len(),
                            "polygon mask vertex count exceeds maximum limit of 4096",
                        ));
                    }
                    let mut pts = Vec::with_capacity(pts_raw.len());
                    let mut min_x = f64::INFINITY;
                    let mut min_y = f64::INFINITY;
                    let mut max_x = f64::NEG_INFINITY;
                    let mut max_y = f64::NEG_INFINITY;
                    for p in pts_raw {
                        if !p.x.is_finite() || !p.y.is_finite() {
                            return Err(MediaWasmError::invalid_mask_polygon(
                                pts_raw.len(),
                                "polygon vertices must be finite numbers",
                            ));
                        }
                        let sx = if is_ratio { p.x * wf } else { p.x };
                        let sy = if is_ratio { p.y * hf } else { p.y };
                        min_x = min_x.min(sx);
                        min_y = min_y.min(sy);
                        max_x = max_x.max(sx);
                        max_y = max_y.max(sy);
                        pts.push((sx, sy));
                    }
                    (
                        min_x,
                        min_y,
                        (max_x - min_x).max(1.0),
                        (max_y - min_y).max(1.0),
                        ResolvedShape::Polygon { pts },
                    )
                }
                "ellipse" => {
                    let rx_x = mask.x.unwrap_or(reg.x);
                    let ry_y = mask.y.unwrap_or(reg.y);
                    let rw = mask.width.unwrap_or(reg.width);
                    let rh = mask.height.unwrap_or(reg.height);
                    if !rx_x.is_finite()
                        || !ry_y.is_finite()
                        || !rw.is_finite()
                        || !rh.is_finite()
                        || rw <= 0.0
                        || rh <= 0.0
                    {
                        return Err(MediaWasmError::invalid_mask_polygon(
                            0,
                            "ellipse mask dimensions must be positive finite numbers",
                        ));
                    }
                    let sx = if is_ratio { rx_x * wf } else { rx_x };
                    let sy = if is_ratio { ry_y * hf } else { ry_y };
                    let sw = if is_ratio { rw * wf } else { rw };
                    let sh = if is_ratio { rh * hf } else { rh };
                    (
                        sx,
                        sy,
                        sw,
                        sh,
                        ResolvedShape::Ellipse {
                            cx: sx + sw * 0.5,
                            cy: sy + sh * 0.5,
                            rx: sw * 0.5,
                            ry: sh * 0.5,
                        },
                    )
                }
                _ => {
                    let sx = if is_ratio {
                        mask.x.unwrap_or(reg.x) * wf
                    } else {
                        mask.x.unwrap_or(reg.x)
                    };
                    let sy = if is_ratio {
                        mask.y.unwrap_or(reg.y) * hf
                    } else {
                        mask.y.unwrap_or(reg.y)
                    };
                    let sw = if is_ratio {
                        mask.width.unwrap_or(reg.width) * wf
                    } else {
                        mask.width.unwrap_or(reg.width)
                    };
                    let sh = if is_ratio {
                        mask.height.unwrap_or(reg.height) * hf
                    } else {
                        mask.height.unwrap_or(reg.height)
                    };
                    (sx, sy, sw, sh, ResolvedShape::Rect)
                }
            }
        } else {
            if !reg.x.is_finite()
                || !reg.y.is_finite()
                || !reg.width.is_finite()
                || !reg.height.is_finite()
                || reg.width <= 0.0
                || reg.height <= 0.0
            {
                return Err(MediaWasmError::invalid_crop_rect(
                    "redaction region width and height must be positive finite numbers",
                ));
            }
            let is_ratio = matches!(reg.unit.as_deref(), Some("ratio" | "normalized"));
            let px_x = if is_ratio { reg.x * wf } else { reg.x };
            let px_y = if is_ratio { reg.y * hf } else { reg.y };
            let px_w = if is_ratio { reg.width * wf } else { reg.width };
            let px_h = if is_ratio { reg.height * hf } else { reg.height };
            (px_x, px_y, px_w, px_h, ResolvedShape::Rect)
        };

        let x0 = (px_x.floor() as i64).clamp(0, i64::from(w)) as usize;
        let y0 = (px_y.floor() as i64).clamp(0, i64::from(h)) as usize;
        let x1 = ((px_x + px_w).ceil() as i64).clamp(0, i64::from(w)) as usize;
        let y1 = ((px_y + px_h).ceil() as i64).clamp(0, i64::from(h)) as usize;
        if x1 <= x0 || y1 <= y0 {
            continue;
        }

        let stride = (w as usize) * 4;
        match reg.mode.as_deref().unwrap_or("blur") {
            "solid" => {
                let color = reg.color_rgba.unwrap_or([0, 0, 0, 255]);
                for y in y0..y1 {
                    for x in x0..x1 {
                        if !contains_pixel(&shape, x, y) {
                            continue;
                        }
                        let idx = y * stride + x * 4;
                        rgba[idx..idx + 4].copy_from_slice(&color);
                    }
                }
            }
            "pixelate" => {
                let block = reg.block_size_px.unwrap_or(12).clamp(2, 512) as usize;
                let mut by = y0;
                while by < y1 {
                    let by_end = by.saturating_add(block).min(y1);
                    let mut bx = x0;
                    while bx < x1 {
                        let bx_end = bx.saturating_add(block).min(x1);
                        let mut sum = [0u64; 4];
                        let mut count = 0u64;
                        for y in by..by_end {
                            for x in bx..bx_end {
                                let idx = y * stride + x * 4;
                                for c in 0..4 {
                                    sum[c] += u64::from(rgba[idx + c]);
                                }
                                count += 1;
                            }
                        }
                        let denom = count.max(1);
                        let avg = [
                            (sum[0] / denom) as u8,
                            (sum[1] / denom) as u8,
                            (sum[2] / denom) as u8,
                            (sum[3] / denom) as u8,
                        ];
                        for y in by..by_end {
                            for x in bx..bx_end {
                                if !contains_pixel(&shape, x, y) {
                                    continue;
                                }
                                let idx = y * stride + x * 4;
                                rgba[idx..idx + 4].copy_from_slice(&avg);
                            }
                        }
                        bx = bx_end;
                    }
                    by = by_end;
                }
            }
            _ => {
                let radius = reg.radius_px.unwrap_or(10).clamp(1, 64) as usize;
                let rw = x1 - x0;
                let rh = y1 - y0;
                let row_stride = rw
                    .checked_mul(4)
                    .ok_or_else(|| MediaWasmError::invalid_crop_rect("redaction stride overflow"))?;
                let horiz_len = row_stride
                    .checked_mul(rh)
                    .ok_or_else(|| MediaWasmError::invalid_crop_rect("redaction buffer overflow"))?;
                let mut horiz = vec![0u8; horiz_len];
                // Pass 1: horizontal 1D box blur cropped to [x0..x1, y0..y1]
                for ly in 0..rh {
                    let src_row_off = (y0 + ly) * stride + x0 * 4;
                    let dst_row_off = ly * row_stride;
                    let mut sum = [0u64; 4];
                    let mut count = 0u64;
                    let init_end = radius.min(rw - 1);
                    for rx in 0..=init_end {
                        let idx = src_row_off + rx * 4;
                        for c in 0..4 {
                            sum[c] += u64::from(rgba[idx + c]);
                        }
                        count += 1;
                    }
                    for lx in 0..rw {
                        if lx > radius {
                            let rem_idx = src_row_off + (lx - radius - 1) * 4;
                            for c in 0..4 {
                                sum[c] -= u64::from(rgba[rem_idx + c]);
                            }
                            count -= 1;
                        }
                        if lx + radius < rw && lx > 0 {
                            let add_idx = src_row_off + (lx + radius) * 4;
                            for c in 0..4 {
                                sum[c] += u64::from(rgba[add_idx + c]);
                            }
                            count += 1;
                        }
                        let d_idx = dst_row_off + lx * 4;
                        let denom = count.max(1);
                        for c in 0..4 {
                            horiz[d_idx + c] = (sum[c] / denom) as u8;
                        }
                    }
                }
                // Pass 2: vertical 1D box blur over `horiz`, writing masked pixels to `rgba`
                for lx in 0..rw {
                    let mut sum = [0u64; 4];
                    let mut count = 0u64;
                    let init_end = radius.min(rh - 1);
                    for ry in 0..=init_end {
                        let idx = ry * row_stride + lx * 4;
                        for c in 0..4 {
                            sum[c] += u64::from(horiz[idx + c]);
                        }
                        count += 1;
                    }
                    for ly in 0..rh {
                        if ly > radius {
                            let rem_idx = (ly - radius - 1) * row_stride + lx * 4;
                            for c in 0..4 {
                                sum[c] -= u64::from(horiz[rem_idx + c]);
                            }
                            count -= 1;
                        }
                        if ly + radius < rh && ly > 0 {
                            let add_idx = (ly + radius) * row_stride + lx * 4;
                            for c in 0..4 {
                                sum[c] += u64::from(horiz[add_idx + c]);
                            }
                            count += 1;
                        }
                        if contains_pixel(&shape, x0 + lx, y0 + ly) {
                            let d_idx = (y0 + ly) * stride + (x0 + lx) * 4;
                            let denom = count.max(1);
                            for c in 0..4 {
                                rgba[d_idx + c] = (sum[c] / denom) as u8;
                            }
                        }
                    }
                }
            }
        }
    }
    Ok(())
}

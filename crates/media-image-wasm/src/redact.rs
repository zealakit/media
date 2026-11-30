use zealakit_media_common::error::MediaWasmError;
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageRedactionRegion {
    pub unit: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub mode: Option<String>,
    pub radius_px: Option<u32>,
    pub block_size_px: Option<u32>,
    pub color_rgba: Option<[u8; 4]>,
}

pub fn apply_redactions(
    rgba: &mut [u8],
    w: u32,
    h: u32,
    regions: &[ImageRedactionRegion],
) -> Result<(), MediaWasmError> {
    if w == 0 || h == 0 {
        return Err(MediaWasmError::invalid_crop_rect("empty image"));
    }
    let wf = f64::from(w);
    let hf = f64::from(h);

    for reg in regions {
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
        let is_ratio = reg.unit.as_deref() == Some("ratio");
        let px_x = if is_ratio { reg.x * wf } else { reg.x };
        let px_y = if is_ratio { reg.y * hf } else { reg.y };
        let px_w = if is_ratio { reg.width * wf } else { reg.width };
        let px_h = if is_ratio { reg.height * hf } else { reg.height };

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
                        let idx = y * stride + x * 4;
                        rgba[idx..idx + 4].copy_from_slice(&color);
                    }
                }
            }
            "pixelate" => {
                let block = reg.block_size_px.unwrap_or(12).max(2) as usize;
                let mut by = y0;
                while by < y1 {
                    let by_end = (by + block).min(y1);
                    let mut bx = x0;
                    while bx < x1 {
                        let bx_end = (bx + block).min(x1);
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
                // Box blur inside ROI
                let radius = reg.radius_px.unwrap_or(10).clamp(1, 64) as isize;
                let snap = rgba.to_vec();
                for y in y0..y1 {
                    for x in x0..x1 {
                        let mut sum = [0u64; 4];
                        let mut count = 0u64;
                        let sy0 = (y as isize - radius).max(y0 as isize) as usize;
                        let sy1 = (y as isize + radius).min(y1 as isize - 1) as usize;
                        let sx0 = (x as isize - radius).max(x0 as isize) as usize;
                        let sx1 = (x as isize + radius).min(x1 as isize - 1) as usize;
                        for sy in sy0..=sy1 {
                            for sx in sx0..=sx1 {
                                let s_idx = sy * stride + sx * 4;
                                for c in 0..4 {
                                    sum[c] += u64::from(snap[s_idx + c]);
                                }
                                count += 1;
                            }
                        }
                        let denom = count.max(1);
                        let d_idx = y * stride + x * 4;
                        for c in 0..4 {
                            rgba[d_idx + c] = (sum[c] / denom) as u8;
                        }
                    }
                }
            }
        }
    }
    Ok(())
}

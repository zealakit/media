use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameQualityFilterOpts {
    pub skip_black_frames: Option<bool>,
    pub skip_blurry_frames: Option<bool>,
    pub min_luma: Option<f64>,
    pub max_luma: Option<f64>,
    pub min_std_dev: Option<f64>,
    pub min_sharpness: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameQualityMetrics {
    pub mean_luma: f64,
    pub luma_std_dev: f64,
    pub sharpness: f64,
    pub is_black_frame: bool,
    pub is_blurry_frame: bool,
}

pub fn evaluate_frame_quality(
    rgba: &[u8],
    width: u32,
    height: u32,
    opts: &FrameQualityFilterOpts,
) -> FrameQualityMetrics {
    let total = (width as usize).checked_mul(height as usize).unwrap_or(0);
    let required_bytes = total.checked_mul(4);
    if total == 0 || required_bytes.is_none_or(|req| rgba.len() < req) {
        return FrameQualityMetrics {
            mean_luma: 0.0,
            luma_std_dev: 0.0,
            sharpness: 0.0,
            is_black_frame: true,
            is_blurry_frame: true,
        };
    }
    let byte_len = total * 4;

    let mut luma = Vec::with_capacity(total);
    let mut sum = 0.0f64;
    for px in rgba[..byte_len].as_chunks::<4>().0 {
        let y = 0.299 * f64::from(px[0]) + 0.587 * f64::from(px[1]) + 0.114 * f64::from(px[2]);
        sum += y;
        luma.push(y);
    }
    let mean_luma = sum / total as f64;

    let mut var_sum = 0.0f64;
    for &y in &luma {
        let d = y - mean_luma;
        var_sum += d * d;
    }
    let luma_std_dev = (var_sum / total as f64).sqrt();

    // 3x3 discrete Laplacian variance for sharpness
    let w = width as usize;
    let h = height as usize;
    let mut lap_sum = 0.0f64;
    let mut lap_sq_sum = 0.0f64;
    let mut lap_count = 0usize;
    if w >= 3 && h >= 3 {
        for y in 1..h - 1 {
            for x in 1..w - 1 {
                let c = luma[y * w + x];
                let up = luma[(y - 1) * w + x];
                let dn = luma[(y + 1) * w + x];
                let lf = luma[y * w + (x - 1)];
                let rt = luma[y * w + (x + 1)];
                let lap = up + dn + lf + rt - 4.0 * c;
                lap_sum += lap;
                lap_sq_sum += lap * lap;
                lap_count += 1;
            }
        }
    }
    let sharpness = if lap_count > 0 {
        let mean_lap = lap_sum / lap_count as f64;
        (lap_sq_sum / lap_count as f64) - mean_lap * mean_lap
    } else {
        0.0
    };

    let min_luma = opts.min_luma.unwrap_or(14.0);
    let max_luma = opts.max_luma.unwrap_or(246.0);
    let min_std_dev = opts.min_std_dev.unwrap_or(6.0);
    let min_sharpness = opts.min_sharpness.unwrap_or(12.0);

    let is_black_frame = mean_luma < min_luma || mean_luma > max_luma || luma_std_dev < min_std_dev;
    let is_blurry_frame = sharpness < min_sharpness;

    FrameQualityMetrics {
        mean_luma: (mean_luma * 100.0).round() / 100.0,
        luma_std_dev: (luma_std_dev * 100.0).round() / 100.0,
        sharpness: (sharpness * 100.0).round() / 100.0,
        is_black_frame,
        is_blurry_frame,
    }
}

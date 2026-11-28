use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneDeltaResult {
    pub keep: bool,
    pub score: f64,
    pub histogram: Vec<f32>,
}

pub fn compute_luma_hist64(rgba: &[u8]) -> [f32; 64] {
    let mut bins = [0u32; 64];
    let px_count = (rgba.len() / 4).max(1) as f32;
    for px in rgba.as_chunks::<4>().0 {
        let luma = (54u32 * u32::from(px[0]) + 183u32 * u32::from(px[1]) + 19u32 * u32::from(px[2]))
            >> 8;
        bins[((luma >> 2) as usize).min(63)] += 1;
    }
    bins.map(|c| (c as f32) / px_count)
}

pub fn evaluate_scene_delta(
    rgba: &[u8],
    prev_hist: Option<&[f32]>,
    threshold: f64,
) -> SceneDeltaResult {
    let curr = compute_luma_hist64(rgba);
    let score = match prev_hist {
        Some(prev) if prev.len() == 64 => {
            let mut sum = 0.0f64;
            for i in 0..64 {
                sum += f64::from((curr[i] - prev[i]).abs());
            }
            0.5 * sum
        }
        _ => 1.0,
    };
    SceneDeltaResult {
        keep: prev_hist.is_none() || score >= threshold,
        score,
        histogram: curr.to_vec(),
    }
}

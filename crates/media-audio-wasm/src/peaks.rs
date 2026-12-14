use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WaveformPeaksMeta {
    pub duration_ms: f64,
    pub buckets: usize,
    pub byte_length: usize,
}

pub fn compute_waveform_peaks(
    mono: &[f32],
    sample_rate: u32,
    requested_buckets: usize,
) -> (Vec<u8>, WaveformPeaksMeta) {
    let buckets = requested_buckets.clamp(16, 16_384);
    let mut mins = vec![0.0f32; buckets];
    let mut maxs = vec![0.0f32; buckets];
    let mut rms = vec![0.0f32; buckets];

    if !mono.is_empty() {
        let len = mono.len();
        for b in 0..buckets {
            let start = ((b as u64 * len as u64) / buckets as u64) as usize;
            let end = ((((b as u64 + 1) * len as u64) / buckets as u64) as usize)
                .max(start + 1)
                .min(len);
            let slice = &mono[start..end];
            let mut mn = f32::INFINITY;
            let mut mx = f32::NEG_INFINITY;
            let mut sum_sq = 0.0f64;
            for &s in slice {
                if s < mn {
                    mn = s;
                }
                if s > mx {
                    mx = s;
                }
                sum_sq += f64::from(s) * f64::from(s);
            }
            mins[b] = if mn.is_finite() { mn } else { 0.0 };
            maxs[b] = if mx.is_finite() { mx } else { 0.0 };
            rms[b] = (sum_sq / (slice.len().max(1) as f64)).sqrt() as f32;
        }
    }

    let mut out = Vec::with_capacity(buckets * 3 * 4);
    for &v in &mins {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for &v in &maxs {
        out.extend_from_slice(&v.to_le_bytes());
    }
    for &v in &rms {
        out.extend_from_slice(&v.to_le_bytes());
    }

    let duration_ms = if sample_rate > 0 {
        (mono.len() as f64 / f64::from(sample_rate)) * 1000.0
    } else {
        0.0
    };
    let byte_length = out.len();
    (
        out,
        WaveformPeaksMeta {
            duration_ms,
            buckets,
            byte_length,
        },
    )
}

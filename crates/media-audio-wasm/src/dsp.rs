use std::f64::consts::PI;

use zealakit_media_common::error::MediaWasmError;
use serde::{Deserialize, Serialize};

use crate::resample::{decode_audio_to_f32, encode_ogg_bytes, encode_wav_bytes};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoudnessMeasurement {
    pub integrated_lufs: f64,
    pub true_peak_dbtp: f64,
    pub loudness_range_lu: f64,
    pub duration_ms: f64,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NormalizeAudioOpts {
    pub target_lufs: Option<f64>,
    pub true_peak_limit_db: Option<f64>,
    pub high_pass_hz: Option<f64>,
    pub low_pass_hz: Option<f64>,
    pub noise_gate_db: Option<f64>,
    pub format: Option<String>,
}

#[derive(Clone)]
struct Biquad {
    b0: f64,
    b1: f64,
    b2: f64,
    a1: f64,
    a2: f64,
    z1: f64,
    z2: f64,
}

impl Biquad {
    fn new(b0: f64, b1: f64, b2: f64, a0: f64, a1: f64, a2: f64) -> Self {
        Self {
            b0: b0 / a0,
            b1: b1 / a0,
            b2: b2 / a0,
            a1: a1 / a0,
            a2: a2 / a0,
            z1: 0.0,
            z2: 0.0,
        }
    }

    fn high_pass(sr: f64, freq: f64) -> Self {
        let w0 = 2.0 * PI * (freq.clamp(10.0, sr * 0.45) / sr);
        let alpha = w0.sin() / (2.0 * std::f64::consts::FRAC_1_SQRT_2);
        let c = w0.cos();
        Self::new(
            (1.0 + c) * 0.5,
            -(1.0 + c),
            (1.0 + c) * 0.5,
            1.0 + alpha,
            -2.0 * c,
            1.0 - alpha,
        )
    }

    fn low_pass(sr: f64, freq: f64) -> Self {
        let w0 = 2.0 * PI * (freq.clamp(100.0, sr * 0.45) / sr);
        let alpha = w0.sin() / (2.0 * std::f64::consts::FRAC_1_SQRT_2);
        let c = w0.cos();
        Self::new(
            (1.0 - c) * 0.5,
            1.0 - c,
            (1.0 - c) * 0.5,
            1.0 + alpha,
            -2.0 * c,
            1.0 - alpha,
        )
    }

    fn k_weight_stage1(sr: f64) -> Self {
        // BS.1770-4 high-shelf pre-filter (+4 dB above ~1.5 kHz)
        let db = 3.999_843_853_973_347;
        let f0 = 1_681.974_450_955_533;
        let q = 0.707_175_236_955_419_6;
        let k = (PI * f0 / sr).tan();
        let vh = 10.0f64.powf(db / 20.0);
        let vb = vh.powf(0.499_666_774_154_541_6);
        let a0 = 1.0 + k / q + k * k;
        Self::new(
            vh + vb * k / q + k * k,
            2.0 * (k * k - vh),
            vh - vb * k / q + k * k,
            a0,
            2.0 * (k * k - 1.0),
            1.0 - k / q + k * k,
        )
    }

    fn process(&mut self, x: f64) -> f64 {
        let y = self.b0 * x + self.z1;
        self.z1 = self.b1 * x - self.a1 * y + self.z2;
        self.z2 = self.b2 * x - self.a2 * y;
        y
    }
}

pub fn compute_lufs_from_interleaved(samples: &[f32], sr: u32, channels: u16) -> LoudnessMeasurement {
    let ch = usize::from(channels.max(1));
    let frames = samples.len() / ch;
    let duration_ms = if sr > 0 {
        (frames as f64 / f64::from(sr)) * 1000.0
    } else {
        0.0
    };
    if frames == 0 {
        return LoudnessMeasurement {
            integrated_lufs: -70.0,
            true_peak_dbtp: -120.0,
            loudness_range_lu: 0.0,
            duration_ms: 0.0,
        };
    }

    let sr_f = f64::from(sr.max(8000));
    let mut stage1: Vec<Biquad> = (0..ch).map(|_| Biquad::k_weight_stage1(sr_f)).collect();
    let mut stage2: Vec<Biquad> = (0..ch).map(|_| Biquad::high_pass(sr_f, 38.0)).collect();

    let mut peak = 0.0f64;
    let step_len = ((sr_f * 0.1).round() as usize).max(1);
    let block_len = ((sr_f * 0.4).round() as usize).max(1).min(frames);
    let sub_steps = (block_len / step_len).max(1);
    // Stream K-weighting and accumulate per-0.1s sub-block channel sum-of-squares without allocating an O(N) f64 buffer.
    let mut sub_energies: Vec<f64> = Vec::with_capacity((frames / step_len) + 1);
    let mut cur_ch_sum_sq = vec![0.0f64; ch];
    let mut cur_count = 0usize;

    let mut total_sum_sq = 0.0f64;
    for f in 0..frames {
        for c in 0..ch {
            let s = f64::from(samples[f * ch + c]);
            peak = peak.max(s.abs());
            let w1 = stage1[c].process(s);
            let w2 = stage2[c].process(w1);
            let sq = w2 * w2;
            cur_ch_sum_sq[c] += sq;
            total_sum_sq += sq;
        }
        cur_count += 1;
        if cur_count == step_len {
            let step_energy: f64 = cur_ch_sum_sq.iter().sum();
            sub_energies.push(step_energy);
            cur_ch_sum_sq.fill(0.0);
            cur_count = 0;
        }
    }

    let mut block_energies = Vec::new();
    if sub_energies.len() >= sub_steps {
        let eff_block_len = (sub_steps * step_len) as f64;
        for idx in sub_steps..=sub_energies.len() {
            let window_sum: f64 = sub_energies[idx - sub_steps..idx].iter().sum();
            let energy = window_sum / eff_block_len;
            let lufs = if energy > 1e-12 {
                -0.691 + 10.0 * energy.log10()
            } else {
                -70.0
            };
            if lufs > -70.0 {
                block_energies.push((energy, lufs));
            }
        }
    }

    if block_energies.is_empty() {
        let energy = total_sum_sq / (frames as f64);
        let lufs = if energy > 1e-12 {
            -0.691 + 10.0 * energy.log10()
        } else {
            -70.0
        };
        let tp_db = if peak > 1e-12 {
            20.0 * peak.log10()
        } else {
            -120.0
        };
        return LoudnessMeasurement {
            integrated_lufs: (lufs * 100.0).round() / 100.0,
            true_peak_dbtp: (tp_db * 100.0).round() / 100.0,
            loudness_range_lu: 0.0,
            duration_ms,
        };
    }

    let avg_abs_energy =
        block_energies.iter().map(|(e, _)| *e).sum::<f64>() / (block_energies.len() as f64);
    let rel_gate = -0.691 + 10.0 * avg_abs_energy.max(1e-12).log10() - 10.0;
    let gated: Vec<(f64, f64)> = block_energies
        .iter()
        .copied()
        .filter(|(_, l)| *l >= rel_gate)
        .collect();
    let final_energy = if gated.is_empty() {
        avg_abs_energy
    } else {
        gated.iter().map(|(e, _)| *e).sum::<f64>() / (gated.len() as f64)
    };
    let integrated_lufs = if final_energy > 1e-12 {
        -0.691 + 10.0 * final_energy.log10()
    } else {
        -70.0
    };
    let mut sorted_lufs: Vec<f64> = gated.iter().map(|(_, l)| *l).collect();
    sorted_lufs.sort_by(f64::total_cmp);
    let lra = if sorted_lufs.len() >= 2 {
        let lo = sorted_lufs[(sorted_lufs.len() * 10) / 100];
        let hi = sorted_lufs[((sorted_lufs.len() * 95) / 100).min(sorted_lufs.len() - 1)];
        (hi - lo).max(0.0)
    } else {
        0.0
    };
    let tp_db = if peak > 1e-12 {
        20.0 * peak.log10()
    } else {
        -120.0
    };

    LoudnessMeasurement {
        integrated_lufs: (integrated_lufs * 100.0).round() / 100.0,
        true_peak_dbtp: (tp_db * 100.0).round() / 100.0,
        loudness_range_lu: (lra * 100.0).round() / 100.0,
        duration_ms,
    }
}

pub fn measure_loudness(data: &[u8]) -> Result<LoudnessMeasurement, MediaWasmError> {
    let pcm = decode_audio_to_f32(data)?;
    Ok(compute_lufs_from_interleaved(
        &pcm.samples_interleaved,
        pcm.sample_rate,
        pcm.channels,
    ))
}

pub fn normalize_audio(
    data: &[u8],
    opts: &NormalizeAudioOpts,
) -> Result<(Vec<u8>, LoudnessMeasurement), MediaWasmError> {
    let target_lufs = opts.target_lufs.unwrap_or(-16.0);
    if !target_lufs.is_finite() || !(-40.0..=-5.0).contains(&target_lufs) {
        return Err(MediaWasmError::invalid_loudness_target(target_lufs));
    }
    let tp_limit_db = opts.true_peak_limit_db.unwrap_or(-1.0).clamp(-12.0, 0.0);
    let tp_limit_lin = 10.0f64.powf(tp_limit_db / 20.0);

    let pcm = decode_audio_to_f32(data)?;
    let ch = usize::from(pcm.channels.max(1));
    let frames = pcm.samples_interleaved.len() / ch;
    let sr_f = f64::from(pcm.sample_rate.max(8000));
    let mut processed = pcm.samples_interleaved;

    if let Some(hp) = opts.high_pass_hz {
        if hp > 0.0 {
            let mut filters: Vec<Biquad> = (0..ch).map(|_| Biquad::high_pass(sr_f, hp)).collect();
            for f in 0..frames {
                for c in 0..ch {
                    processed[f * ch + c] = filters[c].process(f64::from(processed[f * ch + c])) as f32;
                }
            }
        }
    }
    if let Some(lp) = opts.low_pass_hz {
        if lp > 0.0 {
            let mut filters: Vec<Biquad> = (0..ch).map(|_| Biquad::low_pass(sr_f, lp)).collect();
            for f in 0..frames {
                for c in 0..ch {
                    processed[f * ch + c] = filters[c].process(f64::from(processed[f * ch + c])) as f32;
                }
            }
        }
    }
    if let Some(gate_db) = opts.noise_gate_db {
        let gate_lin = 10.0f32.powf((gate_db as f32) / 20.0);
        for s in &mut processed {
            if s.abs() < gate_lin {
                *s *= 0.05;
            }
        }
    }

    let pre = compute_lufs_from_interleaved(&processed, pcm.sample_rate, pcm.channels);
    let gain_db = (target_lufs - pre.integrated_lufs).clamp(-24.0, 36.0);
    let gain_lin = 10.0f64.powf(gain_db / 20.0);

    for s in &mut processed {
        let scaled = f64::from(*s) * gain_lin;
        let limited = if scaled.abs() > tp_limit_lin {
            scaled.signum() * tp_limit_lin
        } else {
            scaled
        };
        *s = limited as f32;
    }

    let post = compute_lufs_from_interleaved(&processed, pcm.sample_rate, pcm.channels);
    let out = match opts.format.as_deref() {
        Some("ogg") => encode_ogg_bytes(&processed, pcm.sample_rate, pcm.channels)?,
        _ => encode_wav_bytes(&processed, pcm.sample_rate, pcm.channels)?,
    };
    Ok((out, post))
}

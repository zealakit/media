use zealakit_media_common::error::MediaWasmError;
use serde::{Deserialize, Serialize};

use crate::resample::{decode_audio_to_f32, DecodedPcm};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeakerHint {
    pub speaker_id: String,
    pub start_ms: f64,
    pub end_ms: f64,
    pub confidence: f64,
    pub pitch_hz: f64,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectSpeakerHintsOpts {
    pub min_turn_ms: Option<f64>,
    pub sensitivity: Option<f64>,
}

fn estimate_pitch_hz(mono: &[f32], sr: u32) -> f64 {
    if mono.len() < 64 || sr == 0 {
        return 0.0;
    }
    let min_lag = ((f64::from(sr) / 380.0).round() as usize).max(4);
    let max_lag = ((f64::from(sr) / 70.0).round() as usize).min(mono.len() / 2);
    if max_lag <= min_lag {
        return 0.0;
    }
    let mut best_lag = 0usize;
    let mut best_corr = 0.0f64;
    for lag in min_lag..=max_lag {
        let mut sum = 0.0f64;
        for i in 0..(mono.len() - lag) {
            sum += f64::from(mono[i]) * f64::from(mono[i + lag]);
        }
        if sum > best_corr {
            best_corr = sum;
            best_lag = lag;
        }
    }
    if best_lag == 0 {
        0.0
    } else {
        (f64::from(sr) / (best_lag as f64)).round()
    }
}

pub fn detect_speaker_hints(
    data: &[u8],
    opts: &DetectSpeakerHintsOpts,
) -> Result<Vec<SpeakerHint>, MediaWasmError> {
    let pcm = decode_audio_to_f32(data)?;
    Ok(detect_speaker_hints_from_pcm(&pcm, opts))
}

pub fn detect_speaker_hints_from_pcm(
    pcm: &DecodedPcm,
    opts: &DetectSpeakerHintsOpts,
) -> Vec<SpeakerHint> {
    let ch = usize::from(pcm.channels.max(1));
    let frames = pcm.samples_interleaved.len() / ch;
    if frames == 0 || pcm.sample_rate == 0 {
        return Vec::new();
    }

    let mut mono = Vec::with_capacity(frames);
    for f in 0..frames {
        let mut sum = 0.0f32;
        for c in 0..ch {
            sum += pcm.samples_interleaved[f * ch + c];
        }
        mono.push(sum / (ch as f32));
    }

    let win = ((f64::from(pcm.sample_rate) * 0.25).round() as usize).max(64);
    let min_turn_ms = opts.min_turn_ms.unwrap_or(400.0).max(100.0);
    let sens = opts.sensitivity.unwrap_or(0.5).clamp(0.1, 1.0);
    let pitch_shift_thresh = 35.0 * (1.2 - sens);

    let mut turns: Vec<SpeakerHint> = Vec::new();
    let mut cur_speaker = 1usize;
    let mut cur_start_ms = 0.0f64;
    let mut last_pitch = 0.0f64;
    let mut in_speech = false;

    let mut pos = 0usize;
    while pos < frames {
        let end = (pos + win).min(frames);
        let slice = &mono[pos..end];
        let rms = (slice.iter().map(|&s| f64::from(s) * f64::from(s)).sum::<f64>()
            / (slice.len() as f64))
            .sqrt();
        let t0_ms = (pos as f64 / f64::from(pcm.sample_rate)) * 1000.0;
        let t1_ms = (end as f64 / f64::from(pcm.sample_rate)) * 1000.0;

        if rms > 0.01 {
            let pitch = estimate_pitch_hz(slice, pcm.sample_rate);
            if !in_speech {
                in_speech = true;
                cur_start_ms = t0_ms;
                last_pitch = pitch;
            } else if last_pitch > 0.0 && pitch > 0.0 && (pitch - last_pitch).abs() > pitch_shift_thresh {
                if t0_ms - cur_start_ms >= min_turn_ms {
                    turns.push(SpeakerHint {
                        speaker_id: format!("S{cur_speaker}"),
                        start_ms: cur_start_ms,
                        end_ms: t0_ms,
                        confidence: 0.75,
                        pitch_hz: last_pitch,
                    });
                    cur_speaker = if cur_speaker == 1 { 2 } else { 1 };
                    cur_start_ms = t0_ms;
                }
                last_pitch = pitch;
            }
        } else if in_speech {
            if t0_ms - cur_start_ms >= min_turn_ms {
                turns.push(SpeakerHint {
                    speaker_id: format!("S{cur_speaker}"),
                    start_ms: cur_start_ms,
                    end_ms: t0_ms,
                    confidence: 0.72,
                    pitch_hz: last_pitch,
                });
            }
            in_speech = false;
        }
        let _ = t1_ms;
        pos = end;
    }

    if in_speech {
        let total_ms = (frames as f64 / f64::from(pcm.sample_rate)) * 1000.0;
        if total_ms - cur_start_ms >= min_turn_ms {
            turns.push(SpeakerHint {
                speaker_id: format!("S{cur_speaker}"),
                start_ms: cur_start_ms,
                end_ms: total_ms,
                confidence: 0.75,
                pitch_hz: last_pitch,
            });
        }
    }

    turns
}

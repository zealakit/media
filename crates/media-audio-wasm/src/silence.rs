use zealakit_media_common::error::MediaWasmError;
use serde::{Deserialize, Serialize};

use crate::resample::{convert_channels, resample_interleaved, to_mono, DecodedPcm};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeSegment {
    pub start_ms: f64,
    pub end_ms: f64,
    pub duration_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SilenceDetectMeta {
    pub duration_ms: f64,
    pub speech_segments: Vec<TimeSegment>,
    pub silence_segments: Vec<TimeSegment>,
    pub total_speech_ms: f64,
    pub total_silence_ms: f64,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SilenceDetectOpts {
    pub threshold_db: Option<f64>,
    pub min_silence_duration_ms: Option<f64>,
    pub padding_ms: Option<f64>,
    pub window_ms: Option<f64>,
    pub hop_ms: Option<f64>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrimSilenceOpts {
    pub threshold_db: Option<f64>,
    pub min_silence_duration_ms: Option<f64>,
    pub padding_ms: Option<f64>,
    pub mode: Option<String>,
    pub max_internal_silence_ms: Option<f64>,
    pub fade_ms: Option<f64>,
    pub format: Option<String>,
    pub sample_rate: Option<u32>,
    pub channels: Option<u16>,
}

pub fn detect_silence(
    mono: &[f32],
    sample_rate: u32,
    opts: &SilenceDetectOpts,
) -> SilenceDetectMeta {
    let threshold_db = opts.threshold_db.unwrap_or(-40.0);
    let min_silence_ms = opts.min_silence_duration_ms.unwrap_or(500.0);
    let padding_ms = opts.padding_ms.unwrap_or(150.0);
    let window_ms = opts.window_ms.unwrap_or(20.0).max(1.0);
    let hop_ms = opts.hop_ms.unwrap_or(10.0).max(1.0);

    let duration_ms = if sample_rate > 0 {
        (mono.len() as f64 / f64::from(sample_rate)) * 1000.0
    } else {
        0.0
    };
    if mono.is_empty() || sample_rate == 0 {
        return SilenceDetectMeta {
            duration_ms: 0.0,
            speech_segments: Vec::new(),
            silence_segments: Vec::new(),
            total_speech_ms: 0.0,
            total_silence_ms: 0.0,
        };
    }

    let win_samples = ((f64::from(sample_rate) * window_ms) / 1000.0).round() as usize;
    let hop_samples = ((f64::from(sample_rate) * hop_ms) / 1000.0).round().max(1.0) as usize;
    let win_samples = win_samples.max(1).min(mono.len());

    let mut raw_silences: Vec<(f64, f64)> = Vec::new();
    let mut in_silence_start: Option<f64> = None;

    let mut pos = 0usize;
    while pos < mono.len() {
        let end = (pos + win_samples).min(mono.len());
        let slice = &mono[pos..end];
        let sum_sq: f64 = slice.iter().map(|&s| f64::from(s) * f64::from(s)).sum();
        let rms = (sum_sq / (slice.len().max(1) as f64)).sqrt();
        let dbfs = 20.0 * rms.max(1e-9).log10();
        let t_ms = (pos as f64 / f64::from(sample_rate)) * 1000.0;

        if dbfs < threshold_db {
            if in_silence_start.is_none() {
                in_silence_start = Some(t_ms);
            }
        } else if let Some(s_start) = in_silence_start.take() {
            if t_ms - s_start >= min_silence_ms {
                raw_silences.push((s_start, t_ms));
            }
        }
        pos += hop_samples;
    }
    if let Some(s_start) = in_silence_start {
        if duration_ms - s_start >= min_silence_ms {
            raw_silences.push((s_start, duration_ms));
        }
    }

    let mut silence_segments = Vec::new();
    for (s, e) in raw_silences {
        let ps = (s + padding_ms).min(duration_ms);
        let pe = (e - padding_ms).max(0.0);
        if pe > ps {
            silence_segments.push(TimeSegment {
                start_ms: ps,
                end_ms: pe,
                duration_ms: pe - ps,
            });
        }
    }

    let mut speech_segments = Vec::new();
    let mut cursor = 0.0f64;
    for sil in &silence_segments {
        if sil.start_ms > cursor {
            speech_segments.push(TimeSegment {
                start_ms: cursor,
                end_ms: sil.start_ms,
                duration_ms: sil.start_ms - cursor,
            });
        }
        cursor = sil.end_ms;
    }
    if cursor < duration_ms {
        speech_segments.push(TimeSegment {
            start_ms: cursor,
            end_ms: duration_ms,
            duration_ms: duration_ms - cursor,
        });
    }

    let total_silence_ms: f64 = silence_segments.iter().map(|s| s.duration_ms).sum();
    let total_speech_ms: f64 = speech_segments.iter().map(|s| s.duration_ms).sum();

    SilenceDetectMeta {
        duration_ms,
        speech_segments,
        silence_segments,
        total_speech_ms,
        total_silence_ms,
    }
}

pub fn trim_silence_pcm(
    pcm: &DecodedPcm,
    opts: &TrimSilenceOpts,
) -> Result<(Vec<f32>, u32, u16, SilenceDetectMeta), MediaWasmError> {
    let target_sr = opts.sample_rate.unwrap_or(pcm.sample_rate);
    let target_ch = opts.channels.unwrap_or(pcm.channels);
    let converted = convert_channels(&pcm.samples_interleaved, pcm.channels, target_ch)?;
    let resampled = resample_interleaved(&converted, target_ch, pcm.sample_rate, target_sr)?;
    let mono = to_mono(&resampled, target_ch);

    let meta = detect_silence(
        &mono,
        target_sr,
        &SilenceDetectOpts {
            threshold_db: opts.threshold_db,
            min_silence_duration_ms: opts.min_silence_duration_ms,
            padding_ms: opts.padding_ms,
            window_ms: None,
            hop_ms: None,
        },
    );

    let ch = usize::from(target_ch.max(1));
    let total_frames = resampled.len() / ch;
    let ms_to_frame = |ms: f64| -> usize {
        ((ms / 1000.0) * f64::from(target_sr))
            .round()
            .clamp(0.0, total_frames as f64) as usize
    };

    if meta.speech_segments.is_empty() {
        return Ok((Vec::new(), target_sr, target_ch, meta));
    }

    let mode = opts.mode.as_deref().unwrap_or("edges");
    let fade_frames =
        ((opts.fade_ms.unwrap_or(10.0) / 1000.0) * f64::from(target_sr)).round() as usize;

    let mut out = Vec::new();
    if mode == "edges" {
        let start_f = ms_to_frame(meta.speech_segments[0].start_ms);
        let end_f = ms_to_frame(meta.speech_segments[meta.speech_segments.len() - 1].end_ms);
        out.extend_from_slice(&resampled[start_f * ch..end_f * ch]);
    } else {
        let max_gap_ms = opts.max_internal_silence_ms.unwrap_or(400.0);
        for (idx, seg) in meta.speech_segments.iter().enumerate() {
            if idx > 0 {
                let prev_end = meta.speech_segments[idx - 1].end_ms;
                let gap_ms = (seg.start_ms - prev_end).min(max_gap_ms).max(0.0);
                let gap_frames = ms_to_frame(gap_ms);
                out.resize(out.len() + gap_frames * ch, 0.0);
            }
            let sf = ms_to_frame(seg.start_ms);
            let ef = ms_to_frame(seg.end_ms);
            let seg_slice = &resampled[sf * ch..ef * ch];
            let seg_start_out = out.len();
            out.extend_from_slice(seg_slice);
            let seg_frames = ef.saturating_sub(sf);
            let f_len = fade_frames.min(seg_frames / 2);
            for f in 0..f_len {
                let gain = 0.5 * (1.0 - ((core::f32::consts::PI * f as f32) / (f_len as f32)).cos());
                for c in 0..ch {
                    out[seg_start_out + f * ch + c] *= gain;
                    let tail_idx = out.len() - (f + 1) * ch + c;
                    out[tail_idx] *= gain;
                }
            }
        }
    }

    Ok((out, target_sr, target_ch, meta))
}

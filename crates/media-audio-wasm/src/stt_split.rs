use zealakit_media_common::error::MediaWasmError;
use serde::{Deserialize, Serialize};

use crate::resample::{
    convert_channels, encode_ogg_bytes, encode_wav_bytes, resample_interleaved, to_mono, DecodedPcm,
};

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitForSttOpts {
    pub format: Option<String>,
    pub sample_rate: Option<u32>,
    pub channels: Option<u16>,
    pub max_chunk_duration_ms: Option<f64>,
    pub max_chunk_bytes: Option<usize>,
    pub lookback_window_ms: Option<f64>,
    pub fade_ms: Option<f64>,
    pub threshold_db: Option<f64>,
    pub min_silence_duration_ms: Option<f64>,
    pub padding_ms: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioSttChunkMeta {
    pub index: usize,
    pub byte_offset: usize,
    pub byte_length: usize,
    pub start_ms: f64,
    pub end_ms: f64,
    pub duration_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitForSttMeta {
    pub format: String,
    pub sample_rate: u32,
    pub channels: u16,
    pub chunks: Vec<AudioSttChunkMeta>,
}

pub fn split_for_stt(
    pcm: &DecodedPcm,
    opts: &SplitForSttOpts,
) -> Result<(Vec<u8>, SplitForSttMeta), MediaWasmError> {
    let format = opts.format.as_deref().unwrap_or("wav").to_string();
    let sr = opts.sample_rate.unwrap_or(16_000);
    let ch = opts.channels.unwrap_or(1);
    let raw_max_dur_ms = opts.max_chunk_duration_ms.unwrap_or(600_000.0);
    if !raw_max_dur_ms.is_finite() || raw_max_dur_ms <= 0.0 {
        return Err(MediaWasmError::new(
            "MD1006_INVALID_TOOL_ARGS",
            zealakit_media_common::error::MediaDomain::Audio,
            true,
            "maxChunkDurationMs must be a positive finite number.",
            serde_json::json!({ "maxChunkDurationMs": raw_max_dur_ms }),
        ));
    }
    let max_dur_ms = raw_max_dur_ms.clamp(100.0, 86_400_000.0);
    let max_bytes = opts.max_chunk_bytes.unwrap_or(24_000_000);
    let raw_lookback_ms = opts.lookback_window_ms.unwrap_or(30_000.0);
    if !raw_lookback_ms.is_finite() || raw_lookback_ms < 0.0 {
        return Err(MediaWasmError::new(
            "MD1006_INVALID_TOOL_ARGS",
            zealakit_media_common::error::MediaDomain::Audio,
            true,
            "lookbackWindowMs must be a non-negative finite number.",
            serde_json::json!({ "lookbackWindowMs": raw_lookback_ms }),
        ));
    }
    let lookback_ms = raw_lookback_ms.min(max_dur_ms * 0.8);

    let converted = convert_channels(&pcm.samples_interleaved, pcm.channels, ch)?;
    let resampled = resample_interleaved(&converted, ch, pcm.sample_rate, sr)?;
    let mono = to_mono(&resampled, ch);

    let total_frames = mono.len();
    let total_ms = (total_frames as f64 / f64::from(sr)) * 1000.0;
    let ch_usize = usize::from(ch.max(1));

    let mut packed = Vec::new();
    let mut chunks_meta = Vec::new();
    let mut cursor_frame = 0usize;
    let mut chunk_idx = 0usize;

    while cursor_frame < total_frames {
        let start_ms = (cursor_frame as f64 / f64::from(sr)) * 1000.0;
        let max_frames_step = (((max_dur_ms / 1000.0) * f64::from(sr)).round() as usize).max(1);
        let max_end_frame = cursor_frame.saturating_add(max_frames_step).min(total_frames);

        let split_frame = if max_end_frame >= total_frames {
            total_frames
        } else {
            let lookback_frames = ((lookback_ms / 1000.0) * f64::from(sr)).round() as usize;
            let search_start = max_end_frame.saturating_sub(lookback_frames).max(cursor_frame + 1);
            find_quietest_valley(&mono, sr, search_start, max_end_frame)
        };

        let slice = &resampled[cursor_frame * ch_usize..split_frame * ch_usize];
        let encoded = if format == "wav" {
            encode_wav_bytes(slice, sr, ch)?
        } else {
            encode_ogg_bytes(slice, sr, ch)?
        };

        if encoded.len() > max_bytes {
            return Err(MediaWasmError::chunk_limit_impossible(max_bytes as u64));
        }

        let end_ms = ((split_frame as f64 / f64::from(sr)) * 1000.0).min(total_ms);
        let byte_offset = packed.len();
        let byte_length = encoded.len();
        packed.extend_from_slice(&encoded);
        chunks_meta.push(AudioSttChunkMeta {
            index: chunk_idx,
            byte_offset,
            byte_length,
            start_ms,
            end_ms,
            duration_ms: end_ms - start_ms,
        });
        chunk_idx += 1;
        cursor_frame = split_frame;
    }

    Ok((
        packed,
        SplitForSttMeta {
            format,
            sample_rate: sr,
            channels: ch,
            chunks: chunks_meta,
        },
    ))
}

fn find_quietest_valley(mono: &[f32], sr: u32, start: usize, end: usize) -> usize {
    let win = ((f64::from(sr) * 0.02) as usize).max(1);
    let step = ((f64::from(sr) * 0.01) as usize).max(1);
    let mut best_pos = end;
    let mut best_rms = f64::INFINITY;
    let mut p = start;
    while p + win <= end {
        let sum_sq: f64 = mono[p..p + win]
            .iter()
            .map(|&s| f64::from(s) * f64::from(s))
            .sum();
        let rms = sum_sq / (win as f64);
        if rms < best_rms {
            best_rms = rms;
            best_pos = p + win / 2;
        }
        p += step;
    }
    best_pos.clamp(start, end)
}

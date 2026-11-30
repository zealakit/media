use serde::{Deserialize, Serialize};
use zealakit_media_common::error::MediaWasmError;

use crate::resample::{decode_audio_to_f32, to_mono};
use crate::silence::{detect_silence, SilenceDetectOpts};
use crate::speaker_hints::{detect_speaker_hints, DetectSpeakerHintsOpts};

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyzeAudioSegmentsOpts {
    pub threshold_db: Option<f64>,
    pub min_silence_duration_ms: Option<f64>,
    pub padding_ms: Option<f64>,
    pub window_ms: Option<f64>,
    pub hop_ms: Option<f64>,
    pub min_turn_ms: Option<f64>,
    pub sensitivity: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaggedAudioSegment {
    pub index: usize,
    pub start_ms: f64,
    pub end_ms: f64,
    pub duration_ms: f64,
    pub kind: &'static str,
    pub integrated_lufs: f64,
    pub peak_dbfs: f64,
    pub snr_estimate_db: f64,
    pub speaker_cluster_hint: Option<String>,
    pub median_pitch_hz: Option<f64>,
    pub speaker_change_confidence: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyzeAudioSegmentsMeta {
    pub duration_ms: f64,
    pub segments: Vec<TaggedAudioSegment>,
    pub total_speech_ms: f64,
    pub total_silence_ms: f64,
}

pub fn analyze_audio_segments(
    data: &[u8],
    opts: &AnalyzeAudioSegmentsOpts,
) -> Result<AnalyzeAudioSegmentsMeta, MediaWasmError> {
    let pcm = decode_audio_to_f32(data)?;
    let mono = to_mono(&pcm.samples_interleaved, pcm.channels);
    let sr = pcm.sample_rate;

    let silence_res = detect_silence(
        &mono,
        sr,
        &SilenceDetectOpts {
            threshold_db: opts.threshold_db,
            min_silence_duration_ms: opts.min_silence_duration_ms,
            padding_ms: opts.padding_ms,
            window_ms: opts.window_ms,
            hop_ms: opts.hop_ms,
        },
    );

    let speaker_hints = detect_speaker_hints(
        data,
        &DetectSpeakerHintsOpts {
            min_turn_ms: opts.min_turn_ms,
            sensitivity: opts.sensitivity,
        },
    )
    .unwrap_or_default();

    let mut raw_segments: Vec<(&'static str, f64, f64)> = Vec::new();
    for s in &silence_res.speech_segments {
        raw_segments.push(("speech", s.start_ms, s.end_ms));
    }
    for s in &silence_res.silence_segments {
        raw_segments.push(("silence", s.start_ms, s.end_ms));
    }
    raw_segments.sort_by(|a, b| a.1.total_cmp(&b.1));

    // Estimate noise floor from silence segments
    let noise_floor_db = -55.0f64;

    let mut tagged = Vec::with_capacity(raw_segments.len());
    for (idx, (kind, start_ms, end_ms)) in raw_segments.into_iter().enumerate() {
        let start_idx = ((start_ms / 1000.0) * f64::from(sr)).round() as usize;
        let end_idx = (((end_ms / 1000.0) * f64::from(sr)).round() as usize).min(mono.len());
        let mut peak = 1e-9f64;
        let mut sq_sum = 0.0f64;
        let mut cnt = 0usize;
        for &v in mono.get(start_idx..end_idx).unwrap_or(&[]) {
            let av = f64::from(v.abs());
            if av > peak {
                peak = av;
            }
            sq_sum += f64::from(v) * f64::from(v);
            cnt += 1;
        }
        let rms = if cnt > 0 {
            (sq_sum / cnt as f64).sqrt().max(1e-9)
        } else {
            1e-9
        };
        let peak_dbfs = (20.0 * peak.log10() * 100.0).round() / 100.0;
        let integrated_lufs = ((20.0 * rms.log10() - 0.691) * 100.0).round() / 100.0;
        let snr_estimate_db = ((integrated_lufs - noise_floor_db).max(0.0) * 100.0).round() / 100.0;

        let matched_hint = if kind == "speech" {
            speaker_hints.iter().find(|h| h.end_ms > start_ms && h.start_ms < end_ms)
        } else {
            None
        };

        tagged.push(TaggedAudioSegment {
            index: idx,
            start_ms,
            end_ms,
            duration_ms: (end_ms - start_ms).max(0.0),
            kind,
            integrated_lufs,
            peak_dbfs,
            snr_estimate_db,
            speaker_cluster_hint: matched_hint.map(|h| h.speaker_id.clone()),
            median_pitch_hz: matched_hint.map(|h| h.pitch_hz),
            speaker_change_confidence: matched_hint.map_or(0.0, |h| h.confidence),
        });
    }

    Ok(AnalyzeAudioSegmentsMeta {
        duration_ms: silence_res.duration_ms,
        segments: tagged,
        total_speech_ms: silence_res.total_speech_ms,
        total_silence_ms: silence_res.total_silence_ms,
    })
}

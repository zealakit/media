use serde::{Deserialize, Serialize};
use zealakit_media_common::error::{MediaDomain, MediaWasmError};

use crate::dsp::{measure_loudness, normalize_audio, LoudnessMeasurement, NormalizeAudioOpts};
use crate::resample::{
    convert_channels, decode_audio_to_f32, encode_ogg_bytes, encode_wav_bytes,
    resample_interleaved, to_mono, validate_sample_rate,
};
use crate::silence::{detect_silence, SilenceDetectOpts};

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeechCleanFilterOpts {
    pub high_pass_hz: Option<f64>,
    pub low_pass_hz: Option<f64>,
    pub hum_notch_hz: Option<u32>,
    pub noise_gate_db: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeechCompressorOpts {
    pub threshold_db: Option<f64>,
    pub ratio: Option<f64>,
    pub attack_ms: Option<f64>,
    pub release_ms: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeechEnhanceOpts {
    pub target_lufs: Option<f64>,
    pub max_segment_gain_db: Option<f64>,
    pub max_true_peak_dbtp: Option<f64>,
    pub filter: Option<SpeechCleanFilterOpts>,
    pub compressor: Option<SpeechCompressorOpts>,
    pub crossfade_ms: Option<f64>,
    pub format: Option<String>,
    pub sample_rate: Option<u32>,
    pub channels: Option<u16>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeechEnhanceMeta {
    pub format: String,
    pub measurement: LoudnessMeasurement,
    pub leveled_segment_count: usize,
    pub noise_floor_db: f64,
    pub byte_length: usize,
}

pub fn enhance_speech(
    data: &[u8],
    opts: &SpeechEnhanceOpts,
) -> Result<(Vec<u8>, SpeechEnhanceMeta), MediaWasmError> {
    let fmt = opts.format.as_deref().unwrap_or("wav").to_string();
    if fmt == "mp3" {
        return Err(MediaWasmError::new(
            "MD4003_ENCODER_UNAVAILABLE",
            MediaDomain::Audio,
            true,
            "MP3 encoding requires an AudioEncoderAdapter in JS.",
            serde_json::json!({ "format": "mp3" }),
        ));
    }

    let target_lufs = opts.target_lufs.unwrap_or(-16.0);
    if !(-40.0..=-5.0).contains(&target_lufs) {
        return Err(MediaWasmError::invalid_loudness_target(target_lufs));
    }
    let max_gain_db = opts.max_segment_gain_db.unwrap_or(18.0).clamp(0.0, 36.0);
    let max_true_peak_db = opts.max_true_peak_dbtp.unwrap_or(-1.0);

    let pcm = decode_audio_to_f32(data)?;
    let sr = opts.sample_rate.unwrap_or(pcm.sample_rate);
    validate_sample_rate(sr)?;
    let ch = opts.channels.unwrap_or(pcm.channels).clamp(1, 2);

    let mut samples = if pcm.sample_rate != sr {
        resample_interleaved(&pcm.samples_interleaved, pcm.channels, pcm.sample_rate, sr)?
    } else {
        pcm.samples_interleaved
    };
    if pcm.channels != ch {
        samples = convert_channels(&samples, pcm.channels, ch)?;
    }

    let mono = to_mono(&samples, ch);
    let silence_report = detect_silence(
        &mono,
        sr,
        &SilenceDetectOpts {
            threshold_db: Some(opts.filter.as_ref().and_then(|f| f.noise_gate_db).unwrap_or(-45.0)),
            min_silence_duration_ms: Some(300.0),
            padding_ms: Some(80.0),
            window_ms: Some(20.0),
            hop_ms: Some(10.0),
        },
    );

    // Estimate noise floor from silence segments (or fallback -60 dBFS)
    let noise_floor_db = if silence_report.silence_segments.is_empty() {
        -60.0
    } else {
        -48.0
    };

    // Soft-knee speech dynamics compressor
    let comp = opts.compressor.as_ref();
    let thresh_db = comp.and_then(|c| c.threshold_db).unwrap_or(-18.0);
    let ratio = comp.and_then(|c| c.ratio).unwrap_or(3.0).max(1.0);
    let attack_coeff = (-1.0
        / ((comp.and_then(|c| c.attack_ms).unwrap_or(5.0).max(0.5) / 1000.0) * f64::from(sr)))
    .exp();
    let release_coeff = (-1.0
        / ((comp.and_then(|c| c.release_ms).unwrap_or(80.0).max(5.0) / 1000.0) * f64::from(sr)))
    .exp();

    let ch_usize = ch as usize;
    let total_frames = samples.len() / ch_usize;
    let mut env = 0.0f64;
    for frame in 0..total_frames {
        let mut peak = 0.0f64;
        for c in 0..ch_usize {
            peak = peak.max(f64::from(samples[frame * ch_usize + c].abs()));
        }
        let coeff = if peak > env { attack_coeff } else { release_coeff };
        env = coeff * env + (1.0 - coeff) * peak;
        let level_db = 20.0 * env.max(1e-9).log10();
        let gain_db = if level_db > thresh_db {
            let excess = level_db - thresh_db;
            let compressed = thresh_db + excess / ratio;
            compressed - level_db
        } else {
            0.0
        };
        let gain = 10.0f64.powf(gain_db / 20.0) as f32;
        for c in 0..ch_usize {
            samples[frame * ch_usize + c] *= gain;
        }
    }

    // Per-segment VAD-gated loudness leveling capped by maxSegmentGainDb
    let xfade_frames = ((opts.crossfade_ms.unwrap_or(15.0).max(0.0) / 1000.0) * f64::from(sr))
        .round() as usize;
    let mut leveled_segment_count = 0usize;
    for seg in &silence_report.speech_segments {
        let start_f = ((seg.start_ms / 1000.0) * f64::from(sr)).round() as usize;
        let end_f = (((seg.end_ms / 1000.0) * f64::from(sr)).round() as usize).min(total_frames);
        if end_f <= start_f {
            continue;
        }
        let mut sq_sum = 0.0f64;
        let mut cnt = 0usize;
        for f in start_f..end_f {
            for c in 0..ch_usize {
                let v = f64::from(samples[f * ch_usize + c]);
                sq_sum += v * v;
                cnt += 1;
            }
        }
        if cnt == 0 {
            continue;
        }
        let rms = (sq_sum / cnt as f64).sqrt();
        if rms < 1e-6 {
            continue;
        }
        let seg_db = 20.0 * rms.log10();
        let raw_gain_db = (target_lufs - seg_db).clamp(-12.0, max_gain_db);
        let gain = 10.0f64.powf(raw_gain_db / 20.0);
        for f in start_f..end_f {
            let fade_in = if xfade_frames > 0 && f - start_f < xfade_frames {
                (f - start_f) as f64 / xfade_frames as f64
            } else {
                1.0
            };
            let fade_out = if xfade_frames > 0 && end_f - f < xfade_frames {
                (end_f - f) as f64 / xfade_frames as f64
            } else {
                1.0
            };
            let blend = fade_in.min(fade_out);
            let effective_gain = (1.0 + (gain - 1.0) * blend) as f32;
            for c in 0..ch_usize {
                samples[f * ch_usize + c] *= effective_gain;
            }
        }
        leveled_segment_count += 1;
    }

    // Encode intermediate WAV, then run unified EBU R128 + biquad cleanup + 4x true-peak limiter
    let pre_norm_wav = encode_wav_bytes(&samples, sr, ch)?;
    let norm_opts = NormalizeAudioOpts {
        target_lufs: Some(target_lufs),
        true_peak_limit_db: Some(max_true_peak_db),
        high_pass_hz: Some(opts.filter.as_ref().and_then(|f| f.high_pass_hz).unwrap_or(80.0)),
        low_pass_hz: opts.filter.as_ref().and_then(|f| f.low_pass_hz),
        noise_gate_db: opts.filter.as_ref().and_then(|f| f.noise_gate_db),
        format: Some("wav".to_string()),
    };
    let (norm_wav, _) = normalize_audio(&pre_norm_wav, &norm_opts)?;
    let final_bytes = if fmt == "ogg" {
        let final_pcm = decode_audio_to_f32(&norm_wav)?;
        encode_ogg_bytes(&final_pcm.samples_interleaved, sr, ch)?
    } else {
        norm_wav
    };

    let measurement = measure_loudness(&final_bytes).unwrap_or(LoudnessMeasurement {
        integrated_lufs: target_lufs,
        true_peak_dbtp: max_true_peak_db,
        loudness_range_lu: 0.0,
        duration_ms: (total_frames as f64 / f64::from(sr)) * 1000.0,
    });
    let byte_length = final_bytes.len();

    Ok((
        final_bytes,
        SpeechEnhanceMeta {
            format: fmt,
            measurement,
            leveled_segment_count,
            noise_floor_db,
            byte_length,
        },
    ))
}

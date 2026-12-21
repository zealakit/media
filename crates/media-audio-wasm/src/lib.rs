#![deny(clippy::unwrap_used, clippy::expect_used)]
#![cfg_attr(not(feature = "wasm-abi"), forbid(unsafe_code))]
#![cfg_attr(feature = "wasm-abi", deny(unsafe_code))]

pub mod dsp;
pub mod peaks;
pub mod probe;
pub mod resample;
pub mod segments;
pub mod silence;
pub mod speaker_hints;
pub mod speech_enhance;
pub mod stt_split;

pub use dsp::{measure_loudness, normalize_audio, LoudnessMeasurement, NormalizeAudioOpts};
pub use peaks::{compute_waveform_peaks, WaveformPeaksMeta};
pub use probe::{probe_audio_bytes, AudioProbeMeta};
pub use resample::{
    decode_audio_to_f32, encode_ogg_bytes, encode_wav_bytes, resample_interleaved, DecodedPcm,
};
pub use segments::{
    analyze_audio_segments, AnalyzeAudioSegmentsMeta, AnalyzeAudioSegmentsOpts,
    TaggedAudioSegment,
};
pub use silence::{
    detect_silence, trim_silence_pcm, SilenceDetectMeta, SilenceDetectOpts, TimeSegment,
    TrimSilenceOpts,
};
pub use speaker_hints::{detect_speaker_hints, DetectSpeakerHintsOpts, SpeakerHint};
pub use speech_enhance::{
    enhance_speech, SpeechCleanFilterOpts, SpeechCompressorOpts, SpeechEnhanceMeta,
    SpeechEnhanceOpts,
};
pub use stt_split::{split_for_stt, AudioSttChunkMeta, SplitForSttMeta, SplitForSttOpts};
pub use zealakit_media_common::{CompressionStatus, MediaDomain, MediaError, MediaWasmError};

#[cfg(feature = "wasm-abi")]
pub use zealakit_media_common::wasm_abi::{
    alloc_bytes, dealloc_bytes, result_header_ptr, shrink_last_output,
};

#[cfg(feature = "wasm-abi")]
use serde_json::json;
#[cfg(feature = "wasm-abi")]
use zealakit_media_common::wasm_abi::{try_with_input_bytes, with_input_bytes, write_err, write_ok};

use serde::Deserialize;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertAudioOpts {
    pub format: String,
    pub sample_rate: Option<u32>,
    pub channels: Option<u16>,
    pub bitrate_kbps: Option<u32>,
    pub start_ms: Option<f64>,
    pub end_ms: Option<f64>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeaksOpts {
    pub buckets: Option<usize>,
}

#[cfg(feature = "wasm-abi")]
fn parse_opts<T: serde::de::DeserializeOwned + Default>(
    ptr: u32,
    len: u32,
) -> Result<T, MediaWasmError> {
    try_with_input_bytes(ptr, len, |raw| {
        if raw.is_empty() {
            Ok(T::default())
        } else {
            serde_json::from_slice(raw).map_err(|e| {
                MediaWasmError::new(
                    "MD1006_INVALID_TOOL_ARGS",
                    MediaDomain::Audio,
                    true,
                    format!("Invalid audio options JSON: {e}"),
                    json!({}),
                )
            })
        }
    })?
}

/// Convert audio bytes between supported formats, sample rates, channel counts, and trim windows.
pub fn convert_audio_bytes(data: &[u8], opts: &ConvertAudioOpts) -> Result<Vec<u8>, MediaWasmError> {
    if opts.format == "mp3" {
        return Err(MediaWasmError::new(
            "MD4003_ENCODER_UNAVAILABLE",
            MediaDomain::Audio,
            true,
            "MP3 encoding requires an AudioEncoderAdapter in JS.",
            serde_json::json!({ "format": "mp3" }),
        ));
    }
    let pcm = resample::decode_audio_to_f32(data)?;
    let target_sr = opts.sample_rate.unwrap_or(pcm.sample_rate);
    let target_ch = opts.channels.unwrap_or(pcm.channels);
    resample::validate_sample_rate(target_sr)?;

    let ch_in = usize::from(pcm.channels.max(1));
    let total_frames = pcm.samples_interleaved.len() / ch_in;
    let start_f = opts
        .start_ms
        .map(|ms| ((ms / 1000.0) * f64::from(pcm.sample_rate)).round() as usize)
        .unwrap_or(0)
        .min(total_frames);
    let end_f = opts
        .end_ms
        .map(|ms| ((ms / 1000.0) * f64::from(pcm.sample_rate)).round() as usize)
        .unwrap_or(total_frames)
        .clamp(start_f, total_frames);

    let sliced = &pcm.samples_interleaved[start_f * ch_in..end_f * ch_in];
    let converted = resample::convert_channels(sliced, pcm.channels, target_ch)?;
    let resampled =
        resample::resample_interleaved(&converted, target_ch, pcm.sample_rate, target_sr)?;

    match opts.format.as_str() {
        "ogg" => resample::encode_ogg_bytes(&resampled, target_sr, target_ch),
        _ => resample::encode_wav_bytes(&resampled, target_sr, target_ch),
    }
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_probe(ptr: u32, len: u32, _opts_ptr: u32, _opts_len: u32) -> u32 {
    with_input_bytes(ptr, len, |data| match probe::probe_audio_bytes(data) {
        Ok(meta) => write_ok(Vec::new(), serde_json::to_vec(&meta).unwrap_or_default()),
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_decode_pcm_f32(
    ptr: u32,
    len: u32,
    _opts_ptr: u32,
    _opts_len: u32,
) -> u32 {
    with_input_bytes(ptr, len, |data| match resample::decode_audio_to_f32(data) {
        Ok(pcm) => {
            let Some(byte_cap) = pcm.samples_interleaved.len().checked_mul(4) else {
                return write_err(&MediaWasmError::new(
                    "MD1004_WASM_TRAP",
                    MediaDomain::Audio,
                    false,
                    "Decoded PCM buffer size overflow.",
                    json!({}),
                ));
            };
            let mut out = Vec::with_capacity(byte_cap);
            for s in pcm.samples_interleaved {
                out.extend_from_slice(&s.to_le_bytes());
            }
            let meta = serde_json::to_vec(&json!({
                "sampleRate": pcm.sample_rate,
                "channels": pcm.channels,
            }))
            .unwrap_or_default();
            write_ok(out, meta)
        }
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_convert(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    let opts: ConvertAudioOpts = match parse_opts(opts_ptr, opts_len) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match convert_audio_bytes(data, &opts) {
        Ok(bytes) => write_ok(bytes, b"{}".to_vec()),
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_detect_silence(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: silence::SilenceDetectOpts = match parse_opts(opts_ptr, opts_len) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match resample::decode_audio_to_f32(data) {
        Ok(pcm) => {
            let mono = resample::to_mono(&pcm.samples_interleaved, pcm.channels);
            let meta = silence::detect_silence(&mono, pcm.sample_rate, &opts);
            write_ok(Vec::new(), serde_json::to_vec(&meta).unwrap_or_default())
        }
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_trim_silence(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: silence::TrimSilenceOpts = match parse_opts(opts_ptr, opts_len) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match resample::decode_audio_to_f32(data) {
        Ok(pcm) => match silence::trim_silence_pcm(&pcm, &opts) {
            Ok((samples, sr, ch, meta)) => {
                let encoded = if opts.format.as_deref() == Some("ogg") {
                    resample::encode_ogg_bytes(&samples, sr, ch)
                } else {
                    resample::encode_wav_bytes(&samples, sr, ch)
                };
                match encoded {
                    Ok(bytes) => {
                        write_ok(bytes, serde_json::to_vec(&meta).unwrap_or_default())
                    }
                    Err(e) => write_err(&e),
                }
            }
            Err(e) => write_err(&e),
        },
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_split_for_stt(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: stt_split::SplitForSttOpts = match parse_opts(opts_ptr, opts_len) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match resample::decode_audio_to_f32(data) {
        Ok(pcm) => match stt_split::split_for_stt(&pcm, &opts) {
            Ok((bytes, meta)) => write_ok(bytes, serde_json::to_vec(&meta).unwrap_or_default()),
            Err(e) => write_err(&e),
        },
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_waveform_peaks(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: PeaksOpts = match parse_opts(opts_ptr, opts_len) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match resample::decode_audio_to_f32(data) {
        Ok(pcm) => {
            let mono = resample::to_mono(&pcm.samples_interleaved, pcm.channels);
            let (bytes, meta) =
                peaks::compute_waveform_peaks(&mono, pcm.sample_rate, opts.buckets.unwrap_or(1000));
            write_ok(bytes, serde_json::to_vec(&meta).unwrap_or_default())
        }
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_measure_loudness(ptr: u32, len: u32) -> u32 {
    with_input_bytes(ptr, len, |data| match dsp::measure_loudness(data) {
        Ok(m) => write_ok(Vec::new(), serde_json::to_vec(&m).unwrap_or_default()),
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_normalize_audio(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: dsp::NormalizeAudioOpts = match parse_opts(opts_ptr, opts_len) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match dsp::normalize_audio(data, &opts) {
        Ok((bytes, meta)) => write_ok(bytes, serde_json::to_vec(&meta).unwrap_or_default()),
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_detect_speaker_hints(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: speaker_hints::DetectSpeakerHintsOpts = match parse_opts(opts_ptr, opts_len) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match speaker_hints::detect_speaker_hints(data, &opts) {
        Ok(hints) => write_ok(Vec::new(), serde_json::to_vec(&hints).unwrap_or_default()),
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_enhance_speech(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: speech_enhance::SpeechEnhanceOpts = match parse_opts(opts_ptr, opts_len) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match speech_enhance::enhance_speech(data, &opts) {
        Ok((bytes, meta)) => write_ok(bytes, serde_json::to_vec(&meta).unwrap_or_default()),
        Err(e) => write_err(&e),
    })
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressAudioOpts {
    pub preset: Option<String>,
    pub format: Option<String>,
    pub target_sample_rate: Option<u32>,
    pub target_channels: Option<u16>,
    pub bit_depth: Option<u8>,
    pub target_bitrate_kbps: Option<u32>,
    pub keep_original_if_smaller: Option<bool>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioCompressMeta {
    pub original_sample_rate: u32,
    pub original_channels: u16,
    pub sample_rate: u32,
    pub channels: u16,
    pub original_bytes: usize,
    pub output_bytes: usize,
    pub mime_type: String,
    pub status: CompressionStatus,
    pub upscale_prevented: bool,
}

fn resolve_audio_preset(preset: Option<&str>) -> (Option<u32>, Option<u16>, u8) {
    match preset {
        Some("voice-low") => (Some(16_000), Some(1), 8),
        Some("voice-standard") => (Some(24_000), Some(1), 16),
        Some("music-medium") => (Some(44_100), Some(2), 16),
        Some("archive") => (None, None, 16),
        _ => (Some(24_000), Some(1), 16),
    }
}

fn audio_format_mime(format: &str) -> &'static str {
    match format {
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "mp3" => "audio/mpeg",
        "flac" => "audio/flac",
        "m4a" | "mp4" => "audio/mp4",
        "webm" => "audio/webm",
        _ => "application/octet-stream",
    }
}

/// Downscale-only audio compression in pure Rust (WAV 8/16-bit downsample + mono downmix).
pub fn compress_audio_bytes(
    data: &[u8],
    opts: &CompressAudioOpts,
) -> Result<(Vec<u8>, AudioCompressMeta), MediaWasmError> {
    let target_fmt = match opts.format.as_deref() {
        None | Some("wav") => "wav",
        Some("ogg") => "ogg",
        Some(other) => {
            return Err(MediaWasmError::unsupported_format(&format!(
                "unsupported audio compression output format: {other}"
            )));
        }
    };

    let probe = probe::probe_audio_bytes(data)?;
    let (p_sr, p_ch, p_depth) = resolve_audio_preset(opts.preset.as_deref());
    let keep_orig = opts.keep_original_if_smaller.unwrap_or(true);
    let req_bit_depth = opts.bit_depth.unwrap_or(p_depth);

    // Fast path: avoid decoding full PCM when probe metadata already proves no downscale is needed.
    if probe.sample_rate > 0 && probe.channels > 0 {
        let req_sr_probe = opts.target_sample_rate.or(p_sr).unwrap_or(probe.sample_rate);
        let req_ch_probe = opts.target_channels.or(p_ch).unwrap_or(probe.channels);
        let mut probe_upscale = req_sr_probe > probe.sample_rate || req_ch_probe > probe.channels;
        let probe_bit_depth = if let Some(src_depth) = probe.bit_depth {
            if u16::from(req_bit_depth) > src_depth {
                probe_upscale = true;
                src_depth.min(u16::from(u8::MAX)) as u8
            } else {
                req_bit_depth
            }
        } else {
            req_bit_depth
        };
        if let (Some(src_bps), Some(req_kbps)) = (probe.bitrate_bps, opts.target_bitrate_kbps) {
            if u64::from(req_kbps) * 1000 > src_bps {
                probe_upscale = true;
            }
        }
        let target_sr_probe = req_sr_probe.min(probe.sample_rate);
        let target_ch_probe = req_ch_probe.min(probe.channels).max(1);
        let same_fmt_probe = target_fmt == probe.format;
        let unchanged_probe = same_fmt_probe
            && target_sr_probe == probe.sample_rate
            && target_ch_probe == probe.channels
            && probe
                .bit_depth
                .map(|d| u16::from(probe_bit_depth) >= d)
                .unwrap_or(probe_bit_depth == 16);
        if unchanged_probe && probe_upscale {
            resample::validate_sample_rate(target_sr_probe)?;
            return Ok((
                data.to_vec(),
                AudioCompressMeta {
                    original_sample_rate: probe.sample_rate,
                    original_channels: probe.channels,
                    sample_rate: probe.sample_rate,
                    channels: probe.channels,
                    original_bytes: data.len(),
                    output_bytes: data.len(),
                    mime_type: audio_format_mime(probe.format).to_string(),
                    status: CompressionStatus::SkippedNoUpscale,
                    upscale_prevented: true,
                },
            ));
        }
    }

    let pcm = resample::decode_audio_to_f32(data)?;

    let req_sr = opts.target_sample_rate.or(p_sr).unwrap_or(pcm.sample_rate);
    let req_ch = opts.target_channels.or(p_ch).unwrap_or(pcm.channels);

    let mut upscale_prevented = req_sr > pcm.sample_rate || req_ch > pcm.channels;
    let bit_depth = if let Some(src_depth) = probe.bit_depth {
        if u16::from(req_bit_depth) > src_depth {
            upscale_prevented = true;
            src_depth.min(u16::from(u8::MAX)) as u8
        } else {
            req_bit_depth
        }
    } else {
        req_bit_depth
    };
    if let (Some(src_bps), Some(req_kbps)) = (probe.bitrate_bps, opts.target_bitrate_kbps) {
        if u64::from(req_kbps) * 1000 > src_bps {
            upscale_prevented = true;
        }
    }

    let target_sr = req_sr.min(pcm.sample_rate);
    let target_ch = req_ch.min(pcm.channels).max(1);
    resample::validate_sample_rate(target_sr)?;

    let same_format = target_fmt == probe.format;
    let unchanged_params = same_format
        && target_sr == pcm.sample_rate
        && target_ch == pcm.channels
        && probe
            .bit_depth
            .map(|d| u16::from(bit_depth) >= d)
            .unwrap_or(bit_depth == 16);

    if unchanged_params && upscale_prevented {
        return Ok((
            data.to_vec(),
            AudioCompressMeta {
                original_sample_rate: pcm.sample_rate,
                original_channels: pcm.channels,
                sample_rate: pcm.sample_rate,
                channels: pcm.channels,
                original_bytes: data.len(),
                output_bytes: data.len(),
                mime_type: audio_format_mime(probe.format).to_string(),
                status: CompressionStatus::SkippedNoUpscale,
                upscale_prevented: true,
            },
        ));
    }

    let converted = resample::convert_channels(&pcm.samples_interleaved, pcm.channels, target_ch)?;
    let resampled = resample::resample_interleaved(&converted, target_ch, pcm.sample_rate, target_sr)?;
    let out_bytes = match target_fmt {
        "ogg" => resample::encode_ogg_bytes(&resampled, target_sr, target_ch)?,
        _ => resample::encode_wav_bytes_with_depth(&resampled, target_sr, target_ch, bit_depth)?,
    };
    let mime_type = audio_format_mime(target_fmt).to_string();

    if keep_orig && out_bytes.len() >= data.len() && (unchanged_params || opts.format.is_none()) {
        return Ok((
            data.to_vec(),
            AudioCompressMeta {
                original_sample_rate: pcm.sample_rate,
                original_channels: pcm.channels,
                sample_rate: pcm.sample_rate,
                channels: pcm.channels,
                original_bytes: data.len(),
                output_bytes: data.len(),
                mime_type: audio_format_mime(probe.format).to_string(),
                status: CompressionStatus::KeptOriginalSmaller,
                upscale_prevented,
            },
        ));
    }

    let out_len = out_bytes.len();
    let status = if upscale_prevented {
        CompressionStatus::ClampedNoUpscale
    } else {
        CompressionStatus::Compressed
    };
    Ok((
        out_bytes,
        AudioCompressMeta {
            original_sample_rate: pcm.sample_rate,
            original_channels: pcm.channels,
            sample_rate: target_sr,
            channels: target_ch,
            original_bytes: data.len(),
            output_bytes: out_len,
            mime_type,
            status,
            upscale_prevented,
        },
    ))
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_compress(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    let opts: CompressAudioOpts = match parse_opts(opts_ptr, opts_len) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match compress_audio_bytes(data, &opts) {
        Ok((bytes, meta)) => write_ok(bytes, serde_json::to_vec(&meta).unwrap_or_default()),
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn aud_analyze_segments(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: segments::AnalyzeAudioSegmentsOpts = match parse_opts(opts_ptr, opts_len) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match segments::analyze_audio_segments(data, &opts) {
        Ok(res) => write_ok(Vec::new(), serde_json::to_vec(&res).unwrap_or_default()),
        Err(e) => write_err(&e),
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod compress_regression_tests {
    use super::*;

    fn make_8bit_wav(sample_rate: u32, channels: u16, frames: usize) -> Vec<u8> {
        let samples: Vec<f32> = (0..frames * usize::from(channels))
            .map(|i| (i as f32 * 0.1).sin() * 0.5)
            .collect();
        resample::encode_wav_bytes_with_depth(&samples, sample_rate, channels, 8).unwrap()
    }

    #[test]
    fn rejects_unsupported_output_format() {
        let wav = make_8bit_wav(16_000, 1, 800);
        let err = compress_audio_bytes(
            &wav,
            &CompressAudioOpts {
                format: Some("mp3".to_string()),
                ..Default::default()
            },
        )
        .unwrap_err();
        assert_eq!(err.code, "MD1002_UNSUPPORTED_FORMAT");
    }

    #[test]
    fn never_upscales_8bit_wav_to_16bit() {
        let wav8 = make_8bit_wav(16_000, 1, 1600);
        let (out, meta) = compress_audio_bytes(
            &wav8,
            &CompressAudioOpts {
                target_sample_rate: Some(16_000),
                target_channels: Some(1),
                bit_depth: Some(16),
                ..Default::default()
            },
        )
        .unwrap();
        assert!(meta.upscale_prevented);
        let probed = probe::probe_audio_bytes(&out).unwrap();
        assert_eq!(probed.bit_depth, Some(8));
        assert_eq!(meta.mime_type, "audio/wav");
    }

    #[test]
    fn maps_audio_format_to_true_mime() {
        assert_eq!(audio_format_mime("mp3"), "audio/mpeg");
        assert_eq!(audio_format_mime("flac"), "audio/flac");
        assert_eq!(audio_format_mime("ogg"), "audio/ogg");
        assert_eq!(audio_format_mime("wav"), "audio/wav");
        assert_eq!(audio_format_mime("m4a"), "audio/mp4");
        assert_eq!(audio_format_mime("webm"), "audio/webm");
    }
}

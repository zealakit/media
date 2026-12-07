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
pub use zealakit_media_common::{MediaDomain, MediaError, MediaWasmError};

#[cfg(feature = "wasm-abi")]
pub use zealakit_media_common::wasm_abi::{
    alloc_bytes, dealloc_bytes, result_header_ptr, shrink_last_output,
};

#[cfg(feature = "wasm-abi")]
use serde_json::json;
#[cfg(feature = "wasm-abi")]
use zealakit_media_common::wasm_abi::{with_input_bytes, write_err, write_ok};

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
    with_input_bytes(ptr, len, |raw| {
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
    })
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
    let converted = resample::convert_channels(sliced, pcm.channels, target_ch);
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
            let mut out = Vec::with_capacity(pcm.samples_interleaved.len() * 4);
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

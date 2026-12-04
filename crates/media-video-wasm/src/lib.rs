#![deny(clippy::unwrap_used, clippy::expect_used)]
#![cfg_attr(not(feature = "wasm-abi"), forbid(unsafe_code))]
#![cfg_attr(feature = "wasm-abi", deny(unsafe_code))]

pub mod anim;
pub mod assign_audio;
pub mod contact_sheet;
pub mod demux_audio;
pub mod drm_guard;
pub mod ebml;
pub mod frame_quality;
pub mod isobmff;
pub mod scene_delta;
pub mod splice;
pub mod subtitles;
pub mod trim_mux;

pub use anim::{export_animation_from_rgba, ExportAnimOpts};
pub use assign_audio::{assign_audio_to_video, AssignAudioMeta, AssignAudioOpts};
pub use contact_sheet::{
    build_contact_sheet, ContactSheetOpts, ContactSheetRect, ContactSheetTileInput,
    ContactSheetTileMeta,
};
pub use demux_audio::demux_audio_track;
pub use frame_quality::{evaluate_frame_quality, FrameQualityFilterOpts, FrameQualityMetrics};
pub use isobmff::{
    AudioTrackMeta, SubtitleTrackMeta, VideoChapterMeta, VideoColorInfo, VideoProbeMeta,
    VideoTrackMeta,
};
pub use scene_delta::{evaluate_scene_delta, SceneDeltaResult};
pub use splice::{splice_video_keyframe, SpliceVideoMeta, SpliceVideoOpts};
pub use subtitles::{
    format_subtitles, parse_subtitles, remap_subtitles_for_segments, validate_subtitles,
    SubtitleCue, SubtitleTimingIssue, SubtitleValidationOpts, SubtitleValidationResult,
    TimeSegment,
};
pub use trim_mux::{
    mux_mp4_from_chunks, scan_box_ranges, trim_mp4_buffer, ByteRangeRequest, MuxChunkMeta,
    MuxMp4Opts, ScanBoxOutcome, VideoTrimOpts,
};
pub use zealakit_media_common::{MediaDomain, MediaError, MediaWasmError};

#[cfg(feature = "wasm-abi")]
pub use zealakit_media_common::wasm_abi::{
    alloc_bytes, dealloc_bytes, result_header_ptr, shrink_last_output,
};

#[cfg(feature = "wasm-abi")]
use serde_json::json;
#[cfg(feature = "wasm-abi")]
use zealakit_media_common::wasm_abi::{with_input_bytes, write_err, write_ok};

/// Probe an MP4/MOV/M4A (ISO-BMFF) or WebM/MKV (EBML) buffer.
pub fn probe_video(data: &[u8]) -> Result<VideoProbeMeta, MediaError> {
    probe_video_buffer(data)
}

/// Probe an MP4/MOV/M4A (ISO-BMFF) or WebM/MKV (EBML) buffer.
pub fn probe_video_buffer(data: &[u8]) -> Result<isobmff::VideoProbeMeta, MediaWasmError> {
    if data.len() < 8 {
        return Err(MediaWasmError::empty_or_truncated(data.len()));
    }
    if data[..4] == [0x1A, 0x45, 0xDF, 0xA3] {
        return ebml::probe_ebml(data);
    }
    let parsed = isobmff::parse_isobmff(data, data.len() as u64)?;
    Ok(isobmff::to_probe_meta(&parsed, data.len() as u64))
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_probe_buffer(
    ptr: u32,
    len: u32,
    _opts_ptr: u32,
    _opts_len: u32,
) -> u32 {
    with_input_bytes(ptr, len, |data| match probe_video_buffer(data) {
        Ok(meta) => write_ok(Vec::new(), serde_json::to_vec(&meta).unwrap_or_default()),
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_scan_box_ranges(
    chunk_ptr: u32,
    chunk_len: u32,
    total_lo: u32,
    total_hi: u32,
    offset_lo: u32,
    offset_hi: u32,
) -> u32 {
    let total_len = (u64::from(total_hi) << 32) | u64::from(total_lo);
    let offset = (u64::from(offset_hi) << 32) | u64::from(offset_lo);
    with_input_bytes(chunk_ptr, chunk_len, |chunk| {
        match trim_mux::scan_box_ranges(chunk, total_len, offset) {
            Ok(outcome) => write_ok(Vec::new(), serde_json::to_vec(&outcome).unwrap_or_default()),
            Err(e) => write_err(&e),
        }
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_trim_keyframe(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: trim_mux::VideoTrimOpts = match with_input_bytes(opts_ptr, opts_len, |raw| {
        serde_json::from_slice(raw).map_err(|e| {
            MediaWasmError::new(
                "MD1006_INVALID_TOOL_ARGS",
                MediaDomain::Video,
                true,
                format!("Invalid trim options JSON: {e}"),
                json!({}),
            )
        })
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };

    with_input_bytes(ptr, len, |data| match trim_mux::trim_mp4_buffer(data, &opts) {
        Ok(bytes) => write_ok(bytes, b"{}".to_vec()),
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_build_trimmed_mp4(
    moov_ptr: u32,
    moov_len: u32,
    mdat_slice_ptr: u32,
    mdat_slice_len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: trim_mux::VideoTrimOpts = match with_input_bytes(opts_ptr, opts_len, |raw| {
        serde_json::from_slice(raw).map_err(|e| {
            MediaWasmError::new(
                "MD1006_INVALID_TOOL_ARGS",
                MediaDomain::Video,
                true,
                format!("Invalid trim options JSON: {e}"),
                json!({}),
            )
        })
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(moov_ptr, moov_len, |moov| {
        with_input_bytes(mdat_slice_ptr, mdat_slice_len, |mdat_slice| {
            let mut combined = Vec::with_capacity(moov.len() + mdat_slice.len() + 24);
            combined.extend_from_slice(&isobmff::make_box(b"ftyp", b"isom\x00\x00\x02\x00isom"));
            combined.extend_from_slice(moov);
            combined.extend_from_slice(mdat_slice);
            match trim_mux::trim_mp4_buffer(&combined, &opts) {
                Ok(bytes) => write_ok(bytes, b"{}".to_vec()),
                Err(e) => write_err(&e),
            }
        })
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_demux_audio(ptr: u32, len: u32, track_index: u32) -> u32 {
    with_input_bytes(ptr, len, |data| {
        match demux_audio::demux_audio_track(data, track_index as usize) {
            Ok(bytes) => write_ok(bytes, b"{}".to_vec()),
            Err(e) => write_err(&e),
        }
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_assign_audio(
    vid_ptr: u32,
    vid_len: u32,
    aud_ptr: u32,
    aud_len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: assign_audio::AssignAudioOpts = match with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            Ok(assign_audio::AssignAudioOpts::default())
        } else {
            serde_json::from_slice(raw).map_err(|e| {
                MediaWasmError::new(
                    "MD1006_INVALID_TOOL_ARGS",
                    MediaDomain::Video,
                    true,
                    format!("Invalid assign-audio options JSON: {e}"),
                    json!({}),
                )
            })
        }
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(vid_ptr, vid_len, |vid_data| {
        with_input_bytes(aud_ptr, aud_len, |aud_data| {
            match assign_audio::assign_audio_to_video(vid_data, aud_data, &opts) {
                Ok((bytes, meta)) => write_ok(bytes, serde_json::to_vec(&meta).unwrap_or_default()),
                Err(e) => write_err(&e),
            }
        })
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_mux_mp4_from_chunks(
    chunks_ptr: u32,
    chunks_len: u32,
    meta_ptr: u32,
    meta_len: u32,
) -> u32 {
    let opts: trim_mux::MuxMp4Opts = match with_input_bytes(meta_ptr, meta_len, |raw| {
        serde_json::from_slice(raw).map_err(|e| {
            MediaWasmError::new(
                "MD1006_INVALID_TOOL_ARGS",
                MediaDomain::Video,
                true,
                format!("Invalid mux options JSON: {e}"),
                json!({}),
            )
        })
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(chunks_ptr, chunks_len, |buf| {
        match trim_mux::mux_mp4_from_chunks(buf, &opts) {
            Ok(bytes) => write_ok(bytes, b"{}".to_vec()),
            Err(e) => write_err(&e),
        }
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_scene_histogram_delta(
    rgba_ptr: u32,
    rgba_len: u32,
    _width: u32,
    _height: u32,
    prev_hist_ptr: u32,
    threshold_milli: u32,
) -> u32 {
    let threshold = f64::from(threshold_milli) / 1000.0;
    with_input_bytes(rgba_ptr, rgba_len, |rgba| {
        let prev_opt: Option<Vec<f32>> = if prev_hist_ptr != 0 {
            with_input_bytes(prev_hist_ptr, 64 * 4, |raw| {
                let mut v = Vec::with_capacity(64);
                for chunk in raw.as_chunks::<4>().0 {
                    v.push(f32::from_le_bytes(*chunk));
                }
                Some(v)
            })
        } else {
            None
        };
        let res = scene_delta::evaluate_scene_delta(rgba, prev_opt.as_deref(), threshold);
        write_ok(Vec::new(), serde_json::to_vec(&res).unwrap_or_default())
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_splice_keyframe(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: splice::SpliceVideoOpts = match with_input_bytes(opts_ptr, opts_len, |raw| {
        serde_json::from_slice(raw).map_err(|e| {
            MediaWasmError::new(
                "MD1006_INVALID_TOOL_ARGS",
                MediaDomain::Video,
                true,
                format!("Invalid splice options JSON: {e}"),
                json!({}),
            )
        })
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
    with_input_bytes(ptr, len, |data| match splice::splice_video_keyframe(data, &opts) {
        Ok((bytes, meta)) => write_ok(bytes, serde_json::to_vec(&meta).unwrap_or_default()),
        Err(e) => write_err(&e),
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_parse_subtitles(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    #[derive(Default, serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct SubOpts {
        format: Option<String>,
    }
    let opts: SubOpts = with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            SubOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    });
    with_input_bytes(ptr, len, |raw| {
        let text = String::from_utf8_lossy(raw);
        match subtitles::parse_subtitles(&text, opts.format.as_deref()) {
            Ok(cues) => write_ok(Vec::new(), serde_json::to_vec(&cues).unwrap_or_default()),
            Err(e) => write_err(&e),
        }
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_format_subtitles(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    #[derive(Default, serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct FmtOpts {
        format: Option<String>,
    }
    let opts: FmtOpts = with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            FmtOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    });
    with_input_bytes(ptr, len, |raw| {
        let cues: Vec<subtitles::SubtitleCue> = match serde_json::from_slice(raw) {
            Ok(c) => c,
            Err(e) => {
                return write_err(&MediaWasmError::subtitle_cues_invalid(&format!(
                    "invalid cues JSON: {e}"
                )));
            }
        };
        let fmt = opts.format.as_deref().unwrap_or("vtt");
        match subtitles::format_subtitles(&cues, fmt) {
            Ok(text) => write_ok(text.into_bytes(), b"{}".to_vec()),
            Err(e) => write_err(&e),
        }
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_remap_subtitles(ptr: u32, len: u32) -> u32 {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RemapPayload {
        cues: Vec<subtitles::SubtitleCue>,
        kept_segments: Vec<subtitles::TimeSegment>,
    }
    with_input_bytes(ptr, len, |raw| {
        let payload: RemapPayload = match serde_json::from_slice(raw) {
            Ok(p) => p,
            Err(e) => {
                return write_err(&MediaWasmError::subtitle_cues_invalid(&format!(
                    "invalid remap JSON: {e}"
                )));
            }
        };
        let remapped =
            subtitles::remap_subtitles_for_segments(&payload.cues, &payload.kept_segments);
        write_ok(Vec::new(), serde_json::to_vec(&remapped).unwrap_or_default())
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_export_animation(
    frames_ptr: u32,
    frames_len: u32,
    width: u32,
    height: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: anim::ExportAnimOpts = with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            anim::ExportAnimOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    });
    with_input_bytes(frames_ptr, frames_len, |frames| {
        match anim::export_animation_from_rgba(frames, width, height, &opts) {
            Ok((bytes, meta)) => write_ok(bytes, meta),
            Err(e) => write_err(&e),
        }
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_validate_subtitles(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    let opts: subtitles::SubtitleValidationOpts = with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            subtitles::SubtitleValidationOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    });
    with_input_bytes(ptr, len, |raw| {
        let cues: Vec<subtitles::SubtitleCue> = match serde_json::from_slice(raw) {
            Ok(c) => c,
            Err(e) => {
                return write_err(&MediaWasmError::subtitle_cues_invalid(&format!(
                    "invalid cues JSON: {e}"
                )));
            }
        };
        let res = subtitles::validate_subtitles(&cues, &opts);
        write_ok(Vec::new(), serde_json::to_vec(&res).unwrap_or_default())
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_evaluate_frame_quality(
    ptr: u32,
    len: u32,
    width: u32,
    height: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: frame_quality::FrameQualityFilterOpts = with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            frame_quality::FrameQualityFilterOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    });
    with_input_bytes(ptr, len, |rgba| {
        let metrics = frame_quality::evaluate_frame_quality(rgba, width, height, &opts);
        write_ok(Vec::new(), serde_json::to_vec(&metrics).unwrap_or_default())
    })
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_build_contact_sheet(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    let opts: contact_sheet::ContactSheetOpts = with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            contact_sheet::ContactSheetOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    });
    with_input_bytes(ptr, len, |packed| {
        match contact_sheet::build_contact_sheet(packed, &opts) {
            Ok((bytes, width, height, tiles)) => {
                let meta = serde_json::to_vec(&json!({
                    "format": "webp",
                    "mimeType": "image/webp",
                    "width": width,
                    "height": height,
                    "byteLength": bytes.len(),
                    "tiles": tiles,
                }))
                .unwrap_or_default();
                write_ok(bytes, meta)
            }
            Err(e) => write_err(&e),
        }
    })
}

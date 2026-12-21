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
pub use zealakit_media_common::{
    sniff_format, CompressionStatus, MediaContainer, MediaDomain, MediaError, MediaWasmError,
    VIDEO_MAX_DIM, VIDEO_MAX_TYPED_ARRAY_BYTES,
};

#[cfg(feature = "wasm-abi")]
pub use zealakit_media_common::wasm_abi::{
    alloc_bytes, dealloc_bytes, result_header_ptr, shrink_last_output,
};

#[cfg(feature = "wasm-abi")]
use serde_json::json;
#[cfg(feature = "wasm-abi")]
use zealakit_media_common::wasm_abi::{try_with_input_bytes, with_input_bytes, write_err, write_ok};

/// Probe an MP4/MOV/M4A (ISO-BMFF) or WebM/MKV (EBML) buffer.
pub fn probe_video(data: &[u8]) -> Result<VideoProbeMeta, MediaError> {
    probe_video_buffer(data)
}

/// Probe an MP4/MOV/M4A (ISO-BMFF) or WebM/MKV (EBML) buffer.
pub fn probe_video_buffer(data: &[u8]) -> Result<isobmff::VideoProbeMeta, MediaWasmError> {
    if data.len() > VIDEO_MAX_TYPED_ARRAY_BYTES {
        return Err(MediaWasmError::input_too_large(
            data.len() as u64,
            VIDEO_MAX_TYPED_ARRAY_BYTES as u64,
        ));
    }
    match sniff_format(data)? {
        MediaContainer::WebM | MediaContainer::Mkv => ebml::probe_ebml(data),
        MediaContainer::Mp4 | MediaContainer::Mov => {
            let parsed = isobmff::parse_isobmff(data, data.len() as u64)?;
            Ok(isobmff::to_probe_meta(&parsed, data.len() as u64))
        }
        _ => Err(MediaWasmError::unsupported_format(
            "buffer is not a supported video container",
        )),
    }
}

#[derive(Debug, Default, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanVideoCompressOpts {
    pub preset: Option<String>,
    pub max_width: Option<u32>,
    pub max_height: Option<u32>,
    pub target_fps: Option<f64>,
    pub target_bitrate_bps: Option<u32>,
    pub skip_if_smaller_or_equal: Option<bool>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoCompressionPlan {
    pub source_mime_type: String,
    pub source_width: u32,
    pub source_height: u32,
    pub target_width: u32,
    pub target_height: u32,
    pub source_fps: Option<f64>,
    pub target_fps: Option<f64>,
    pub source_bitrate_bps: Option<u32>,
    pub target_bitrate_bps: u32,
    pub status: CompressionStatus,
    pub upscale_prevented: bool,
    pub needs_transcode: bool,
}

fn video_container_mime(container: &str) -> &'static str {
    match container {
        "mp4" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        _ => "application/octet-stream",
    }
}

fn resolve_video_preset(preset: Option<&str>) -> (Option<u32>, Option<u32>, Option<f64>, u32) {
    match preset {
        Some("360p") => (Some(640), Some(360), Some(30.0), 800_000),
        Some("480p") => (Some(854), Some(480), Some(30.0), 1_500_000),
        Some("720p") => (Some(1280), Some(720), Some(30.0), 3_000_000),
        Some("1080p") => (Some(1920), Some(1080), Some(30.0), 5_000_000),
        Some("web-low") => (Some(854), Some(480), Some(24.0), 1_000_000),
        Some("web-medium") => (Some(1280), Some(720), Some(30.0), 2_200_000),
        _ => (Some(1280), Some(720), Some(30.0), 2_500_000),
    }
}

fn even_floor_ge2(v: u32) -> u32 {
    if v <= 2 {
        2
    } else {
        v & !1
    }
}

/// Compute a deterministic, downscale-only video compression plan from probe metadata.
pub fn plan_video_compression(
    probe: &VideoProbeMeta,
    opts: &PlanVideoCompressOpts,
) -> Result<VideoCompressionPlan, MediaWasmError> {
    let track = probe
        .video_tracks
        .first()
        .ok_or_else(|| MediaWasmError::invalid_container("no video track present"))?;
    let src_w = track.width;
    let src_h = track.height;
    if src_w == 0 || src_h == 0 || src_w > VIDEO_MAX_DIM || src_h > VIDEO_MAX_DIM {
        return Err(MediaWasmError::dimensions_exceeded(
            src_w,
            src_h,
            VIDEO_MAX_DIM,
            u64::from(VIDEO_MAX_DIM) * u64::from(VIDEO_MAX_DIM),
        ));
    }

    let (pw, ph, p_fps, p_bps) = resolve_video_preset(opts.preset.as_deref());
    let req_w = opts.max_width.or(pw).unwrap_or(src_w);
    let req_h = opts.max_height.or(ph).unwrap_or(src_h);
    let req_fps = opts
        .target_fps
        .filter(|f| f.is_finite() && *f > 0.0)
        .or(p_fps);
    let req_bps = opts.target_bitrate_bps.unwrap_or(p_bps).max(64_000);
    let skip_if_smaller = opts.skip_if_smaller_or_equal.unwrap_or(true);

    let mut upscale_prevented = req_w > src_w || req_h > src_h;
    let (target_w, target_h) = if req_w >= src_w && req_h >= src_h {
        (src_w, src_h)
    } else {
        let scale = (f64::from(req_w) / f64::from(src_w))
            .min(f64::from(req_h) / f64::from(src_h))
            .min(1.0);
        let scaled_w = even_floor_ge2((f64::from(src_w) * scale).floor() as u32).min(src_w);
        let scaled_h = even_floor_ge2((f64::from(src_h) * scale).floor() as u32).min(src_h);
        (scaled_w.max(1), scaled_h.max(1))
    };

    let src_fps = if track.fps.is_finite() && track.fps > 0.0 {
        Some(track.fps)
    } else {
        None
    };
    let target_fps = match (src_fps, req_fps) {
        (Some(sf), Some(rf)) if rf > sf => {
            upscale_prevented = true;
            Some(sf)
        }
        (_, Some(rf)) => Some(rf),
        (Some(sf), None) => Some(sf),
        (None, None) => None,
    };

    let src_bps: Option<u32> = track
        .bitrate_bps
        .or(probe.bitrate_bps)
        .filter(|&b| b > 0)
        .map(|b| b.min(u64::from(u32::MAX)) as u32);
    let target_bitrate_bps = match src_bps {
        Some(sb) if req_bps > sb => {
            upscale_prevented = true;
            sb
        }
        _ => req_bps,
    };

    let dims_unchanged = target_w == src_w && target_h == src_h;
    let fps_unchanged = match (src_fps, target_fps) {
        (Some(sf), Some(tf)) => tf >= sf,
        (None, _) => true,
        (Some(_), None) => true,
    };
    let bitrate_unchanged = match src_bps {
        Some(sb) => target_bitrate_bps >= sb,
        None => opts.target_bitrate_bps.is_none() && dims_unchanged,
    };

    let already_within_target = dims_unchanged && fps_unchanged && bitrate_unchanged;
    let (status, needs_transcode) = if skip_if_smaller && already_within_target {
        (CompressionStatus::SkippedNoUpscale, false)
    } else if upscale_prevented {
        (CompressionStatus::ClampedNoUpscale, true)
    } else {
        (CompressionStatus::TranscodeRequired, true)
    };

    Ok(VideoCompressionPlan {
        source_mime_type: video_container_mime(probe.container).to_string(),
        source_width: src_w,
        source_height: src_h,
        target_width: target_w,
        target_height: target_h,
        source_fps: src_fps,
        target_fps,
        source_bitrate_bps: src_bps,
        target_bitrate_bps,
        status,
        upscale_prevented,
        needs_transcode,
    })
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
    let opts: trim_mux::VideoTrimOpts = match try_with_input_bytes(opts_ptr, opts_len, |raw| {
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
        Ok(Ok(o)) => o,
        Ok(Err(e)) | Err(e) => return write_err(&e),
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
    let opts: trim_mux::VideoTrimOpts = match try_with_input_bytes(opts_ptr, opts_len, |raw| {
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
        Ok(Ok(o)) => o,
        Ok(Err(e)) | Err(e) => return write_err(&e),
    };
    with_input_bytes(moov_ptr, moov_len, |moov| {
        with_input_bytes(mdat_slice_ptr, mdat_slice_len, |mdat_slice| {
            let Some(cap) = moov
                .len()
                .checked_add(mdat_slice.len())
                .and_then(|n| n.checked_add(24))
            else {
                return write_err(&MediaWasmError::invalid_container(
                    "Trimmed MP4 size overflow.",
                ));
            };
            let mut combined = Vec::with_capacity(cap);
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
    let opts: assign_audio::AssignAudioOpts = match try_with_input_bytes(opts_ptr, opts_len, |raw| {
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
        Ok(Ok(o)) => o,
        Ok(Err(e)) | Err(e) => return write_err(&e),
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
    let opts: trim_mux::MuxMp4Opts = match try_with_input_bytes(meta_ptr, meta_len, |raw| {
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
        Ok(Ok(o)) => o,
        Ok(Err(e)) | Err(e) => return write_err(&e),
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
            match try_with_input_bytes(prev_hist_ptr, 64 * 4, |raw| {
                let mut v = Vec::with_capacity(64);
                for chunk in raw.as_chunks::<4>().0 {
                    v.push(f32::from_le_bytes(*chunk));
                }
                Some(v)
            }) {
                Ok(v) => v,
                Err(e) => return write_err(&e),
            }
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
    let opts: splice::SpliceVideoOpts = match try_with_input_bytes(opts_ptr, opts_len, |raw| {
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
        Ok(Ok(o)) => o,
        Ok(Err(e)) | Err(e) => return write_err(&e),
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
    let opts: SubOpts = match try_with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            SubOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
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
    let opts: FmtOpts = match try_with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            FmtOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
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
    let opts: anim::ExportAnimOpts = match try_with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            anim::ExportAnimOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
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
    let opts: subtitles::SubtitleValidationOpts = match try_with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            subtitles::SubtitleValidationOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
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
    let opts: frame_quality::FrameQualityFilterOpts = match try_with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            frame_quality::FrameQualityFilterOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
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
    let opts: contact_sheet::ContactSheetOpts = match try_with_input_bytes(opts_ptr, opts_len, |raw| {
        if raw.is_empty() {
            contact_sheet::ContactSheetOpts::default()
        } else {
            serde_json::from_slice(raw).unwrap_or_default()
        }
    }) {
        Ok(o) => o,
        Err(e) => return write_err(&e),
    };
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


#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn vid_plan_compress(
    ptr: u32,
    len: u32,
    opts_ptr: u32,
    opts_len: u32,
) -> u32 {
    with_input_bytes(ptr, len, |data| {
        with_input_bytes(opts_ptr, opts_len, |opts_raw| {
            let opts: PlanVideoCompressOpts = if opts_raw.is_empty() {
                PlanVideoCompressOpts::default()
            } else {
                match serde_json::from_slice(opts_raw) {
                    Ok(v) => v,
                    Err(_) => return write_err(&MediaWasmError::invalid_container("invalid compress opts")),
                }
            };
            match probe_video_buffer(data).and_then(|probe| plan_video_compression(&probe, &opts)) {
                Ok(plan) => write_ok(Vec::new(), serde_json::to_vec(&plan).unwrap_or_default()),
                Err(e) => write_err(&e),
            }
        })
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod plan_regression_tests {
    use super::*;

    fn sample_probe(container: &'static str, bitrate_bps: Option<u64>) -> VideoProbeMeta {
        VideoProbeMeta {
            container,
            duration_ms: 1000.0,
            width: 640,
            height: 360,
            fps: 24.0,
            bitrate_bps,
            is_encrypted: false,
            has_video: true,
            has_audio: false,
            video_tracks: vec![VideoTrackMeta {
                track_id: 1,
                codec: "avc1".to_string(),
                width: 640,
                height: 360,
                fps: 24.0,
                effective_fps: Some(24.0),
                is_vfr: Some(false),
                has_b_frames: Some(false),
                total_frames: Some(24),
                avg_gop_frames: Some(24.0),
                rotation_degrees: Some(0),
                color_info: None,
                bitrate_bps,
                keyframe_count: 1,
            }],
            audio_tracks: vec![],
            subtitle_tracks: vec![],
            chapters: vec![],
            keyframe_timestamps_ms: vec![0.0],
            byte_length: 1024,
        }
    }

    #[test]
    fn preserves_source_mime_type_for_non_mp4_containers() {
        let webm = sample_probe("webm", None);
        let plan = plan_video_compression(
            &webm,
            &PlanVideoCompressOpts {
                preset: Some("720p".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(plan.status, CompressionStatus::SkippedNoUpscale);
        assert_eq!(plan.source_mime_type, "video/webm");

        let mov = sample_probe("mov", None);
        let mov_plan = plan_video_compression(&mov, &PlanVideoCompressOpts::default()).unwrap();
        assert_eq!(mov_plan.source_mime_type, "video/quicktime");
    }

    #[test]
    fn guards_invalid_target_fps_and_zero_source_bitrate() {
        let probe = sample_probe("mp4", Some(0));
        for bad_fps in [0.0, -15.0, f64::NAN, f64::INFINITY] {
            let plan = plan_video_compression(
                &probe,
                &PlanVideoCompressOpts {
                    target_fps: Some(bad_fps),
                    target_bitrate_bps: Some(1_000_000),
                    ..Default::default()
                },
            )
            .unwrap();
            assert!(plan.target_fps.map(|f| f.is_finite() && f > 0.0).unwrap_or(true));
            assert_eq!(plan.source_bitrate_bps, None);
            assert_eq!(plan.target_bitrate_bps, 1_000_000);
        }
    }
}

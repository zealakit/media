use zealakit_media_common::error::MediaWasmError;

use crate::drm_guard::check_ebml_drm;
use crate::isobmff::{AudioTrackMeta, VideoProbeMeta, VideoTrackMeta};

fn read_vint_id(data: &[u8], pos: usize) -> Option<(u32, usize)> {
    let first = *data.get(pos)?;
    if first == 0 {
        return None;
    }
    let width = first.leading_zeros() as usize + 1;
    if width > 4 || pos + width > data.len() {
        return None;
    }
    let mut val = 0u32;
    for i in 0..width {
        val = (val << 8) | u32::from(data[pos + i]);
    }
    Some((val, pos + width))
}

fn read_vint_size(data: &[u8], pos: usize) -> Option<(Option<u64>, usize)> {
    let first = *data.get(pos)?;
    if first == 0 {
        return None;
    }
    let width = first.leading_zeros() as usize + 1;
    if width > 8 || pos + width > data.len() {
        return None;
    }
    let mask = (1u8 << (8 - width)).wrapping_sub(1);
    let mut val = u64::from(first & mask);
    for i in 1..width {
        val = (val << 8) | u64::from(data[pos + i]);
    }
    let unknown_sentinel = (1u64 << (7 * width)) - 1;
    let size = if val == unknown_sentinel { None } else { Some(val) };
    Some((size, pos + width))
}

fn read_uint(bytes: &[u8]) -> u64 {
    let mut v = 0u64;
    for &b in bytes {
        v = (v << 8) | u64::from(b);
    }
    v
}

fn read_float(bytes: &[u8]) -> f64 {
    match bytes.len() {
        4 => f64::from(f32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])),
        8 => f64::from_be_bytes([
            bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
        ]),
        _ => 0.0,
    }
}

pub fn probe_ebml(data: &[u8]) -> Result<VideoProbeMeta, MediaWasmError> {
    if data.len() < 8 || data[..4] != [0x1A, 0x45, 0xDF, 0xA3] {
        return Err(MediaWasmError::invalid_container("Not a valid EBML/WebM header."));
    }

    let mut is_webm = true;
    let mut duration_ms = 0.0f64;
    let mut timecode_scale_ns = 1_000_000u64;
    let mut video_tracks = Vec::new();
    let mut audio_tracks = Vec::new();
    let mut keyframe_timestamps_ms = Vec::new();

    let mut pos = 0usize;
    while pos < data.len() {
        let Some((id, after_id)) = read_vint_id(data, pos) else {
            return Err(MediaWasmError::invalid_container("Truncated EBML element ID."));
        };
        let Some((size_opt, payload_start)) = read_vint_size(data, after_id) else {
            return Err(MediaWasmError::invalid_container("Truncated EBML element size."));
        };
        let payload_end = match size_opt {
            Some(sz) => {
                let sz_usize = usize::try_from(sz)
                    .map_err(|_| MediaWasmError::invalid_container("EBML element exceeds addressable range."))?;
                payload_start
                    .checked_add(sz_usize)
                    .filter(|&e| e <= data.len())
                    .ok_or_else(|| MediaWasmError::invalid_container("EBML element exceeds EOF."))?
            }
            None => data.len(),
        };
        let payload = &data[payload_start..payload_end];

        match id {
            // EBML Header / DocType
            0x1A45DFA3 | 0x18538067 | 0x1549A966 | 0x1654AE6B | 0x1C53BB6B | 0x1F43B675 => {
                // Container elements: recurse into payload
                pos = payload_start;
                continue;
            }
            0x4282 => {
                let doc_type = core::str::from_utf8(payload).unwrap_or("");
                if doc_type == "matroska" {
                    is_webm = false;
                }
            }
            0x2AD7B1 => {
                timecode_scale_ns = read_uint(payload).max(1);
            }
            0x4489 => {
                let raw_dur = read_float(payload);
                duration_ms = (raw_dur * (timecode_scale_ns as f64)) / 1_000_000.0;
            }
            0xAE => {
                // TrackEntry
                if video_tracks.len().saturating_add(audio_tracks.len()) < 64 {
                    parse_track_entry(payload, &mut video_tracks, &mut audio_tracks)?;
                }
            }
            0xBB => {
                // CuePoint -> CueTime (0xB3)
                if keyframe_timestamps_ms.len() < zealakit_media_common::VIDEO_MAX_SAMPLES {
                    if let Some(t) = parse_cue_time(payload) {
                        keyframe_timestamps_ms
                            .push((t as f64 * timecode_scale_ns as f64) / 1_000_000.0);
                    }
                }
            }
            0x5035 | 0x47E2 => {
                check_ebml_drm(id, None)?;
            }
            0x5033 | 0x47E1 => {
                check_ebml_drm(id, Some(read_uint(payload)))?;
            }
            _ => {}
        }
        pos = payload_end;
    }

    let (width, height, fps) = video_tracks
        .first()
        .map(|v| (v.width, v.height, v.fps))
        .unwrap_or((0, 0, 0.0));

    Ok(VideoProbeMeta {
        container: if is_webm { "webm" } else { "mkv" },
        duration_ms,
        width,
        height,
        fps,
        bitrate_bps: if duration_ms.is_finite() && duration_ms > 0.0 {
            let bps = (data.len() as f64 * 8_000.0) / duration_ms;
            if bps.is_finite() && bps >= 0.0 {
                Some(bps as u64)
            } else {
                None
            }
        } else {
            None
        },
        is_encrypted: false,
        has_video: !video_tracks.is_empty(),
        has_audio: !audio_tracks.is_empty(),
        video_tracks,
        audio_tracks,
        subtitle_tracks: Vec::new(),
        chapters: Vec::new(),
        keyframe_timestamps_ms,
        byte_length: data.len() as u64,
    })
}

fn parse_track_entry(
    data: &[u8],
    video_tracks: &mut Vec<VideoTrackMeta>,
    audio_tracks: &mut Vec<AudioTrackMeta>,
) -> Result<(), MediaWasmError> {
    let mut pos = 0usize;
    let mut track_id = 1u32;
    let mut track_type = 0u64;
    let mut codec = String::new();
    let mut width = 0u32;
    let mut height = 0u32;
    let mut sample_rate = 48_000u32;
    let mut channels = 2u16;

    while pos < data.len() {
        let Some((id, after_id)) = read_vint_id(data, pos) else {
            break;
        };
        let Some((Some(sz), pstart)) = read_vint_size(data, after_id) else {
            break;
        };
        let Ok(sz_usize) = usize::try_from(sz) else {
            return Err(MediaWasmError::invalid_container("EBML track element exceeds addressable range."));
        };
        let pend = pstart.saturating_add(sz_usize).min(data.len());
        let p = &data[pstart..pend];
        match id {
            0xD7 => track_id = read_uint(p) as u32,
            0x83 => track_type = read_uint(p),
            0x86 => codec = String::from_utf8_lossy(p).into_owned(),
            0xE0 | 0xE1 | 0x6D80 | 0x6240 | 0x5034 => {
                // Video/Audio/ContentEncodings/ContentEncoding/ContentCompression container: recurse into children
                pos = pstart;
                continue;
            }
            0x5035 | 0x47E2 => check_ebml_drm(id, None)?,
            0x5033 | 0x47E1 => check_ebml_drm(id, Some(read_uint(p)))?,
            0xB0 => width = read_uint(p) as u32,
            0xBA => height = read_uint(p) as u32,
            0xB5 => sample_rate = read_float(p).round() as u32,
            0x9F => channels = read_uint(p) as u16,
            _ => {}
        }
        pos = pend;
    }

    if track_type == 1 {
        video_tracks.push(VideoTrackMeta {
            track_id,
            codec,
            width,
            height,
            fps: 30.0,
            effective_fps: Some(30.0),
            is_vfr: Some(false),
            has_b_frames: Some(false),
            total_frames: None,
            avg_gop_frames: None,
            rotation_degrees: Some(0),
            color_info: None,
            bitrate_bps: None,
            keyframe_count: 0,
        });
    } else if track_type == 2 {
        audio_tracks.push(AudioTrackMeta {
            track_id,
            codec,
            sample_rate,
            channels,
            bitrate_bps: None,
            language: None,
        });
    }
    Ok(())
}

fn parse_cue_time(data: &[u8]) -> Option<u64> {
    let mut pos = 0usize;
    while pos < data.len() {
        let (id, after_id) = read_vint_id(data, pos)?;
        let (Some(sz), pstart) = read_vint_size(data, after_id)? else {
            return None;
        };
        let sz_usize = usize::try_from(sz).ok()?;
        let pend = pstart.saturating_add(sz_usize).min(data.len());
        if id == 0xB3 {
            return Some(read_uint(&data[pstart..pend]));
        }
        pos = pend;
    }
    None
}

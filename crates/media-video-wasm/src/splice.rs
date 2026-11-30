use zealakit_media_common::error::MediaWasmError;
use serde::{Deserialize, Serialize};

use crate::isobmff::{build_mp4_from_tracks, parse_isobmff, to_probe_meta, ParsedTrack, SampleEntry};
use crate::subtitles::TimeSegment;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpliceVideoOpts {
    pub keep_segments: Option<Vec<TimeSegment>>,
    pub remove_segments: Option<Vec<TimeSegment>>,
    pub include_audio: Option<bool>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpliceVideoMeta {
    pub kept_segments: Vec<TimeSegment>,
    pub duration_ms: f64,
    pub byte_length: usize,
}

fn resolve_kept_segments(
    total_ms: f64,
    opts: &SpliceVideoOpts,
) -> Result<Vec<TimeSegment>, MediaWasmError> {
    if let Some(keep) = &opts.keep_segments {
        if keep.is_empty() {
            return Err(MediaWasmError::invalid_trim_range(0.0, 0.0));
        }
        let mut sorted = keep.clone();
        sorted.sort_by(|a, b| a.start_ms.total_cmp(&b.start_ms));
        for seg in &sorted {
            if !seg.start_ms.is_finite()
                || !seg.end_ms.is_finite()
                || seg.start_ms < 0.0
                || seg.end_ms <= seg.start_ms
            {
                return Err(MediaWasmError::invalid_trim_range(seg.start_ms, seg.end_ms));
            }
        }
        return Ok(sorted);
    }

    let mut removals = opts.remove_segments.clone().unwrap_or_default();
    removals.sort_by(|a, b| a.start_ms.total_cmp(&b.start_ms));
    let mut kept = Vec::new();
    let mut cursor = 0.0f64;
    for rem in &removals {
        if !rem.start_ms.is_finite()
            || !rem.end_ms.is_finite()
            || rem.end_ms <= rem.start_ms
        {
            return Err(MediaWasmError::invalid_trim_range(rem.start_ms, rem.end_ms));
        }
        let s = rem.start_ms.max(0.0).min(total_ms);
        let e = rem.end_ms.max(0.0).min(total_ms);
        if s > cursor {
            kept.push(TimeSegment {
                start_ms: cursor,
                end_ms: s,
            });
        }
        cursor = cursor.max(e);
    }
    if cursor < total_ms {
        kept.push(TimeSegment {
            start_ms: cursor,
            end_ms: total_ms,
        });
    }
    if kept.is_empty() {
        return Err(MediaWasmError::invalid_trim_range(0.0, total_ms));
    }
    Ok(kept)
}

pub fn splice_video_keyframe(
    data: &[u8],
    opts: &SpliceVideoOpts,
) -> Result<(Vec<u8>, SpliceVideoMeta), MediaWasmError> {
    let parsed = parse_isobmff(data, data.len() as u64)?;
    let probe = to_probe_meta(&parsed, data.len() as u64);
    let vid_trk = parsed
        .tracks
        .iter()
        .find(|t| &t.handler == b"vide")
        .ok_or_else(|| MediaWasmError::invalid_container("no video track"))?;

    let kept_req = resolve_kept_segments(probe.duration_ms.max(1.0), opts)?;
    let mut kept_vid_samples: Vec<SampleEntry> = Vec::new();
    let mut kept_actual_segs: Vec<TimeSegment> = Vec::new();
    let mut acc_ms = 0.0f64;

    for seg in &kept_req {
        let start_idx = vid_trk
            .samples
            .iter()
            .enumerate()
            .rev()
            .find(|(_, s)| s.is_sync && s.pts_ms <= seg.start_ms)
            .map(|(i, _)| i)
            .unwrap_or(0);
        let end_idx = vid_trk
            .samples
            .iter()
            .enumerate()
            .skip(start_idx + 1)
            .find(|(_, s)| s.is_sync && s.pts_ms >= seg.end_ms)
            .map(|(i, _)| i)
            .unwrap_or(vid_trk.samples.len());
        if end_idx <= start_idx {
            continue;
        }
        let s0 = vid_trk.samples[start_idx].pts_ms;
        let s1 = vid_trk.samples[end_idx - 1].pts_ms + vid_trk.samples[end_idx - 1].duration_ms;
        kept_actual_segs.push(TimeSegment {
            start_ms: s0,
            end_ms: s1,
        });
        for sample in &vid_trk.samples[start_idx..end_idx] {
            let mut shifted = sample.clone();
            shifted.pts_ms = acc_ms + (sample.pts_ms - s0);
            kept_vid_samples.push(shifted);
        }
        acc_ms += (s1 - s0).max(0.0);
    }

    if kept_vid_samples.is_empty() {
        return Err(MediaWasmError::invalid_trim_range(0.0, probe.duration_ms));
    }

    let mut out_tracks: Vec<(&ParsedTrack, Vec<SampleEntry>)> = Vec::new();
    out_tracks.push((vid_trk, kept_vid_samples));

    if opts.include_audio.unwrap_or(true) {
        if let Some(aud_trk) = parsed.tracks.iter().find(|t| &t.handler == b"soun") {
            let mut aud_samples = Vec::new();
            let mut a_acc = 0.0f64;
            for seg in &kept_actual_segs {
                for sample in &aud_trk.samples {
                    if sample.pts_ms >= seg.start_ms && sample.pts_ms <= seg.end_ms {
                        let mut shifted = sample.clone();
                        shifted.pts_ms = a_acc + (sample.pts_ms - seg.start_ms);
                        aud_samples.push(shifted);
                    }
                }
                a_acc += (seg.end_ms - seg.start_ms).max(0.0);
            }
            if !aud_samples.is_empty() {
                out_tracks.push((aud_trk, aud_samples));
            }
        }
    }

    let out_bytes = build_mp4_from_tracks(&parsed, &out_tracks, |s| {
        let start = s.offset as usize;
        let end = start.saturating_add(s.size as usize);
        data.get(start..end).map(|sl| sl.to_vec()).unwrap_or_default()
    })?;

    let meta = SpliceVideoMeta {
        kept_segments: kept_actual_segs,
        duration_ms: acc_ms,
        byte_length: out_bytes.len(),
    };
    Ok((out_bytes, meta))
}

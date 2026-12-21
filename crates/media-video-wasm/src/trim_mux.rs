use zealakit_media_common::error::MediaWasmError;
use serde::{Deserialize, Serialize};

use crate::isobmff::{
    build_mp4_from_tracks, make_box, parse_isobmff, to_probe_meta, ParsedIsoBmff, ParsedTrack,
    SampleEntry, VideoProbeMeta,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ByteRangeRequest {
    pub offset: u64,
    pub length: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum ScanBoxOutcome {
    NeedRange {
        next_range: ByteRangeRequest,
    },
    Ready {
        probe: VideoProbeMeta,
        mdat_slice: Option<ByteRangeRequest>,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoTrimOpts {
    pub start_ms: f64,
    pub end_ms: f64,
    pub include_audio: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuxChunkMeta {
    pub pts_ms: f64,
    pub duration_ms: f64,
    pub is_sync: bool,
    pub byte_offset: usize,
    pub byte_length: usize,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuxMp4Opts {
    pub width: u32,
    pub height: u32,
    pub timescale: Option<u32>,
    pub codec: Option<String>,
    pub decoder_config: Option<Vec<u8>>,
    pub chunks: Vec<MuxChunkMeta>,
}

pub fn scan_box_ranges(
    chunk: &[u8],
    total_file_len: u64,
    chunk_offset: u64,
) -> Result<ScanBoxOutcome, MediaWasmError> {
    if chunk.len() < 8 {
        return Err(MediaWasmError::empty_or_truncated(chunk.len()));
    }
    if chunk_offset == 0 {
        // Walk top-level box headers against total_file_len so an mdat larger than chunk triggers NeedRange
        let mut pos = 0usize;
        while pos + 8 <= chunk.len() {
            let sz32 = crate::isobmff::read_u32_be(chunk, pos)? as u64;
            let fourcc = [chunk[pos + 4], chunk[pos + 5], chunk[pos + 6], chunk[pos + 7]];
            let box_size = if sz32 == 1 && pos + 16 <= chunk.len() {
                crate::isobmff::read_u64_be(chunk, pos + 8)?
            } else if sz32 == 0 {
                total_file_len.saturating_sub(pos as u64)
            } else {
                sz32
            };
            let box_end = (pos as u64).saturating_add(box_size);
            if &fourcc == b"moov" && box_end <= chunk.len() as u64 {
                let parsed = parse_isobmff(chunk, total_file_len)?;
                let probe = to_probe_meta(&parsed, total_file_len);
                return Ok(ScanBoxOutcome::Ready {
                    probe,
                    mdat_slice: parsed.mdat_ranges.first().map(|&(s, e)| ByteRangeRequest {
                        offset: s,
                        length: (e - s).min(4_194_304) as usize,
                    }),
                });
            }
            if &fourcc == b"mdat" && box_end < total_file_len {
                let len = (total_file_len - box_end).min(4_194_304) as usize;
                return Ok(ScanBoxOutcome::NeedRange {
                    next_range: ByteRangeRequest {
                        offset: box_end,
                        length: len,
                    },
                });
            }
            if box_end > chunk.len() as u64 || box_size < 8 {
                break;
            }
            pos = box_end as usize;
        }
    }

    if let Some(moov_pos) = chunk.windows(4).position(|w| w == b"moov") {
        if moov_pos >= 4 {
            let box_start = moov_pos - 4;
            let parsed = crate::isobmff::parse_moov_only(&chunk[box_start..], "mp4")?;
            let probe = to_probe_meta(&parsed, total_file_len);
            return Ok(ScanBoxOutcome::Ready {
                probe,
                mdat_slice: None,
            });
        }
    }

    Err(MediaWasmError::invalid_container(
        "Could not locate moov atom in chunk.",
    ))
}

pub fn trim_mp4_buffer(data: &[u8], opts: &VideoTrimOpts) -> Result<Vec<u8>, MediaWasmError> {
    let parsed = parse_isobmff(data, data.len() as u64)?;
    let probe = to_probe_meta(&parsed, data.len() as u64);
    if !opts.start_ms.is_finite()
        || !opts.end_ms.is_finite()
        || opts.start_ms < 0.0
        || opts.end_ms <= opts.start_ms
        || opts.end_ms > probe.duration_ms + 1.0
    {
        return Err(MediaWasmError::invalid_trim_range(opts.start_ms, opts.end_ms));
    }

    let vid_trk = parsed
        .tracks
        .iter()
        .find(|t| &t.handler == b"vide")
        .ok_or_else(|| MediaWasmError::invalid_container("No video track found."))?;

    let start_idx = vid_trk
        .samples
        .iter()
        .enumerate()
        .rev()
        .find(|(_, s)| s.is_sync && s.pts_ms <= opts.start_ms)
        .map(|(i, _)| i)
        .unwrap_or(0);
    let actual_start_ms = vid_trk
        .samples
        .get(start_idx)
        .map(|s| s.pts_ms)
        .unwrap_or(0.0);

    let end_idx = vid_trk
        .samples
        .iter()
        .enumerate()
        .skip(start_idx + 1)
        .find(|(_, s)| s.is_sync && s.pts_ms >= opts.end_ms)
        .map(|(i, _)| i)
        .unwrap_or(vid_trk.samples.len());
    let actual_end_ms = vid_trk
        .samples
        .get(end_idx.saturating_sub(1))
        .map(|s| s.pts_ms + s.duration_ms)
        .unwrap_or(opts.end_ms);

    let mut out_tracks: Vec<(&ParsedTrack, Vec<SampleEntry>)> = Vec::new();
    out_tracks.push((vid_trk, vid_trk.samples[start_idx..end_idx].to_vec()));

    if opts.include_audio.unwrap_or(true) {
        if let Some(aud_trk) = parsed.tracks.iter().find(|t| &t.handler == b"soun") {
            let aud_samples: Vec<SampleEntry> = aud_trk
                .samples
                .iter()
                .filter(|s| s.pts_ms >= actual_start_ms && s.pts_ms <= actual_end_ms)
                .cloned()
                .collect();
            if !aud_samples.is_empty() {
                out_tracks.push((aud_trk, aud_samples));
            }
        }
    }

    build_mp4_from_tracks(&parsed, &out_tracks, |s| {
        let start = s.offset as usize;
        let end = start.saturating_add(s.size as usize);
        data.get(start..end).map(|sl| sl.to_vec()).unwrap_or_default()
    })
}

pub fn mux_mp4_from_chunks(chunks_buf: &[u8], opts: &MuxMp4Opts) -> Result<Vec<u8>, MediaWasmError> {
    let ts = opts.timescale.unwrap_or(90_000);
    let samples: Vec<SampleEntry> = opts
        .chunks
        .iter()
        .map(|c| SampleEntry {
            offset: c.byte_offset as u64,
            size: c.byte_length as u32,
            pts_ms: c.pts_ms,
            duration_ms: c.duration_ms.max(1.0),
            is_sync: c.is_sync,
        })
        .collect();
    let total_dur_ms: f64 = samples.iter().map(|s| s.duration_ms).sum();
    let mut stsd_entry = vec![0u8; 78];
    stsd_entry[6..8].copy_from_slice(&1u16.to_be_bytes());
    stsd_entry[24..26].copy_from_slice(&(opts.width as u16).to_be_bytes());
    stsd_entry[26..28].copy_from_slice(&(opts.height as u16).to_be_bytes());
    let fourcc = match opts.codec.as_deref() {
        Some("vp9") => *b"vp09",
        Some("av1") => *b"av01",
        Some("hevc") => *b"hvc1",
        _ => *b"avc1",
    };
    if let Some(cfg) = &opts.decoder_config {
        if !cfg.is_empty() {
            let cfg_fourcc = match opts.codec.as_deref() {
                Some("vp9") => *b"vpcC",
                Some("av1") => *b"av1C",
                Some("hevc") => *b"hvcC",
                _ => *b"avcC",
            };
            stsd_entry.extend_from_slice(&make_box(&cfg_fourcc, cfg));
        }
    }
    let entry_box = make_box(&fourcc, &stsd_entry);
    let mut stsd_body = vec![0u8; 8];
    stsd_body[4..8].copy_from_slice(&1u32.to_be_bytes());
    stsd_body.extend_from_slice(&entry_box);

    let trk = ParsedTrack {
        track_id: 1,
        handler: *b"vide",
        codec: String::from_utf8_lossy(&fourcc).into_owned(),
        timescale: ts,
        duration: ((total_dur_ms / 1000.0) * f64::from(ts)).round() as u64,
        width: opts.width,
        height: opts.height,
        sample_rate: 0,
        channels: 0,
        stsd_raw: make_box(b"stsd", &stsd_body),
        samples: samples.clone(),
    };
    let parsed = ParsedIsoBmff {
        container: "mp4",
        mvhd_timescale: ts,
        mvhd_duration: trk.duration,
        tracks: Vec::new(),
        moov_range: None,
        mdat_ranges: Vec::new(),
    };
    build_mp4_from_tracks(&parsed, &[(&trk, samples)], |s| {
        let start = s.offset as usize;
        let end = start.saturating_add(s.size as usize);
        chunks_buf
            .get(start..end)
            .map(|sl| sl.to_vec())
            .unwrap_or_default()
    })
}

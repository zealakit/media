use zealakit_media_common::error::MediaWasmError;
use serde::Serialize;

use crate::drm_guard::check_isobmff_drm;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoColorInfo {
    pub color_primaries: Option<String>,
    pub transfer_characteristics: Option<String>,
    pub matrix_coefficients: Option<String>,
    pub color_range: &'static str,
    pub is_hdr: bool,
    pub hdr_format: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleTrackMeta {
    pub track_id: u32,
    pub codec: String,
    pub language: Option<String>,
    pub title: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoChapterMeta {
    pub index: usize,
    pub start_ms: f64,
    pub end_ms: f64,
    pub title: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoTrackMeta {
    pub track_id: u32,
    pub codec: String,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub effective_fps: Option<f64>,
    pub is_vfr: Option<bool>,
    pub has_b_frames: Option<bool>,
    pub total_frames: Option<usize>,
    pub avg_gop_frames: Option<f64>,
    pub rotation_degrees: Option<u16>,
    pub color_info: Option<VideoColorInfo>,
    pub bitrate_bps: Option<u64>,
    pub keyframe_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioTrackMeta {
    pub track_id: u32,
    pub codec: String,
    pub sample_rate: u32,
    pub channels: u16,
    pub bitrate_bps: Option<u64>,
    pub language: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoProbeMeta {
    pub container: &'static str,
    pub duration_ms: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub bitrate_bps: Option<u64>,
    pub is_encrypted: bool,
    pub has_video: bool,
    pub has_audio: bool,
    pub video_tracks: Vec<VideoTrackMeta>,
    pub audio_tracks: Vec<AudioTrackMeta>,
    pub subtitle_tracks: Vec<SubtitleTrackMeta>,
    pub chapters: Vec<VideoChapterMeta>,
    pub keyframe_timestamps_ms: Vec<f64>,
    pub byte_length: u64,
}

#[derive(Debug, Clone)]
pub struct SampleEntry {
    pub offset: u64,
    pub size: u32,
    pub pts_ms: f64,
    pub duration_ms: f64,
    pub is_sync: bool,
}

#[derive(Debug, Clone)]
pub struct ParsedTrack {
    pub track_id: u32,
    pub handler: [u8; 4],
    pub codec: String,
    pub timescale: u32,
    pub duration: u64,
    pub width: u32,
    pub height: u32,
    pub sample_rate: u32,
    pub channels: u16,
    pub stsd_raw: Vec<u8>,
    pub samples: Vec<SampleEntry>,
}

#[derive(Debug, Clone)]
pub struct ParsedIsoBmff {
    pub container: &'static str,
    pub mvhd_timescale: u32,
    pub mvhd_duration: u64,
    pub tracks: Vec<ParsedTrack>,
    pub moov_range: Option<(usize, usize)>,
    pub mdat_ranges: Vec<(u64, u64)>,
}

pub fn read_u32_be(b: &[u8], off: usize) -> Result<u32, MediaWasmError> {
    let slice = b
        .get(off..off + 4)
        .ok_or_else(|| MediaWasmError::invalid_container("Unexpected EOF reading u32"))?;
    Ok(u32::from_be_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

pub fn read_u16_be(b: &[u8], off: usize) -> Result<u16, MediaWasmError> {
    let slice = b
        .get(off..off + 2)
        .ok_or_else(|| MediaWasmError::invalid_container("Unexpected EOF reading u16"))?;
    Ok(u16::from_be_bytes([slice[0], slice[1]]))
}

pub fn read_u64_be(b: &[u8], off: usize) -> Result<u64, MediaWasmError> {
    let slice = b
        .get(off..off + 8)
        .ok_or_else(|| MediaWasmError::invalid_container("Unexpected EOF reading u64"))?;
    Ok(u64::from_be_bytes([
        slice[0], slice[1], slice[2], slice[3], slice[4], slice[5], slice[6], slice[7],
    ]))
}

pub struct BoxHeader {
    pub fourcc: [u8; 4],
    pub header_len: usize,
    pub total_size: usize,
}

pub fn read_box_header(
    data: &[u8],
    offset: usize,
    parent_end: usize,
) -> Result<BoxHeader, MediaWasmError> {
    if offset + 8 > parent_end {
        return Err(MediaWasmError::invalid_container("Truncated box header."));
    }
    let size32 = read_u32_be(data, offset)? as u64;
    let fourcc = [
        data[offset + 4],
        data[offset + 5],
        data[offset + 6],
        data[offset + 7],
    ];
    let (header_len, total_u64) = if size32 == 1 {
        if offset + 16 > parent_end {
            return Err(MediaWasmError::invalid_container(
                "Truncated 64-bit box header.",
            ));
        }
        let sz64 = read_u64_be(data, offset + 8)?;
        if sz64 < 16 {
            return Err(MediaWasmError::invalid_container(
                "Invalid 64-bit box size < 16.",
            ));
        }
        (16usize, sz64)
    } else if size32 == 0 {
        (8usize, (parent_end - offset) as u64)
    } else {
        if size32 < 8 {
            return Err(MediaWasmError::invalid_container("Invalid box size < 8."));
        }
        (8usize, size32)
    };
    let total_usize = usize::try_from(total_u64)
        .map_err(|_| MediaWasmError::invalid_container("Box size overflow."))?;
    let end = offset
        .checked_add(total_usize)
        .ok_or_else(|| MediaWasmError::invalid_container("Box end arithmetic overflow."))?;
    if end > parent_end {
        return Err(MediaWasmError::invalid_container(
            "Box extends past parent/EOF.",
        ));
    }
    Ok(BoxHeader {
        fourcc,
        header_len,
        total_size: total_usize,
    })
}

pub fn parse_isobmff(data: &[u8], total_file_len: u64) -> Result<ParsedIsoBmff, MediaWasmError> {
    if data.len() < 8 {
        return Err(MediaWasmError::empty_or_truncated(data.len()));
    }
    let mut container = "mp4";
    let mut mvhd_timescale = 1000u32;
    let mut mvhd_duration = 0u64;
    let mut tracks: Vec<ParsedTrack> = Vec::new();
    let mut moov_range = None;
    let mut mdat_ranges = Vec::new();

    let mut pos = 0usize;
    while pos < data.len() {
        let hdr = read_box_header(data, pos, data.len())?;
        let payload = &data[pos + hdr.header_len..pos + hdr.total_size];
        match &hdr.fourcc {
            b"ftyp" => {
                if payload.len() >= 4 && &payload[0..4] == b"qt  " {
                    container = "mov";
                }
            }
            b"pssh" => {
                check_isobmff_drm(&hdr.fourcc)?;
            }
            b"moov" => {
                moov_range = Some((pos, pos + hdr.total_size));
                parse_moov(payload, &mut mvhd_timescale, &mut mvhd_duration, &mut tracks)?;
            }
            b"moof" => {
                parse_moof(payload, &mut tracks)?;
            }
            b"mdat" => {
                mdat_ranges.push((pos as u64, (pos + hdr.total_size) as u64));
            }
            _ => {}
        }
        pos += hdr.total_size;
    }

    if moov_range.is_none() && tracks.is_empty() && total_file_len <= data.len() as u64 {
        return Err(MediaWasmError::invalid_container("Missing moov box."));
    }

    Ok(ParsedIsoBmff {
        container,
        mvhd_timescale,
        mvhd_duration,
        tracks,
        moov_range,
        mdat_ranges,
    })
}

pub fn parse_moov_only(
    moov_bytes: &[u8],
    container: &'static str,
) -> Result<ParsedIsoBmff, MediaWasmError> {
    let hdr = read_box_header(moov_bytes, 0, moov_bytes.len())?;
    if &hdr.fourcc != b"moov" {
        return Err(MediaWasmError::invalid_container("Expected moov box."));
    }
    let mut mvhd_timescale = 1000u32;
    let mut mvhd_duration = 0u64;
    let mut tracks = Vec::new();
    parse_moov(
        &moov_bytes[hdr.header_len..hdr.total_size],
        &mut mvhd_timescale,
        &mut mvhd_duration,
        &mut tracks,
    )?;
    Ok(ParsedIsoBmff {
        container,
        mvhd_timescale,
        mvhd_duration,
        tracks,
        moov_range: Some((0, hdr.total_size)),
        mdat_ranges: Vec::new(),
    })
}

const MAX_TRACKS: usize = 64;

fn parse_moov(
    data: &[u8],
    mvhd_ts: &mut u32,
    mvhd_dur: &mut u64,
    tracks: &mut Vec<ParsedTrack>,
) -> Result<(), MediaWasmError> {
    let mut total_samples = 0usize;
    let mut pos = 0usize;
    while pos < data.len() {
        let hdr = read_box_header(data, pos, data.len())?;
        let payload = &data[pos + hdr.header_len..pos + hdr.total_size];
        match &hdr.fourcc {
            b"pssh" => check_isobmff_drm(&hdr.fourcc)?,
            b"mvhd" => {
                if payload.len() >= 20 {
                    let ver = payload[0];
                    if ver == 0 {
                        *mvhd_ts = read_u32_be(payload, 12)?.max(1);
                        *mvhd_dur = u64::from(read_u32_be(payload, 16)?);
                    } else if payload.len() >= 32 {
                        *mvhd_ts = read_u32_be(payload, 20)?.max(1);
                        *mvhd_dur = read_u64_be(payload, 24)?;
                    }
                }
            }
            b"trak" => {
                if tracks.len() >= MAX_TRACKS {
                    return Err(MediaWasmError::invalid_container(
                        "MP4 track count exceeds limit",
                    ));
                }
                if let Some(trk) = parse_trak(payload, &mut total_samples)? {
                    tracks.push(trk);
                }
            }
            _ => {}
        }
        pos += hdr.total_size;
    }
    Ok(())
}

fn parse_trak(
    data: &[u8],
    total_samples: &mut usize,
) -> Result<Option<ParsedTrack>, MediaWasmError> {
    let mut track_id = 1u32;
    let mut width = 0u32;
    let mut height = 0u32;
    let mut handler = [0u8; 4];
    let mut timescale = 1000u32;
    let mut duration = 0u64;
    let mut codec = String::new();
    let mut sample_rate = 48_000u32;
    let mut channels = 2u16;
    let mut stsd_raw = Vec::new();
    let mut stts: Vec<(u32, u32)> = Vec::new();
    let mut stss: Vec<u32> = Vec::new();
    let mut stsc: Vec<(u32, u32)> = Vec::new();
    let mut stsz: Vec<u32> = Vec::new();
    let mut chunk_offsets: Vec<u64> = Vec::new();

    let mut pos = 0usize;
    while pos < data.len() {
        let hdr = read_box_header(data, pos, data.len())?;
        let payload = &data[pos + hdr.header_len..pos + hdr.total_size];
        match &hdr.fourcc {
            b"tkhd" => {
                if payload.len() >= 84 {
                    let ver = payload[0];
                    if ver == 0 {
                        track_id = read_u32_be(payload, 12)?;
                        width = read_u32_be(payload, 76)? >> 16;
                        height = read_u32_be(payload, 80)? >> 16;
                    } else if payload.len() >= 96 {
                        track_id = read_u32_be(payload, 20)?;
                        width = read_u32_be(payload, 88)? >> 16;
                        height = read_u32_be(payload, 92)? >> 16;
                    }
                }
            }
            b"mdia" => {
                parse_mdia(
                    payload,
                    &mut handler,
                    &mut timescale,
                    &mut duration,
                    &mut codec,
                    &mut width,
                    &mut height,
                    &mut sample_rate,
                    &mut channels,
                    &mut stsd_raw,
                    &mut stts,
                    &mut stss,
                    &mut stsc,
                    &mut stsz,
                    &mut chunk_offsets,
                    total_samples,
                )?;
            }
            _ => {}
        }
        pos += hdr.total_size;
    }

    if handler == [0u8; 4] {
        return Ok(None);
    }

    let samples = assemble_samples(timescale, &stts, &stss, &stsc, &stsz, &chunk_offsets);
    Ok(Some(ParsedTrack {
        track_id,
        handler,
        codec,
        timescale,
        duration,
        width,
        height,
        sample_rate,
        channels,
        stsd_raw,
        samples,
    }))
}

#[allow(clippy::too_many_arguments)]
fn parse_mdia(
    data: &[u8],
    handler: &mut [u8; 4],
    timescale: &mut u32,
    duration: &mut u64,
    codec: &mut String,
    width: &mut u32,
    height: &mut u32,
    sample_rate: &mut u32,
    channels: &mut u16,
    stsd_raw: &mut Vec<u8>,
    stts: &mut Vec<(u32, u32)>,
    stss: &mut Vec<u32>,
    stsc: &mut Vec<(u32, u32)>,
    stsz: &mut Vec<u32>,
    chunk_offsets: &mut Vec<u64>,
    total_samples: &mut usize,
) -> Result<(), MediaWasmError> {
    let mut pos = 0usize;
    while pos < data.len() {
        let hdr = read_box_header(data, pos, data.len())?;
        let payload = &data[pos + hdr.header_len..pos + hdr.total_size];
        match &hdr.fourcc {
            b"mdhd" => {
                if payload.len() >= 20 {
                    let ver = payload[0];
                    if ver == 0 {
                        *timescale = read_u32_be(payload, 12)?.max(1);
                        *duration = u64::from(read_u32_be(payload, 16)?);
                    } else if payload.len() >= 32 {
                        *timescale = read_u32_be(payload, 20)?.max(1);
                        *duration = read_u64_be(payload, 24)?;
                    }
                }
            }
            b"hdlr" => {
                if payload.len() >= 12 {
                    *handler = [payload[8], payload[9], payload[10], payload[11]];
                }
            }
            b"minf" => {
                let mut mpos = 0usize;
                while mpos < payload.len() {
                    let mhdr = read_box_header(payload, mpos, payload.len())?;
                    if &mhdr.fourcc == b"stbl" {
                        let stbl = &payload[mpos + mhdr.header_len..mpos + mhdr.total_size];
                        parse_stbl(
                            stbl,
                            codec,
                            width,
                            height,
                            sample_rate,
                            channels,
                            stsd_raw,
                            stts,
                            stss,
                            stsc,
                            stsz,
                            chunk_offsets,
                            total_samples,
                        )?;
                    }
                    mpos += mhdr.total_size;
                }
            }
            _ => {}
        }
        pos += hdr.total_size;
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn parse_stbl(
    data: &[u8],
    codec: &mut String,
    width: &mut u32,
    height: &mut u32,
    sample_rate: &mut u32,
    channels: &mut u16,
    stsd_raw: &mut Vec<u8>,
    stts: &mut Vec<(u32, u32)>,
    stss: &mut Vec<u32>,
    stsc: &mut Vec<(u32, u32)>,
    stsz: &mut Vec<u32>,
    chunk_offsets: &mut Vec<u64>,
    total_samples: &mut usize,
) -> Result<(), MediaWasmError> {
    let mut pos = 0usize;
    while pos < data.len() {
        let hdr = read_box_header(data, pos, data.len())?;
        let payload = &data[pos + hdr.header_len..pos + hdr.total_size];
        match &hdr.fourcc {
            b"stsd" => {
                *stsd_raw = data[pos..pos + hdr.total_size].to_vec();
                if payload.len() >= 16 {
                    let entry_hdr = read_box_header(payload, 8, payload.len())?;
                    check_isobmff_drm(&entry_hdr.fourcc)?;
                    *codec = String::from_utf8_lossy(&entry_hdr.fourcc).into_owned();
                    let entry_payload =
                        &payload[8 + entry_hdr.header_len..8 + entry_hdr.total_size];
                    if entry_payload
                        .windows(4)
                        .any(|w| w == b"sinf" || w == b"schm")
                    {
                        return Err(MediaWasmError::encrypted_media());
                    }
                    if matches!(
                        &entry_hdr.fourcc,
                        b"avc1" | b"hvc1" | b"hev1" | b"vp09" | b"av01" | b"mp4v"
                    ) && entry_payload.len() >= 28
                    {
                        let w = u32::from(read_u16_be(entry_payload, 24)?);
                        let h = u32::from(read_u16_be(entry_payload, 26)?);
                        if *width == 0 && w > 0 {
                            *width = w;
                        }
                        if *height == 0 && h > 0 {
                            *height = h;
                        }
                    } else if matches!(&entry_hdr.fourcc, b"mp4a" | b"Opus" | b"alac" | b"lpcm")
                        && entry_payload.len() >= 28
                    {
                        *channels = read_u16_be(entry_payload, 16)?;
                        *sample_rate = read_u32_be(entry_payload, 24)? >> 16;
                    }
                }
            }
            b"stts" => {
                if payload.len() >= 8 {
                    let raw_count = read_u32_be(payload, 4)? as usize;
                    let max_entries = ((payload.len() - 8) / 8)
                        .min(zealakit_media_common::VIDEO_MAX_SAMPLES);
                    let count = raw_count.min(max_entries);
                    for i in 0..count {
                        let off = 8 + i * 8;
                        stts.push((
                            read_u32_be(payload, off)?,
                            read_u32_be(payload, off + 4)?,
                        ));
                    }
                }
            }
            b"stss" => {
                if payload.len() >= 8 {
                    let raw_count = read_u32_be(payload, 4)? as usize;
                    let max_entries = ((payload.len() - 8) / 4)
                        .min(zealakit_media_common::VIDEO_MAX_SAMPLES);
                    let count = raw_count.min(max_entries);
                    for i in 0..count {
                        let off = 8 + i * 4;
                        stss.push(read_u32_be(payload, off)?);
                    }
                }
            }
            b"stsc" => {
                if payload.len() >= 8 {
                    let raw_count = read_u32_be(payload, 4)? as usize;
                    let max_entries = ((payload.len() - 8) / 12)
                        .min(zealakit_media_common::VIDEO_MAX_SAMPLES);
                    let count = raw_count.min(max_entries);
                    for i in 0..count {
                        let off = 8 + i * 12;
                        stsc.push((
                            read_u32_be(payload, off)?,
                            read_u32_be(payload, off + 4)?,
                        ));
                    }
                }
            }
            b"stsz" => {
                if payload.len() >= 12 {
                    let uniform = read_u32_be(payload, 4)?;
                    let count = read_u32_be(payload, 8)? as usize;
                    let remaining = zealakit_media_common::VIDEO_MAX_SAMPLES
                        .saturating_sub(*total_samples);
                    if count > remaining {
                        return Err(MediaWasmError::invalid_container(
                            "stsz sample count exceeds cumulative limit",
                        ));
                    }
                    if uniform != 0 {
                        stsz.resize(count, uniform);
                        *total_samples = total_samples.saturating_add(count);
                    } else {
                        let bounded = count.min((payload.len() - 12) / 4);
                        for i in 0..bounded {
                            let off = 12 + i * 4;
                            stsz.push(read_u32_be(payload, off)?);
                        }
                        *total_samples = total_samples.saturating_add(bounded);
                    }
                }
            }
            b"stco" => {
                if payload.len() >= 8 {
                    let raw_count = read_u32_be(payload, 4)? as usize;
                    let max_entries = ((payload.len() - 8) / 4)
                        .min(zealakit_media_common::VIDEO_MAX_SAMPLES);
                    let count = raw_count.min(max_entries);
                    for i in 0..count {
                        let off = 8 + i * 4;
                        chunk_offsets.push(u64::from(read_u32_be(payload, off)?));
                    }
                }
            }
            b"co64" if payload.len() >= 8 => {
                let raw_count = read_u32_be(payload, 4)? as usize;
                let max_entries = ((payload.len() - 8) / 8)
                    .min(zealakit_media_common::VIDEO_MAX_SAMPLES);
                let count = raw_count.min(max_entries);
                for i in 0..count {
                    let off = 8 + i * 8;
                    chunk_offsets.push(read_u64_be(payload, off)?);
                }
            }
            _ => {}
        }
        pos += hdr.total_size;
    }
    Ok(())
}

fn parse_moof(data: &[u8], tracks: &mut [ParsedTrack]) -> Result<(), MediaWasmError> {
    let mut pos = 0usize;
    while pos < data.len() {
        let hdr = read_box_header(data, pos, data.len())?;
        let payload = &data[pos + hdr.header_len..pos + hdr.total_size];
        if &hdr.fourcc == b"traf" {
            let mut tpos = 0usize;
            let mut track_id = 1u32;
            let mut default_dur = 0u32;
            while tpos < payload.len() {
                let thdr = read_box_header(payload, tpos, payload.len())?;
                let tp = &payload[tpos + thdr.header_len..tpos + thdr.total_size];
                if &thdr.fourcc == b"tfhd" && tp.len() >= 8 {
                    track_id = read_u32_be(tp, 4)?;
                    let flags = read_u32_be(tp, 0)? & 0x00FF_FFFF;
                    let mut off = 8usize;
                    if (flags & 0x01) != 0 {
                        off += 8;
                    }
                    if (flags & 0x02) != 0 {
                        off += 4;
                    }
                    if (flags & 0x08) != 0 && off + 4 <= tp.len() {
                        default_dur = read_u32_be(tp, off)?;
                    }
                } else if &thdr.fourcc == b"trun" && tp.len() >= 8 {
                    let sample_count = read_u32_be(tp, 4)? as usize;
                    if sample_count > zealakit_media_common::VIDEO_MAX_SAMPLES {
                        return Err(MediaWasmError::invalid_container(
                            "trun sample count exceeds limit",
                        ));
                    }
                    if let Some(trk) = tracks.iter_mut().find(|t| t.track_id == track_id) {
                        if trk.samples.len().saturating_add(sample_count)
                            > zealakit_media_common::VIDEO_MAX_SAMPLES
                        {
                            return Err(MediaWasmError::invalid_container(
                                "cumulative moof sample count exceeds limit",
                            ));
                        }
                        let ts = f64::from(trk.timescale.max(1));
                        let mut cur_ms = trk
                            .samples
                            .last()
                            .map(|s| s.pts_ms + s.duration_ms)
                            .unwrap_or(0.0);
                        let dur_ms = (f64::from(default_dur.max(1000)) / ts) * 1000.0;
                        for i in 0..sample_count {
                            trk.samples.push(SampleEntry {
                                offset: 0,
                                size: 0,
                                pts_ms: cur_ms,
                                duration_ms: dur_ms,
                                is_sync: i == 0,
                            });
                            cur_ms += dur_ms;
                        }
                        trk.duration += u64::from(default_dur) * (sample_count as u64);
                    }
                }
                tpos += thdr.total_size;
            }
        }
        pos += hdr.total_size;
    }
    Ok(())
}

pub fn assemble_samples(
    timescale: u32,
    stts: &[(u32, u32)],
    stss: &[u32],
    stsc: &[(u32, u32)],
    stsz: &[u32],
    chunk_offsets: &[u64],
) -> Vec<SampleEntry> {
    let count = stsz.len();
    if count == 0 {
        return Vec::new();
    }
    let ts = f64::from(timescale.max(1));
    let mut durations = Vec::with_capacity(count);
    for &(sc, sd) in stts {
        for _ in 0..sc {
            if durations.len() >= count {
                break;
            }
            durations.push(sd);
        }
    }
    while durations.len() < count {
        durations.push(durations.last().copied().unwrap_or(1));
    }

    let mut offsets = vec![0u64; count];
    let mut sample_idx = 0usize;
    let mut stsc_idx = 0usize;
    for (chunk_idx, &chunk_off) in chunk_offsets.iter().enumerate() {
        let chunk_num = (chunk_idx + 1) as u32;
        while stsc_idx + 1 < stsc.len() && chunk_num >= stsc[stsc_idx + 1].0 {
            stsc_idx += 1;
        }
        let spc = if let Some(&(first, s)) = stsc.get(stsc_idx) {
            if chunk_num >= first {
                s as usize
            } else {
                1
            }
        } else {
            1
        };
        let mut cur_off = chunk_off;
        for _ in 0..spc {
            if sample_idx >= count {
                break;
            }
            offsets[sample_idx] = cur_off;
            cur_off += u64::from(stsz[sample_idx]);
            sample_idx += 1;
        }
    }

    let sync_set: std::collections::HashSet<u32> = stss.iter().copied().collect();
    let mut pts_ticks = 0u64;
    let mut out = Vec::with_capacity(count);
    for i in 0..count {
        let is_sync = sync_set.is_empty() || sync_set.contains(&((i + 1) as u32));
        let dur_ticks = durations[i];
        out.push(SampleEntry {
            offset: offsets[i],
            size: stsz[i],
            pts_ms: (pts_ticks as f64 / ts) * 1000.0,
            duration_ms: (f64::from(dur_ticks) / ts) * 1000.0,
            is_sync,
        });
        pts_ticks += u64::from(dur_ticks);
    }
    out
}

pub fn to_probe_meta(parsed: &ParsedIsoBmff, byte_length: u64) -> VideoProbeMeta {
    let mut video_tracks = Vec::new();
    let mut audio_tracks = Vec::new();
    let mut subtitle_tracks = Vec::new();
    let chapters = Vec::new();
    let mut keyframe_timestamps_ms = Vec::new();

    for trk in &parsed.tracks {
        if &trk.handler == b"vide" {
            let dur_s = if trk.timescale > 0 {
                trk.duration as f64 / f64::from(trk.timescale)
            } else {
                0.0
            };
            let fps = if dur_s > 0.0 && !trk.samples.is_empty() {
                trk.samples.len() as f64 / dur_s
            } else {
                30.0
            };
            let keyframes: Vec<f64> = trk
                .samples
                .iter()
                .filter(|s| s.is_sync)
                .map(|s| s.pts_ms)
                .collect();
            if keyframe_timestamps_ms.is_empty() {
                keyframe_timestamps_ms = keyframes.clone();
            }
            let mut min_dur = f64::INFINITY;
            let mut max_dur = 0.0f64;
            for s in &trk.samples {
                if s.duration_ms > 0.0 {
                    min_dur = min_dur.min(s.duration_ms);
                    max_dur = max_dur.max(s.duration_ms);
                }
            }
            let is_vfr = min_dur.is_finite() && min_dur > 0.0 && (max_dur / min_dur) > 1.05;
            let total_frames = trk.samples.len();
            let avg_gop_frames = if !keyframes.is_empty() {
                Some((total_frames as f64 / keyframes.len() as f64 * 100.0).round() / 100.0)
            } else {
                None
            };
            video_tracks.push(VideoTrackMeta {
                track_id: trk.track_id,
                codec: trk.codec.clone(),
                width: trk.width,
                height: trk.height,
                fps,
                effective_fps: Some((fps * 1000.0).round() / 1000.0),
                is_vfr: Some(is_vfr),
                has_b_frames: Some(false),
                total_frames: Some(total_frames),
                avg_gop_frames,
                rotation_degrees: Some(0),
                color_info: Some(VideoColorInfo {
                    color_primaries: Some("bt709".to_string()),
                    transfer_characteristics: Some("bt709".to_string()),
                    matrix_coefficients: Some("bt709".to_string()),
                    color_range: "limited",
                    is_hdr: false,
                    hdr_format: "sdr",
                }),
                bitrate_bps: None,
                keyframe_count: keyframes.len(),
            });
        } else if &trk.handler == b"soun" {
            audio_tracks.push(AudioTrackMeta {
                track_id: trk.track_id,
                codec: trk.codec.clone(),
                sample_rate: trk.sample_rate,
                channels: trk.channels,
                bitrate_bps: None,
                language: None,
            });
        } else if &trk.handler == b"text" || &trk.handler == b"sbtl" || &trk.handler == b"subt" {
            subtitle_tracks.push(SubtitleTrackMeta {
                track_id: trk.track_id,
                codec: trk.codec.clone(),
                language: None,
                title: None,
            });
        }
    }

    let mut duration_ms = if parsed.mvhd_timescale > 0 && parsed.mvhd_duration > 0 {
        (parsed.mvhd_duration as f64 / f64::from(parsed.mvhd_timescale)) * 1000.0
    } else {
        0.0
    };
    if duration_ms == 0.0 {
        for trk in &parsed.tracks {
            if let Some(last) = trk.samples.last() {
                duration_ms = duration_ms.max(last.pts_ms + last.duration_ms);
            } else if trk.timescale > 0 {
                duration_ms =
                    duration_ms.max((trk.duration as f64 / f64::from(trk.timescale)) * 1000.0);
            }
        }
    }

    let (width, height, fps) = video_tracks
        .first()
        .map(|v| (v.width, v.height, v.fps))
        .unwrap_or((0, 0, 0.0));

    VideoProbeMeta {
        container: parsed.container,
        duration_ms,
        width,
        height,
        fps,
        bitrate_bps: if duration_ms > 0.0 {
            Some(((byte_length as f64 * 8_000.0) / duration_ms) as u64)
        } else {
            None
        },
        is_encrypted: false,
        has_video: !video_tracks.is_empty(),
        has_audio: !audio_tracks.is_empty(),
        video_tracks,
        audio_tracks,
        subtitle_tracks,
        chapters,
        keyframe_timestamps_ms,
        byte_length,
    }
}

pub struct TrackMuxSpec<'a> {
    pub track: &'a ParsedTrack,
    pub samples: Vec<SampleEntry>,
    pub delay_ms: f64,
    pub language: Option<[u8; 3]>,
}

pub fn build_mp4_from_tracks<F>(
    parsed: &ParsedIsoBmff,
    tracks: &[(&ParsedTrack, Vec<SampleEntry>)],
    mut read_sample: F,
) -> Result<Vec<u8>, MediaWasmError>
where
    F: FnMut(&SampleEntry) -> Vec<u8>,
{
    let specs: Vec<TrackMuxSpec<'_>> = tracks
        .iter()
        .map(|(trk, samples)| TrackMuxSpec {
            track: trk,
            samples: samples.clone(),
            delay_ms: 0.0,
            language: None,
        })
        .collect();
    build_mp4_from_specs(parsed.mvhd_timescale, &specs, |_, s| read_sample(s))
}

pub fn build_mp4_from_specs<F>(
    mvhd_timescale: u32,
    specs: &[TrackMuxSpec<'_>],
    mut read_sample: F,
) -> Result<Vec<u8>, MediaWasmError>
where
    F: FnMut(usize, &SampleEntry) -> Vec<u8>,
{
    let mut mdat_payload = Vec::new();
    let mut track_sample_offsets: Vec<Vec<u32>> = Vec::with_capacity(specs.len());
    for (trk_idx, spec) in specs.iter().enumerate() {
        let mut offs = Vec::with_capacity(spec.samples.len());
        for s in &spec.samples {
            let off_u32 = u32::try_from(mdat_payload.len())
                .map_err(|_| MediaWasmError::invalid_container("MP4 mdat payload exceeds 4 GiB stco limit"))?;
            offs.push(off_u32);
            let bytes = read_sample(trk_idx, s);
            mdat_payload.extend_from_slice(&bytes);
        }
        track_sample_offsets.push(offs);
    }

    let ftyp = make_box(b"ftyp", b"isom\x00\x00\x02\x00isomiso2mp41");
    let moov_probe = build_moov_box(mvhd_timescale, specs, &track_sample_offsets, 0);
    let mdat_hdr_len = if (mdat_payload.len() as u64)
        .checked_add(8)
        .is_none_or(|n| n > u64::from(u32::MAX))
    {
        16usize
    } else {
        8usize
    };
    let mdat_data_start = u32::try_from(
        ftyp.len()
            .checked_add(moov_probe.len())
            .and_then(|n| n.checked_add(mdat_hdr_len))
            .ok_or_else(|| MediaWasmError::invalid_container("MP4 moov header size overflow"))?,
    )
    .map_err(|_| MediaWasmError::invalid_container("MP4 moov header exceeds 4 GiB limit"))?;
    for offs in &track_sample_offsets {
        for &rel in offs {
            if mdat_data_start.checked_add(rel).is_none() {
                return Err(MediaWasmError::invalid_container(
                    "MP4 chunk offset exceeds 4 GiB stco limit",
                ));
            }
        }
    }
    let moov = build_moov_box(mvhd_timescale, specs, &track_sample_offsets, mdat_data_start);
    let mdat = make_box(b"mdat", &mdat_payload);

    let mut out = Vec::with_capacity(ftyp.len() + moov.len() + mdat.len());
    out.extend_from_slice(&ftyp);
    out.extend_from_slice(&moov);
    out.extend_from_slice(&mdat);
    Ok(out)
}

fn pack_iso_lang(lang: [u8; 3]) -> u16 {
    let c0 = u16::from(lang[0].saturating_sub(0x60) & 0x1f);
    let c1 = u16::from(lang[1].saturating_sub(0x60) & 0x1f);
    let c2 = u16::from(lang[2].saturating_sub(0x60) & 0x1f);
    (c0 << 10) | (c1 << 5) | c2
}

fn build_moov_box(
    base_mvhd_timescale: u32,
    specs: &[TrackMuxSpec<'_>],
    rel_offsets: &[Vec<u32>],
    mdat_data_start: u32,
) -> Vec<u8> {
    let mut max_dur_ms = 0.0f64;
    for spec in specs {
        let dur: f64 = spec.samples.iter().map(|s| s.duration_ms).sum();
        max_dur_ms = max_dur_ms.max(dur + spec.delay_ms.max(0.0));
    }
    let mvhd_ts = base_mvhd_timescale.max(1000);
    let mvhd_dur = ((max_dur_ms / 1000.0) * f64::from(mvhd_ts)).round() as u32;

    let mut mvhd_body = vec![0u8; 96];
    mvhd_body[12..16].copy_from_slice(&mvhd_ts.to_be_bytes());
    mvhd_body[16..20].copy_from_slice(&mvhd_dur.to_be_bytes());
    mvhd_body[20..24].copy_from_slice(&0x0001_0000u32.to_be_bytes());
    mvhd_body[24..26].copy_from_slice(&0x0100u16.to_be_bytes());
    mvhd_body[36..40].copy_from_slice(&0x0001_0000u32.to_be_bytes());
    mvhd_body[52..56].copy_from_slice(&0x0001_0000u32.to_be_bytes());
    mvhd_body[68..72].copy_from_slice(&0x4000_0000u32.to_be_bytes());
    mvhd_body[92..96].copy_from_slice(&((specs.len() as u32) + 1).to_be_bytes());
    let mut moov_children = make_box(b"mvhd", &mvhd_body);

    for (idx, spec) in specs.iter().enumerate() {
        let trk = spec.track;
        let samples = &spec.samples;
        let track_id = (idx + 1) as u32;
        let trk_dur_ms: f64 = samples.iter().map(|s| s.duration_ms).sum();
        let delay_ms = spec.delay_ms.max(0.0);
        let tkhd_dur = (((trk_dur_ms + delay_ms) / 1000.0) * f64::from(mvhd_ts)).round() as u32;
        let mdhd_dur = ((trk_dur_ms / 1000.0) * f64::from(trk.timescale.max(1))).round() as u32;

        let mut tkhd_body = vec![0u8; 84];
        tkhd_body[3] = 0x03;
        tkhd_body[12..16].copy_from_slice(&track_id.to_be_bytes());
        tkhd_body[20..24].copy_from_slice(&tkhd_dur.to_be_bytes());
        if &trk.handler == b"soun" {
            tkhd_body[36..38].copy_from_slice(&0x0100u16.to_be_bytes());
        }
        tkhd_body[40..44].copy_from_slice(&0x0001_0000u32.to_be_bytes());
        tkhd_body[56..60].copy_from_slice(&0x0001_0000u32.to_be_bytes());
        tkhd_body[72..76].copy_from_slice(&0x4000_0000u32.to_be_bytes());
        tkhd_body[76..80].copy_from_slice(&(trk.width << 16).to_be_bytes());
        tkhd_body[80..84].copy_from_slice(&(trk.height << 16).to_be_bytes());
        let tkhd = make_box(b"tkhd", &tkhd_body);

        let mut mdhd_body = vec![0u8; 24];
        mdhd_body[12..16].copy_from_slice(&trk.timescale.max(1).to_be_bytes());
        mdhd_body[16..20].copy_from_slice(&mdhd_dur.to_be_bytes());
        if let Some(lang) = spec.language {
            mdhd_body[20..22].copy_from_slice(&pack_iso_lang(lang).to_be_bytes());
        } else {
            mdhd_body[20..22].copy_from_slice(&0x55c4u16.to_be_bytes());
        }
        let mdhd = make_box(b"mdhd", &mdhd_body);

        let mut hdlr_body = vec![0u8; 24];
        hdlr_body[8..12].copy_from_slice(&trk.handler);
        let hdlr = make_box(b"hdlr", &hdlr_body);

        let stbl = build_stbl(trk, samples, &rel_offsets[idx], mdat_data_start);
        let dinf = make_box(
            b"dinf",
            &make_box(
                b"dref",
                &[0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 12, b'u', b'r', b'l', b' ', 0, 0, 0, 1],
            ),
        );
        let mut minf_body = Vec::new();
        if &trk.handler == b"vide" {
            minf_body.extend_from_slice(&make_box(b"vmhd", &[0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]));
        } else if &trk.handler == b"soun" {
            minf_body.extend_from_slice(&make_box(b"smhd", &[0, 0, 0, 0, 0, 0, 0, 0]));
        }
        minf_body.extend_from_slice(&dinf);
        minf_body.extend_from_slice(&stbl);
        let minf = make_box(b"minf", &minf_body);

        let mut mdia_body = Vec::new();
        mdia_body.extend_from_slice(&mdhd);
        mdia_body.extend_from_slice(&hdlr);
        mdia_body.extend_from_slice(&minf);
        let mdia = make_box(b"mdia", &mdia_body);

        let mut trak_body = Vec::new();
        trak_body.extend_from_slice(&tkhd);
        if delay_ms > 0.0 {
            let delay_ticks = ((delay_ms / 1000.0) * f64::from(mvhd_ts)).round() as u32;
            let media_ticks = ((trk_dur_ms / 1000.0) * f64::from(mvhd_ts)).round() as u32;
            let mut elst_body = Vec::with_capacity(32);
            elst_body.extend_from_slice(&0u32.to_be_bytes()); // version + flags
            elst_body.extend_from_slice(&2u32.to_be_bytes()); // entry_count = 2
            // Entry 1: empty edit (media_time = -1)
            elst_body.extend_from_slice(&delay_ticks.max(1).to_be_bytes());
            elst_body.extend_from_slice(&(-1i32).to_be_bytes());
            elst_body.extend_from_slice(&0x0001_0000u32.to_be_bytes());
            // Entry 2: media edit (media_time = 0)
            elst_body.extend_from_slice(&media_ticks.max(1).to_be_bytes());
            elst_body.extend_from_slice(&0i32.to_be_bytes());
            elst_body.extend_from_slice(&0x0001_0000u32.to_be_bytes());
            trak_body.extend_from_slice(&make_box(b"edts", &make_box(b"elst", &elst_body)));
        }
        trak_body.extend_from_slice(&mdia);
        moov_children.extend_from_slice(&make_box(b"trak", &trak_body));
    }

    make_box(b"moov", &moov_children)
}

fn build_stbl(
    trk: &ParsedTrack,
    samples: &[SampleEntry],
    rel_offsets: &[u32],
    mdat_data_start: u32,
) -> Vec<u8> {
    let mut stbl_body = Vec::new();
    stbl_body.extend_from_slice(&trk.stsd_raw);

    let mut stts_body = vec![0u8; 8 + samples.len() * 8];
    stts_body[4..8].copy_from_slice(&(samples.len() as u32).to_be_bytes());
    for (i, s) in samples.iter().enumerate() {
        let ticks = ((s.duration_ms / 1000.0) * f64::from(trk.timescale.max(1))).round() as u32;
        let off = 8 + i * 8;
        stts_body[off..off + 4].copy_from_slice(&1u32.to_be_bytes());
        stts_body[off + 4..off + 8].copy_from_slice(&ticks.max(1).to_be_bytes());
    }
    stbl_body.extend_from_slice(&make_box(b"stts", &stts_body));

    let mut stsc_body = vec![0u8; 20];
    stsc_body[4..8].copy_from_slice(&1u32.to_be_bytes());
    stsc_body[8..12].copy_from_slice(&1u32.to_be_bytes());
    stsc_body[12..16].copy_from_slice(&1u32.to_be_bytes());
    stsc_body[16..20].copy_from_slice(&1u32.to_be_bytes());
    stbl_body.extend_from_slice(&make_box(b"stsc", &stsc_body));

    let mut stsz_body = vec![0u8; 12 + samples.len() * 4];
    stsz_body[8..12].copy_from_slice(&(samples.len() as u32).to_be_bytes());
    for (i, s) in samples.iter().enumerate() {
        let off = 12 + i * 4;
        stsz_body[off..off + 4].copy_from_slice(&s.size.to_be_bytes());
    }
    stbl_body.extend_from_slice(&make_box(b"stsz", &stsz_body));

    let mut stco_body = vec![0u8; 8 + rel_offsets.len() * 4];
    stco_body[4..8].copy_from_slice(&(rel_offsets.len() as u32).to_be_bytes());
    for (i, &rel) in rel_offsets.iter().enumerate() {
        let off = 8 + i * 4;
        stco_body[off..off + 4]
            .copy_from_slice(&mdat_data_start.saturating_add(rel).to_be_bytes());
    }
    stbl_body.extend_from_slice(&make_box(b"stco", &stco_body));

    if &trk.handler == b"vide" {
        let syncs: Vec<u32> = samples
            .iter()
            .enumerate()
            .filter(|(_, s)| s.is_sync)
            .map(|(i, _)| (i + 1) as u32)
            .collect();
        let mut stss_body = vec![0u8; 8 + syncs.len() * 4];
        stss_body[4..8].copy_from_slice(&(syncs.len() as u32).to_be_bytes());
        for (i, snum) in syncs.iter().enumerate() {
            let off = 8 + i * 4;
            stss_body[off..off + 4].copy_from_slice(&snum.to_be_bytes());
        }
        stbl_body.extend_from_slice(&make_box(b"stss", &stss_body));
    }

    make_box(b"stbl", &stbl_body)
}

pub fn make_box(fourcc: &[u8; 4], payload: &[u8]) -> Vec<u8> {
    let total_u64 = 8u64.saturating_add(payload.len() as u64);
    if total_u64 > u64::from(u32::MAX) {
        let large_total = 16u64.saturating_add(payload.len() as u64);
        let mut out = Vec::with_capacity(16 + payload.len());
        out.extend_from_slice(&1u32.to_be_bytes());
        out.extend_from_slice(fourcc);
        out.extend_from_slice(&large_total.to_be_bytes());
        out.extend_from_slice(payload);
        return out;
    }
    let len = total_u64 as u32;
    let mut out = Vec::with_capacity(len as usize);
    out.extend_from_slice(&len.to_be_bytes());
    out.extend_from_slice(fourcc);
    out.extend_from_slice(payload);
    out
}

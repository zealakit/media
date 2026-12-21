use zealakit_media_common::error::MediaWasmError;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioProbeMeta {
    pub format: &'static str,
    pub codec: &'static str,
    pub duration_ms: f64,
    pub sample_rate: u32,
    pub channels: u16,
    pub bit_depth: Option<u16>,
    pub bitrate_bps: Option<u64>,
    pub byte_length: usize,
}

pub fn probe_audio_bytes(data: &[u8]) -> Result<AudioProbeMeta, MediaWasmError> {
    if data.len() > zealakit_media_common::AUDIO_MAX_BYTES {
        return Err(MediaWasmError::input_too_large(
            data.len() as u64,
            zealakit_media_common::AUDIO_MAX_BYTES as u64,
        ));
    }
    match zealakit_media_common::sniff_format(data)? {
        zealakit_media_common::MediaContainer::Wav => probe_wav(data),
        zealakit_media_common::MediaContainer::Ogg => probe_ogg(data),
        zealakit_media_common::MediaContainer::Flac => probe_flac(data),
        zealakit_media_common::MediaContainer::WebM
        | zealakit_media_common::MediaContainer::Mkv => probe_webm(data),
        zealakit_media_common::MediaContainer::Mp3 => probe_mp3(data),
        zealakit_media_common::MediaContainer::Mp4
        | zealakit_media_common::MediaContainer::Mov => probe_isobmff(data),
        _ => Err(MediaWasmError::unsupported_format(
            "buffer is not a supported audio container",
        )),
    }
}

fn probe_flac(data: &[u8]) -> Result<AudioProbeMeta, MediaWasmError> {
    // 4-byte 'fLaC' + 4-byte metadata block header + 34-byte STREAMINFO = 42 bytes min
    if data.len() < 42 {
        return Err(MediaWasmError::empty_or_truncated(data.len()));
    }
    let si = &data[8..42];
    let sr = (u32::from(si[10]) << 12) | (u32::from(si[11]) << 4) | (u32::from(si[12]) >> 4);
    let channels = u16::from(((si[12] >> 1) & 0x07) + 1);
    let bit_depth = u16::from((((si[12] & 0x01) << 4) | (si[13] >> 4)) + 1);
    let total_samples = (u64::from(si[13] & 0x0F) << 32)
        | (u64::from(si[14]) << 24)
        | (u64::from(si[15]) << 16)
        | (u64::from(si[16]) << 8)
        | u64::from(si[17]);
    let duration_ms = if sr > 0 && total_samples > 0 {
        (total_samples as f64 / f64::from(sr)) * 1000.0
    } else {
        0.0
    };
    let bitrate_bps = if duration_ms > 0.0 {
        Some(((data.len() as f64 * 8_000.0) / duration_ms) as u64)
    } else {
        None
    };
    Ok(AudioProbeMeta {
        format: "flac",
        codec: "flac",
        duration_ms,
        sample_rate: sr.max(8000),
        channels,
        bit_depth: Some(bit_depth),
        bitrate_bps,
        byte_length: data.len(),
    })
}

fn probe_webm(data: &[u8]) -> Result<AudioProbeMeta, MediaWasmError> {
    let codec = if data.windows(6).any(|w| w == b"A_OPUS") {
        "opus"
    } else {
        "vorbis"
    };
    Ok(AudioProbeMeta {
        format: "webm",
        codec,
        duration_ms: 0.0,
        sample_rate: 48_000,
        channels: 2,
        bit_depth: None,
        bitrate_bps: None,
        byte_length: data.len(),
    })
}

fn read_u32_be(data: &[u8], off: usize) -> Option<u32> {
    data.get(off..off + 4)
        .map(|s| u32::from_be_bytes([s[0], s[1], s[2], s[3]]))
}

fn read_u16_be(data: &[u8], off: usize) -> Option<u16> {
    data.get(off..off + 2)
        .map(|s| u16::from_be_bytes([s[0], s[1]]))
}

fn read_u64_be(data: &[u8], off: usize) -> Option<u64> {
    data.get(off..off + 8).map(|s| {
        u64::from_be_bytes([s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]])
    })
}

fn next_box_bounds(data: &[u8], pos: usize) -> Option<(usize, usize)> {
    if pos + 8 > data.len() {
        return None;
    }
    let sz32 = read_u32_be(data, pos)?;
    let (hdr_len, total_len) = if sz32 == 0 {
        (8usize, data.len() - pos)
    } else if sz32 == 1 {
        let sz64 = read_u64_be(data, pos + 8)?;
        let sz = usize::try_from(sz64).ok()?;
        if sz < 16 {
            return None;
        }
        (16usize, sz)
    } else {
        let sz = sz32 as usize;
        if sz < 8 {
            return None;
        }
        (8usize, sz)
    };
    let end = pos.checked_add(total_len)?.min(data.len());
    if pos + hdr_len > end {
        return None;
    }
    Some((pos + hdr_len, end))
}

fn find_box<'a>(data: &'a [u8], fourcc: &[u8; 4]) -> Option<&'a [u8]> {
    let mut pos = 0usize;
    while pos + 8 <= data.len() {
        let kind = &data[pos + 4..pos + 8];
        let (payload_start, end) = next_box_bounds(data, pos)?;
        if kind == fourcc {
            return Some(&data[payload_start..end]);
        }
        if end <= pos {
            break;
        }
        pos = end;
    }
    None
}

fn find_box_in_traks<'a>(moov: &'a [u8], handler: &[u8; 4]) -> Option<&'a [u8]> {
    let mut pos = 0usize;
    while pos + 8 <= moov.len() {
        let (payload_start, end) = next_box_bounds(moov, pos)?;
        if &moov[pos + 4..pos + 8] == b"trak" {
            let trak = &moov[payload_start..end];
            if let Some(mdia) = find_box(trak, b"mdia") {
                if let Some(hdlr) = find_box(mdia, b"hdlr") {
                    if hdlr.len() >= 12 && &hdlr[8..12] == handler {
                        return Some(mdia);
                    }
                }
            }
        }
        if end <= pos {
            break;
        }
        pos = end;
    }
    None
}

fn probe_isobmff(data: &[u8]) -> Result<AudioProbeMeta, MediaWasmError> {
    let ftyp_end = (read_u32_be(data, 0).unwrap_or(12) as usize).min(data.len());
    let is_m4a = data.get(8..12) == Some(b"M4A ")
        || data
            .get(8..ftyp_end)
            .is_some_and(|s| s.windows(4).any(|w| w == b"M4A "));
    let moov = find_box(data, b"moov")
        .ok_or_else(|| MediaWasmError::invalid_audio("ISO-BMFF stream missing moov box."))?;

    let mut duration_ms = 0.0f64;
    if let Some(mvhd) = find_box(moov, b"mvhd") {
        let version = *mvhd.first().unwrap_or(&0);
        if version == 0 && mvhd.len() >= 20 {
            let ts = read_u32_be(mvhd, 12).unwrap_or(1000).max(1);
            let dur = read_u32_be(mvhd, 16).unwrap_or(0);
            duration_ms = (f64::from(dur) / f64::from(ts)) * 1000.0;
        }
    }

    let mdia = find_box_in_traks(moov, b"soun")
        .ok_or_else(|| MediaWasmError::invalid_audio("ISO-BMFF container has no audio track."))?;
    if duration_ms == 0.0 {
        if let Some(mdhd) = find_box(mdia, b"mdhd") {
            let version = *mdhd.first().unwrap_or(&0);
            if version == 0 && mdhd.len() >= 20 {
                let ts = read_u32_be(mdhd, 12).unwrap_or(48_000).max(1);
                let dur = read_u32_be(mdhd, 16).unwrap_or(0);
                duration_ms = (f64::from(dur) / f64::from(ts)) * 1000.0;
            }
        }
    }

    let mut sample_rate = 48_000u32;
    let mut channels = 2u16;
    if let Some(minf) = find_box(mdia, b"minf") {
        if let Some(stbl) = find_box(minf, b"stbl") {
            if let Some(stsd) = find_box(stbl, b"stsd") {
                if stsd.len() >= 44 {
                    let entry = &stsd[8..];
                    if entry.len() >= 36 {
                        channels = read_u16_be(entry, 24).unwrap_or(2).max(1);
                        let sr_fixed = read_u32_be(entry, 32).unwrap_or(48_000 << 16);
                        let sr = sr_fixed >> 16;
                        if (8_000..=192_000).contains(&sr) {
                            sample_rate = sr;
                        }
                    }
                }
            }
        }
    }

    let bitrate_bps = if duration_ms > 0.0 {
        Some(((data.len() as f64 * 8_000.0) / duration_ms).round() as u64)
    } else {
        None
    };

    Ok(AudioProbeMeta {
        format: if is_m4a { "m4a" } else { "mp4" },
        codec: "aac",
        duration_ms,
        sample_rate,
        channels,
        bit_depth: None,
        bitrate_bps,
        byte_length: data.len(),
    })
}

fn probe_wav(data: &[u8]) -> Result<AudioProbeMeta, MediaWasmError> {
    let mut pos = 12u64;
    let data_u64 = data.len() as u64;
    let mut sample_rate = 0u32;
    let mut channels = 0u16;
    let mut bit_depth = 16u16;
    let mut byte_rate = 0u32;
    let mut data_len = 0u32;

    while pos + 8 <= data_u64 {
        let p_usize = usize::try_from(pos)
            .map_err(|_| MediaWasmError::invalid_audio("WAV offset exceeds addressable range"))?;
        let id = &data[p_usize..p_usize + 4];
        let sz = u32::from_le_bytes([
            data[p_usize + 4],
            data[p_usize + 5],
            data[p_usize + 6],
            data[p_usize + 7],
        ]);
        let payload_start = pos
            .checked_add(8)
            .ok_or_else(|| MediaWasmError::invalid_audio("WAV chunk offset overflow"))?;
        let payload_end = payload_start
            .saturating_add(u64::from(sz))
            .min(data_u64);
        let ps = usize::try_from(payload_start)
            .map_err(|_| MediaWasmError::invalid_audio("WAV payload offset overflow"))?;
        let pe = usize::try_from(payload_end)
            .map_err(|_| MediaWasmError::invalid_audio("WAV payload end overflow"))?;
        let p = &data[ps..pe];
        if id == b"fmt " && p.len() >= 16 {
            channels = u16::from_le_bytes([p[2], p[3]]);
            sample_rate = u32::from_le_bytes([p[4], p[5], p[6], p[7]]);
            byte_rate = u32::from_le_bytes([p[8], p[9], p[10], p[11]]);
            bit_depth = u16::from_le_bytes([p[14], p[15]]);
        } else if id == b"data" {
            data_len = sz;
        }
        let padded = u64::from(sz).saturating_add(u64::from(sz & 1));
        pos = payload_start.saturating_add(padded);
    }

    if !(8_000..=192_000).contains(&sample_rate) {
        return Err(MediaWasmError::unsupported_sample_rate(sample_rate));
    }
    let bytes_per_sample = (u32::from(channels.max(1)) * u32::from(bit_depth.max(8))) / 8;
    let total_frames = if bytes_per_sample > 0 {
        f64::from(data_len) / f64::from(bytes_per_sample)
    } else {
        0.0
    };
    let duration_ms = (total_frames / f64::from(sample_rate)) * 1000.0;

    Ok(AudioProbeMeta {
        format: "wav",
        codec: "pcm",
        duration_ms,
        sample_rate,
        channels: channels.max(1),
        bit_depth: Some(bit_depth),
        bitrate_bps: Some(u64::from(byte_rate) * 8),
        byte_length: data.len(),
    })
}

fn probe_ogg(data: &[u8]) -> Result<AudioProbeMeta, MediaWasmError> {
    // Parse OggS pages for OpusHead or Vorbis identification header and last granule_position
    let mut sample_rate = 48_000u32;
    let mut channels = 1u16;
    let mut codec: &'static str = "vorbis";
    let mut max_granule = 0u64;
    let mut pos = 0usize;

    while pos + 27 <= data.len() {
        if &data[pos..pos + 4] != b"OggS" {
            break;
        }
        let granule = u64::from_le_bytes([
            data[pos + 6],
            data[pos + 7],
            data[pos + 8],
            data[pos + 9],
            data[pos + 10],
            data[pos + 11],
            data[pos + 12],
            data[pos + 13],
        ]);
        if granule != u64::MAX {
            max_granule = max_granule.max(granule);
        }
        let seg_count = usize::from(data[pos + 26]);
        let seg_table_end = pos + 27 + seg_count;
        if seg_table_end > data.len() {
            break;
        }
        let body_len: usize = data[pos + 27..seg_table_end]
            .iter()
            .map(|&s| usize::from(s))
            .sum();
        let body_start = seg_table_end;
        let body_end = body_start.saturating_add(body_len).min(data.len());
        let body = &data[body_start..body_end];
        if body.starts_with(b"OpusHead") && body.len() >= 16 {
            codec = "opus";
            channels = u16::from(body[9]).max(1);
            sample_rate = 48_000;
        } else if body.len() >= 16 && &body[1..7] == b"vorbis" && body[0] == 1 {
            codec = "vorbis";
            channels = u16::from(body[11]).max(1);
            sample_rate = u32::from_le_bytes([body[12], body[13], body[14], body[15]]);
        }
        pos = body_end;
    }

    if !(8_000..=192_000).contains(&sample_rate) {
        return Err(MediaWasmError::unsupported_sample_rate(sample_rate));
    }
    let duration_ms = (max_granule as f64 / f64::from(sample_rate)) * 1000.0;
    Ok(AudioProbeMeta {
        format: "ogg",
        codec,
        duration_ms,
        sample_rate,
        channels,
        bit_depth: None,
        bitrate_bps: if duration_ms > 0.0 {
            Some(((data.len() as f64 * 8_000.0) / duration_ms) as u64)
        } else {
            None
        },
        byte_length: data.len(),
    })
}

fn probe_mp3(data: &[u8]) -> Result<AudioProbeMeta, MediaWasmError> {
    let mut pos = 0usize;
    if data.len() >= 10 && &data[0..3] == b"ID3" {
        let sz = ((usize::from(data[6] & 0x7F)) << 21)
            | ((usize::from(data[7] & 0x7F)) << 14)
            | ((usize::from(data[8] & 0x7F)) << 7)
            | usize::from(data[9] & 0x7F);
        pos = (10 + sz).min(data.len());
    }

    const BITRATES_V1_L3: [u32; 16] = [
        0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
    ];
    const BITRATES_V2_L3: [u32; 16] = [
        0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0,
    ];
    const SR_V1: [u32; 4] = [44_100, 48_000, 32_000, 0];
    const SR_V2: [u32; 4] = [22_050, 24_000, 16_000, 0];
    const SR_V25: [u32; 4] = [11_025, 12_000, 8_000, 0];

    let mut total_duration_ms = 0.0f64;
    let mut first_sr = 0u32;
    let mut first_ch = 2u16;
    let mut total_bitrate = 0u64;
    let mut frames = 0u64;

    while pos + 4 <= data.len() {
        if data[pos] != 0xFF || (data[pos + 1] & 0xE0) != 0xE0 {
            pos += 1;
            continue;
        }
        let b1 = data[pos + 1];
        let b2 = data[pos + 2];
        let b3 = data[pos + 3];
        let version_id = (b1 >> 3) & 0x03;
        let layer = (b1 >> 1) & 0x03;
        let br_idx = usize::from((b2 >> 4) & 0x0F);
        let sr_idx = usize::from((b2 >> 2) & 0x03);
        let padding = usize::from((b2 >> 1) & 0x01);
        let ch_mode = (b3 >> 6) & 0x03;

        if version_id == 1 || layer == 0 || br_idx == 0 || br_idx == 15 || sr_idx == 3 {
            pos += 1;
            continue;
        }
        let sr = match version_id {
            3 => SR_V1[sr_idx],
            2 => SR_V2[sr_idx],
            0 => SR_V25[sr_idx],
            _ => 0,
        };
        if sr == 0 {
            pos += 1;
            continue;
        }
        let kbps = if version_id == 3 {
            BITRATES_V1_L3[br_idx]
        } else {
            BITRATES_V2_L3[br_idx]
        };
        let samples_per_frame = if version_id == 3 { 1152 } else { 576 };
        let frame_len = ((samples_per_frame / 8) * (kbps as usize * 1000) / sr as usize) + padding;
        if frame_len < 4 || pos + frame_len > data.len() {
            break;
        }

        if first_sr == 0 {
            first_sr = sr;
            first_ch = if ch_mode == 3 { 1 } else { 2 };
            // Check Xing / Info marker
            let xing_off = if version_id == 3 {
                if first_ch == 1 { 21 } else { 36 }
            } else if first_ch == 1 {
                13
            } else {
                21
            };
            if pos + xing_off + 12 <= data.len() {
                let marker = &data[pos + xing_off..pos + xing_off + 4];
                if marker == b"Xing" || marker == b"Info" {
                    let flags = u32::from_be_bytes([
                        data[pos + xing_off + 4],
                        data[pos + xing_off + 5],
                        data[pos + xing_off + 6],
                        data[pos + xing_off + 7],
                    ]);
                    if (flags & 0x01) != 0 {
                        let fc = u32::from_be_bytes([
                            data[pos + xing_off + 8],
                            data[pos + xing_off + 9],
                            data[pos + xing_off + 10],
                            data[pos + xing_off + 11],
                        ]);
                        total_duration_ms =
                            (f64::from(fc) * f64::from(samples_per_frame as u32) / f64::from(sr))
                                * 1000.0;
                        frames = u64::from(fc);
                        total_bitrate = u64::from(kbps) * 1000 * frames;
                        break;
                    }
                }
            }
        }

        total_duration_ms += (f64::from(samples_per_frame as u32) / f64::from(sr)) * 1000.0;
        total_bitrate += u64::from(kbps) * 1000;
        frames += 1;
        pos += frame_len;
    }

    if frames == 0 || first_sr == 0 {
        return Err(MediaWasmError::invalid_audio("No valid MPEG audio frames found."));
    }

    Ok(AudioProbeMeta {
        format: "mp3",
        codec: "mp3",
        duration_ms: total_duration_ms,
        sample_rate: first_sr,
        channels: first_ch,
        bit_depth: None,
        bitrate_bps: Some(total_bitrate / frames),
        byte_length: data.len(),
    })
}

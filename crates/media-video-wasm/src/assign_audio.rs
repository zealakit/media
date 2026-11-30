#![forbid(unsafe_code)]

use zealakit_media_common::error::MediaWasmError;
use serde::{Deserialize, Serialize};

use crate::isobmff::{
    build_mp4_from_specs, make_box, parse_isobmff, to_probe_meta, ParsedTrack, SampleEntry,
    TrackMuxSpec,
};

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AssignAudioOpts {
    pub mode: Option<String>,
    pub fit: Option<String>,
    pub audio_start_ms: Option<f64>,
    pub audio_offset_ms: Option<f64>,
    pub audio_track_index: Option<usize>,
    pub language: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AssignAudioMeta {
    pub container: &'static str,
    pub duration_ms: f64,
    pub video_duration_ms: f64,
    pub audio_duration_ms: f64,
    pub audio_codec: String,
    pub sample_rate: u32,
    pub channels: u16,
    pub audio_track_count: usize,
    pub byte_length: usize,
}

enum AudioSource {
    VideoBuffer,
    AudioBuffer,
}

const MAX_LOOP_SAMPLES: usize = 600_000;

const ADTS_SAMPLE_RATES: [u32; 13] = [
    96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8_000,
    7_350,
];

fn parse_lang_code(lang: Option<&str>) -> Option<[u8; 3]> {
    let raw = lang?.trim().to_ascii_lowercase();
    let bytes = raw.as_bytes();
    if bytes.len() == 3 && bytes.iter().all(|b| b.is_ascii_lowercase()) {
        Some([bytes[0], bytes[1], bytes[2]])
    } else {
        None
    }
}

fn build_mp4a_stsd(sample_rate: u32, channels: u16, obj_type: u8, asc: Option<&[u8]>) -> Vec<u8> {
    let mut esds_body = vec![0u8; 4]; // version + flags
    // ES_Descriptor (tag 0x03)
    let dec_spec_len = asc.map(|a| 2 + a.len()).unwrap_or(0);
    let dec_cfg_len = 13 + dec_spec_len;
    let es_len = 3 + 2 + dec_cfg_len + 3;
    esds_body.push(0x03);
    esds_body.push(es_len as u8);
    esds_body.extend_from_slice(&[0x00, 0x01, 0x00]); // ES_ID=1, flags=0
    // DecoderConfigDescriptor (tag 0x04)
    esds_body.push(0x04);
    esds_body.push(dec_cfg_len as u8);
    esds_body.push(obj_type);
    esds_body.push(0x15); // streamType = audio (5 << 2 | 1)
    esds_body.extend_from_slice(&[0x00, 0x18, 0x00]); // bufferSizeDB
    esds_body.extend_from_slice(&128_000u32.to_be_bytes()); // maxBitrate
    esds_body.extend_from_slice(&128_000u32.to_be_bytes()); // avgBitrate
    if let Some(a) = asc {
        esds_body.push(0x05);
        esds_body.push(a.len() as u8);
        esds_body.extend_from_slice(a);
    }
    // SLConfigDescriptor (tag 0x06)
    esds_body.extend_from_slice(&[0x06, 0x01, 0x02]);
    let esds = make_box(b"esds", &esds_body);

    let mut mp4a_body = vec![0u8; 28];
    mp4a_body[6..8].copy_from_slice(&1u16.to_be_bytes()); // data_ref_index
    mp4a_body[16..18].copy_from_slice(&channels.max(1).to_be_bytes());
    mp4a_body[18..20].copy_from_slice(&16u16.to_be_bytes()); // sampleSize
    mp4a_body[24..28].copy_from_slice(&(sample_rate << 16).to_be_bytes());
    mp4a_body.extend_from_slice(&esds);
    let mp4a = make_box(b"mp4a", &mp4a_body);

    let mut stsd_body = vec![0u8; 8];
    stsd_body[4..8].copy_from_slice(&1u32.to_be_bytes());
    stsd_body.extend_from_slice(&mp4a);
    make_box(b"stsd", &stsd_body)
}

fn try_parse_adts_aac(data: &[u8]) -> Option<ParsedTrack> {
    if data.len() < 7 || data[0] != 0xff || (data[1] & 0xf0) != 0xf0 {
        return None;
    }
    let mut pos = 0usize;
    let mut samples = Vec::new();
    let mut sample_rate = 48_000u32;
    let mut channels = 2u16;
    let mut asc = [0x11u8, 0x90];

    while pos + 7 <= data.len() {
        if data[pos] != 0xff || (data[pos + 1] & 0xf0) != 0xf0 {
            break;
        }
        let protection_absent = (data[pos + 1] & 0x01) != 0;
        let hdr_len = if protection_absent { 7 } else { 9 };
        let profile = ((data[pos + 2] >> 6) & 0x03) + 1;
        let sr_idx = ((data[pos + 2] >> 2) & 0x0f) as usize;
        let ch_cfg = (((data[pos + 2] & 0x01) << 2) | ((data[pos + 3] >> 6) & 0x03)) as u16;
        let frame_len = (((data[pos + 3] & 0x03) as usize) << 11)
            | ((data[pos + 4] as usize) << 3)
            | (((data[pos + 5] >> 5) & 0x07) as usize);

        if frame_len < hdr_len || pos + frame_len > data.len() || sr_idx >= ADTS_SAMPLE_RATES.len() {
            break;
        }
        if samples.is_empty() {
            sample_rate = ADTS_SAMPLE_RATES[sr_idx];
            channels = match ch_cfg {
                0 => 2,
                7 => 8,
                n => n,
            };
            let word = ((u16::from(profile) & 0x1f) << 11)
                | ((sr_idx as u16 & 0x0f) << 7)
                | ((ch_cfg & 0x0f) << 3);
            asc = word.to_be_bytes();
        }
        let dur_ms = (1024.0 / f64::from(sample_rate)) * 1000.0;
        let pts_ms = (samples.len() as f64) * dur_ms;
        samples.push(SampleEntry {
            offset: (pos + hdr_len) as u64,
            size: (frame_len - hdr_len) as u32,
            pts_ms,
            duration_ms: dur_ms,
            is_sync: true,
        });
        pos += frame_len;
    }

    if samples.is_empty() {
        return None;
    }
    let total_ticks = (samples.len() as u64) * 1024;
    Some(ParsedTrack {
        track_id: 1,
        handler: *b"soun",
        codec: "mp4a".to_string(),
        timescale: sample_rate,
        duration: total_ticks,
        width: 0,
        height: 0,
        sample_rate,
        channels,
        stsd_raw: build_mp4a_stsd(sample_rate, channels, 0x40, Some(&asc)),
        samples,
    })
}

fn try_parse_mp3(data: &[u8]) -> Option<ParsedTrack> {
    let mut pos = 0usize;
    if data.len() >= 10 && &data[0..3] == b"ID3" {
        let tag_size = ((usize::from(data[6] & 0x7f)) << 21)
            | ((usize::from(data[7] & 0x7f)) << 14)
            | ((usize::from(data[8] & 0x7f)) << 7)
            | usize::from(data[9] & 0x7f);
        pos = (10 + tag_size).min(data.len());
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

    let mut samples = Vec::new();
    let mut out_sr = 44_100u32;
    let mut out_ch = 2u16;
    let mut spf = 1152u64;

    while pos + 4 <= data.len() {
        if data[pos] != 0xff || (data[pos + 1] & 0xe0) != 0xe0 {
            if samples.is_empty() {
                pos += 1;
                continue;
            }
            break;
        }
        let ver = (data[pos + 1] >> 3) & 0x03;
        let layer = (data[pos + 1] >> 1) & 0x03;
        let br_idx = ((data[pos + 2] >> 4) & 0x0f) as usize;
        let sr_idx = ((data[pos + 2] >> 2) & 0x03) as usize;
        let pad = u32::from((data[pos + 2] >> 1) & 0x01);
        let ch_mode = (data[pos + 3] >> 6) & 0x03;

        if ver == 1 || layer != 1 || br_idx == 0 || br_idx == 15 || sr_idx == 3 {
            if samples.is_empty() {
                pos += 1;
                continue;
            }
            break;
        }
        let sr = match ver {
            3 => SR_V1[sr_idx],
            2 => SR_V2[sr_idx],
            0 => SR_V25[sr_idx],
            _ => 0,
        };
        let br = if ver == 3 {
            BITRATES_V1_L3[br_idx] * 1000
        } else {
            BITRATES_V2_L3[br_idx] * 1000
        };
        if sr == 0 || br == 0 {
            break;
        }
        let frame_spf = if ver == 3 { 1152u32 } else { 576u32 };
        let frame_len = (((frame_spf / 8) * br) / sr + pad) as usize;
        if frame_len < 4 || pos + frame_len > data.len() {
            break;
        }
        if samples.is_empty() {
            out_sr = sr;
            out_ch = if ch_mode == 3 { 1 } else { 2 };
            spf = u64::from(frame_spf);
        }
        let dur_ms = (f64::from(frame_spf) / f64::from(sr)) * 1000.0;
        let pts_ms = (samples.len() as f64) * dur_ms;
        samples.push(SampleEntry {
            offset: pos as u64,
            size: frame_len as u32,
            pts_ms,
            duration_ms: dur_ms,
            is_sync: true,
        });
        pos += frame_len;
    }

    if samples.is_empty() {
        return None;
    }
    let total_ticks = (samples.len() as u64) * spf;
    Some(ParsedTrack {
        track_id: 1,
        handler: *b"soun",
        codec: ".mp3".to_string(),
        timescale: out_sr,
        duration: total_ticks,
        width: 0,
        height: 0,
        sample_rate: out_sr,
        channels: out_ch,
        stsd_raw: build_mp4a_stsd(out_sr, out_ch, 0x6b, None),
        samples,
    })
}

fn parse_audio_source(data: &[u8], track_index: usize) -> Result<ParsedTrack, MediaWasmError> {
    if data.len() < 8 {
        return Err(MediaWasmError::empty_or_truncated(data.len()));
    }
    if (&data[0..4] == b"RIFF" && data.len() >= 12 && &data[8..12] == b"WAVE")
        || &data[0..4] == b"OggS"
    {
        return Err(MediaWasmError::new(
            "MD3003_CODEC_UNSUPPORTED",
            zealakit_media_common::error::MediaDomain::Video,
            true,
            "WAV/OGG audio requires WebCodecs AudioEncoder or VideoCodecAdapter conversion.",
            serde_json::json!({}),
        ));
    }
    if data.len() >= 8 && (&data[4..8] == b"ftyp" || &data[4..8] == b"moov" || &data[4..8] == b"mdat")
    {
        let parsed = parse_isobmff(data, data.len() as u64)?;
        let audio_tracks: Vec<&ParsedTrack> = parsed
            .tracks
            .iter()
            .filter(|t| &t.handler == b"soun")
            .collect();
        let trk = audio_tracks.get(track_index).copied().ok_or_else(|| {
            MediaWasmError::audio_assign_invalid(&format!(
                "Audio track index {track_index} not found in audio container."
            ))
        })?;
        if trk.samples.is_empty() {
            return Err(MediaWasmError::audio_assign_invalid(
                "Selected audio track contains zero samples.",
            ));
        }
        return Ok(trk.clone());
    }
    if let Some(trk) = try_parse_adts_aac(data) {
        return Ok(trk);
    }
    if let Some(trk) = try_parse_mp3(data) {
        return Ok(trk);
    }
    Err(MediaWasmError::unsupported_format(
        "Audio input must be MP4/M4A/MOV, ADTS AAC, MP3, or WAV/OGG (with WebCodecs).",
    ))
}

fn fit_audio_samples(
    raw: &[SampleEntry],
    audio_start_ms: f64,
    fit: &str,
    target_audio_window_ms: f64,
) -> Result<Vec<SampleEntry>, MediaWasmError> {
    let total_audio_ms: f64 = raw.iter().map(|s| s.duration_ms).sum();
    if audio_start_ms < 0.0 || audio_start_ms >= total_audio_ms {
        return Err(MediaWasmError::audio_assign_invalid(&format!(
            "audioStartMs ({audio_start_ms}) must be within [0, {total_audio_ms:.1})."
        )));
    }
    let sliced: Vec<SampleEntry> = raw
        .iter()
        .filter(|s| s.pts_ms + s.duration_ms > audio_start_ms)
        .cloned()
        .collect();
    if sliced.is_empty() {
        return Err(MediaWasmError::audio_assign_invalid(
            "No audio samples remain after audioStartMs.",
        ));
    }
    if sliced.iter().all(|s| s.duration_ms <= 0.0) {
        return Err(MediaWasmError::audio_assign_invalid(
            "Audio samples have zero duration.",
        ));
    }

    let mut out = Vec::new();
    match fit {
        "trim-audio" | "shortest" => {
            let mut acc = 0.0;
            for s in sliced {
                if acc + s.duration_ms > target_audio_window_ms + 0.5 && !out.is_empty() {
                    break;
                }
                let mut entry = s;
                entry.pts_ms = acc;
                acc += entry.duration_ms;
                out.push(entry);
            }
        }
        "loop-audio" => {
            let mut acc = 0.0;
            let mut cursor = 0usize;
            while acc < target_audio_window_ms && out.len() < MAX_LOOP_SAMPLES {
                let mut entry = sliced[cursor].clone();
                if acc + entry.duration_ms > target_audio_window_ms + 0.5 && !out.is_empty() {
                    break;
                }
                entry.pts_ms = acc;
                acc += entry.duration_ms;
                out.push(entry);
                cursor = (cursor + 1) % sliced.len();
            }
        }
        "keep-all" => {
            let mut acc = 0.0;
            for mut s in sliced {
                s.pts_ms = acc;
                acc += s.duration_ms;
                out.push(s);
            }
        }
        other => {
            return Err(MediaWasmError::audio_assign_invalid(&format!(
                "Unknown fit mode '{other}'."
            )));
        }
    }
    Ok(out)
}

pub fn assign_audio_to_video(
    video_data: &[u8],
    audio_data: &[u8],
    opts: &AssignAudioOpts,
) -> Result<(Vec<u8>, AssignAudioMeta), MediaWasmError> {
    if video_data.len() < 8 {
        return Err(MediaWasmError::empty_or_truncated(video_data.len()));
    }
    let parsed_vid = parse_isobmff(video_data, video_data.len() as u64)?;
    let vid_probe = to_probe_meta(&parsed_vid, video_data.len() as u64);

    let vid_trk = parsed_vid
        .tracks
        .iter()
        .find(|t| &t.handler == b"vide")
        .ok_or_else(|| MediaWasmError::invalid_container("No video track found in video input."))?;

    let mode = opts.mode.as_deref().unwrap_or("replace");
    if mode != "replace" && mode != "add" {
        return Err(MediaWasmError::audio_assign_invalid(&format!(
            "Invalid mode '{mode}'; expected 'replace' or 'add'."
        )));
    }
    let fit = opts.fit.as_deref().unwrap_or("trim-audio");
    let audio_start_ms = opts.audio_start_ms.unwrap_or(0.0);
    let audio_offset_ms = opts.audio_offset_ms.unwrap_or(0.0);
    if !audio_offset_ms.is_finite() || audio_offset_ms < 0.0 {
        return Err(MediaWasmError::audio_assign_invalid(
            "audioOffsetMs must be a finite non-negative number.",
        ));
    }
    if !audio_start_ms.is_finite() || audio_start_ms < 0.0 {
        return Err(MediaWasmError::audio_assign_invalid(
            "audioStartMs must be a finite non-negative number.",
        ));
    }

    let aud_trk = parse_audio_source(audio_data, opts.audio_track_index.unwrap_or(0))?;
    let samples_dur_ms: f64 = vid_trk.samples.iter().map(|s| s.duration_ms).sum();
    let video_dur_ms = if samples_dur_ms > 0.0 {
        samples_dur_ms
    } else {
        vid_probe.duration_ms
    };
    if fit != "keep-all" && audio_offset_ms >= video_dur_ms {
        return Err(MediaWasmError::audio_assign_invalid(&format!(
            "audioOffsetMs ({audio_offset_ms}) must be less than video duration ({video_dur_ms:.1} ms) unless fit is 'keep-all'."
        )));
    }
    let available_window = (video_dur_ms - audio_offset_ms).max(1.0);
    let fitted_aud_samples = fit_audio_samples(&aud_trk.samples, audio_start_ms, fit, available_window)?;
    let fitted_aud_dur_ms: f64 = fitted_aud_samples.iter().map(|s| s.duration_ms).sum();

    let mut vid_samples = vid_trk.samples.clone();
    if fit == "shortest" {
        let limit_ms = audio_offset_ms + fitted_aud_dur_ms;
        if limit_ms < video_dur_ms {
            let cut: Vec<SampleEntry> = vid_samples
                .iter()
                .filter(|s| s.pts_ms < limit_ms)
                .cloned()
                .collect();
            if !cut.is_empty() {
                vid_samples = cut;
            }
        }
    }
    let final_vid_dur_ms: f64 = vid_samples.iter().map(|s| s.duration_ms).sum();

    let mut specs: Vec<TrackMuxSpec<'_>> = Vec::new();
    let mut sources: Vec<AudioSource> = Vec::new();

    specs.push(TrackMuxSpec {
        track: vid_trk,
        samples: vid_samples,
        delay_ms: 0.0,
        language: None,
    });
    sources.push(AudioSource::VideoBuffer);

    let mut audio_track_count = 0usize;
    if mode == "add" {
        for existing in parsed_vid.tracks.iter().filter(|t| &t.handler == b"soun") {
            let existing_samples: Vec<SampleEntry> = if fit == "shortest" {
                existing
                    .samples
                    .iter()
                    .filter(|s| s.pts_ms < final_vid_dur_ms)
                    .cloned()
                    .collect()
            } else {
                existing.samples.clone()
            };
            if !existing_samples.is_empty() {
                specs.push(TrackMuxSpec {
                    track: existing,
                    samples: existing_samples,
                    delay_ms: 0.0,
                    language: None,
                });
                sources.push(AudioSource::VideoBuffer);
                audio_track_count += 1;
            }
        }
    }

    let lang = parse_lang_code(opts.language.as_deref());
    specs.push(TrackMuxSpec {
        track: &aud_trk,
        samples: fitted_aud_samples,
        delay_ms: audio_offset_ms,
        language: lang,
    });
    sources.push(AudioSource::AudioBuffer);
    audio_track_count += 1;

    let out_bytes = build_mp4_from_specs(parsed_vid.mvhd_timescale, &specs, |trk_idx, s| {
        let src = match sources[trk_idx] {
            AudioSource::VideoBuffer => video_data,
            AudioSource::AudioBuffer => audio_data,
        };
        let start = s.offset as usize;
        let end = start.saturating_add(s.size as usize);
        src.get(start..end).map(|sl| sl.to_vec()).unwrap_or_default()
    })?;

    let final_dur_ms = final_vid_dur_ms.max(audio_offset_ms + fitted_aud_dur_ms);
    let meta = AssignAudioMeta {
        container: "mp4",
        duration_ms: final_dur_ms,
        video_duration_ms: final_vid_dur_ms,
        audio_duration_ms: fitted_aud_dur_ms,
        audio_codec: aud_trk.codec.clone(),
        sample_rate: aud_trk.sample_rate,
        channels: aud_trk.channels,
        audio_track_count,
        byte_length: out_bytes.len(),
    };
    Ok((out_bytes, meta))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use crate::isobmff::build_mp4_from_tracks;

    fn make_synthetic_mp4(with_audio: bool, video_frames: usize, audio_frames: usize) -> Vec<u8> {
        let mut vid_stsd = vec![0u8; 86];
        vid_stsd[4..8].copy_from_slice(&1u32.to_be_bytes());
        vid_stsd[12..16].copy_from_slice(b"avc1");
        vid_stsd[36..38].copy_from_slice(&320u16.to_be_bytes());
        vid_stsd[38..40].copy_from_slice(&240u16.to_be_bytes());

        let v_samples: Vec<SampleEntry> = (0..video_frames)
            .map(|i| SampleEntry {
                offset: 0,
                size: 16,
                pts_ms: (i as f64) * 100.0,
                duration_ms: 100.0,
                is_sync: i % 5 == 0,
            })
            .collect();
        let v_trk = ParsedTrack {
            track_id: 1,
            handler: *b"vide",
            codec: "avc1".to_string(),
            timescale: 1000,
            duration: (video_frames as u64) * 100,
            width: 320,
            height: 240,
            sample_rate: 0,
            channels: 0,
            stsd_raw: make_box(b"stsd", &vid_stsd),
            samples: v_samples.clone(),
        };
        let a_samples: Vec<SampleEntry> = (0..audio_frames)
            .map(|i| SampleEntry {
                offset: 0,
                size: 8,
                pts_ms: (i as f64) * 50.0,
                duration_ms: 50.0,
                is_sync: true,
            })
            .collect();
        let a_trk = ParsedTrack {
            track_id: 1, // Deliberately 1 to test duplicate track_id dedup
            handler: *b"soun",
            codec: "mp4a".to_string(),
            timescale: 48_000,
            duration: (audio_frames as u64) * 2400,
            width: 0,
            height: 0,
            sample_rate: 48_000,
            channels: 2,
            stsd_raw: build_mp4a_stsd(48_000, 2, 0x40, Some(&[0x11, 0x90])),
            samples: a_samples.clone(),
        };
        let parsed = crate::isobmff::ParsedIsoBmff {
            container: "mp4",
            mvhd_timescale: 1000,
            mvhd_duration: (video_frames as u64) * 100,
            tracks: Vec::new(),
            moov_range: None,
            mdat_ranges: Vec::new(),
        };
        if with_audio {
            build_mp4_from_tracks(&parsed, &[(&v_trk, v_samples), (&a_trk, a_samples)], |s| {
                vec![0xAA; s.size as usize]
            })
            .unwrap()
        } else {
            build_mp4_from_tracks(&parsed, &[(&v_trk, v_samples)], |s| {
                vec![0xBB; s.size as usize]
            })
            .unwrap()
        }
    }

    fn make_synthetic_adts(frames: usize) -> Vec<u8> {
        let mut out = Vec::new();
        let frame_len = 15usize;
        for _ in 0..frames {
            // ADTS header: profile=AAC-LC(1), sr_idx=3(48k), ch=2
            let b0 = 0xffu8;
            let b1 = 0xf1u8;
            let b2 = (1u8 << 6) | (3u8 << 2);
            let b3 = (2u8 << 6) | (((frame_len >> 11) as u8) & 0x03);
            let b4 = ((frame_len >> 3) & 0xff) as u8;
            let b5 = (((frame_len & 0x07) as u8) << 5) | 0x1f;
            let b6 = 0xfcu8;
            out.extend_from_slice(&[b0, b1, b2, b3, b4, b5, b6]);
            out.extend_from_slice(&[0x42; 8]);
        }
        out
    }

    #[test]
    fn replaces_audio_and_deduplicates_track_ids() {
        let vid = make_synthetic_mp4(true, 10, 10);
        let aud = make_synthetic_mp4(true, 2, 20);
        let (muxed, meta) = assign_audio_to_video(
            &vid,
            &aud,
            &AssignAudioOpts {
                mode: Some("replace".to_string()),
                fit: Some("trim-audio".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(meta.audio_track_count, 1);
        assert!(
            meta.audio_duration_ms <= meta.video_duration_ms + 1.0,
            "trim-audio must not exceed video duration: aud={} vid={}",
            meta.audio_duration_ms,
            meta.video_duration_ms
        );
        let probed = crate::probe_video_buffer(&muxed).unwrap();
        assert_eq!(probed.video_tracks.len(), 1);
        assert_eq!(probed.audio_tracks.len(), 1);
        assert_eq!(probed.video_tracks[0].track_id, 1);
        assert_eq!(probed.audio_tracks[0].track_id, 2);
    }

    #[test]
    fn adds_secondary_audio_track_and_elst_offset() {
        let vid = make_synthetic_mp4(true, 10, 10);
        let adts = make_synthetic_adts(20);
        let (muxed, meta) = assign_audio_to_video(
            &vid,
            &adts,
            &AssignAudioOpts {
                mode: Some("add".to_string()),
                fit: Some("loop-audio".to_string()),
                audio_offset_ms: Some(250.0),
                language: Some("eng".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(meta.audio_track_count, 2);
        assert!(
            meta.duration_ms <= 1050.0,
            "loop-audio must match video duration (~1000ms), got {}",
            meta.duration_ms
        );
        assert!(muxed.windows(4).any(|w| w == b"elst"));
        let probed = crate::probe_video_buffer(&muxed).unwrap();
        assert_eq!(probed.audio_tracks.len(), 2);
        assert_eq!(probed.audio_tracks[0].track_id, 2);
        assert_eq!(probed.audio_tracks[1].track_id, 3);
    }

    #[test]
    fn rejects_invalid_start_or_wav_without_adapter() {
        let vid = make_synthetic_mp4(false, 5, 0);
        let adts = make_synthetic_adts(5);
        let err = assign_audio_to_video(
            &vid,
            &adts,
            &AssignAudioOpts {
                audio_start_ms: Some(99_999.0),
                ..Default::default()
            },
        )
        .unwrap_err();
        assert_eq!(err.code, "MD3009_AUDIO_ASSIGN_INVALID");

        let wav = b"RIFF\x24\x00\x00\x00WAVEfmt ";
        let err_wav = assign_audio_to_video(&vid, wav, &AssignAudioOpts::default()).unwrap_err();
        assert_eq!(err_wav.code, "MD3003_CODEC_UNSUPPORTED");

        let err_offset = assign_audio_to_video(
            &vid,
            &adts,
            &AssignAudioOpts {
                fit: Some("trim-audio".to_string()),
                audio_offset_ms: Some(99_999.0),
                ..Default::default()
            },
        )
        .unwrap_err();
        assert_eq!(err_offset.code, "MD3009_AUDIO_ASSIGN_INVALID");
    }
}

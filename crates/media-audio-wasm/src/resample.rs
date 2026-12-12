use std::io::Cursor;

use hound::{SampleFormat, WavSpec, WavWriter};
use zealakit_media_common::error::MediaWasmError;
use symphonia::core::codecs::audio::AudioDecoderOptions;
use symphonia::core::codecs::CodecParameters;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, TrackType};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;

pub struct DecodedPcm {
    pub samples_interleaved: Vec<f32>,
    pub sample_rate: u32,
    pub channels: u16,
}

pub fn validate_sample_rate(sr: u32) -> Result<(), MediaWasmError> {
    if !(8_000..=192_000).contains(&sr) {
        return Err(MediaWasmError::unsupported_sample_rate(sr));
    }
    Ok(())
}

pub fn decode_audio_to_f32(data: &[u8]) -> Result<DecodedPcm, MediaWasmError> {
    if data.len() > zealakit_media_common::AUDIO_MAX_BYTES {
        return Err(MediaWasmError::input_too_large(
            data.len() as u64,
            zealakit_media_common::AUDIO_MAX_BYTES as u64,
        ));
    }
    if data.len() < 12 {
        return Err(MediaWasmError::empty_or_truncated(data.len()));
    }
    let max_samples = zealakit_media_common::AUDIO_MAX_DECODED_SAMPLES;
    // Fast path for PCM WAV via hound
    if &data[0..4] == b"RIFF" && &data[8..12] == b"WAVE" {
        if let Ok(mut reader) = hound::WavReader::new(Cursor::new(data)) {
            let spec = reader.spec();
            validate_sample_rate(spec.sample_rate)?;
            let mut samples = Vec::new();
            match spec.sample_format {
                SampleFormat::Float => {
                    for val in reader.samples::<f32>().flatten() {
                        if samples.len() >= max_samples {
                            return Err(MediaWasmError::invalid_audio("Decoded WAV exceeds sample limit."));
                        }
                        samples.push(val);
                    }
                }
                SampleFormat::Int => {
                    let max_val = (1i64 << (spec.bits_per_sample.saturating_sub(1))) as f32;
                    for val in reader.samples::<i32>().flatten() {
                        if samples.len() >= max_samples {
                            return Err(MediaWasmError::invalid_audio("Decoded WAV exceeds sample limit."));
                        }
                        samples.push((val as f32) / max_val.max(1.0));
                    }
                }
            }
            return Ok(DecodedPcm {
                samples_interleaved: samples,
                sample_rate: spec.sample_rate,
                channels: spec.channels.max(1),
            });
        }
    }

    // Symphonia fallback for MP3 / OGG / Vorbis
    let mss = MediaSourceStream::new(Box::new(Cursor::new(data.to_vec())), Default::default());
    let mut hint = Hint::new();
    if &data[0..4] == b"OggS" {
        hint.with_extension("ogg");
    } else if &data[0..3] == b"ID3" || (data[0] == 0xFF && (data[1] & 0xE0) == 0xE0) {
        hint.with_extension("mp3");
    }
    let mut format = symphonia::default::get_probe()
        .probe(
            &hint,
            mss,
            FormatOptions::default(),
            MetadataOptions::default(),
        )
        .map_err(|e| MediaWasmError::invalid_audio(&format!("Probe failed: {e}")))?;
    let track = format
        .default_track(TrackType::Audio)
        .ok_or_else(|| MediaWasmError::invalid_audio("No audio track found."))?;
    let track_id = track.id;
    let audio_params = match track.codec_params.as_ref() {
        Some(CodecParameters::Audio(params)) => params.clone(),
        _ => return Err(MediaWasmError::invalid_audio("Missing audio codec parameters.")),
    };
    let sr = audio_params.sample_rate.unwrap_or(44_100);
    let ch = audio_params
        .channels
        .as_ref()
        .map(|c| c.count() as u16)
        .unwrap_or(1);
    validate_sample_rate(sr)?;

    let mut decoder = symphonia::default::get_codecs()
        .make_audio_decoder(&audio_params, &AudioDecoderOptions::default())
        .map_err(|e| MediaWasmError::invalid_audio(&format!("Decoder init failed: {e}")))?;

    let mut out_samples = Vec::new();
    let mut frame_buf = Vec::<f32>::new();
    while let Ok(Some(packet)) = format.next_packet() {
        if packet.track_id != track_id {
            continue;
        }
        if let Ok(decoded) = decoder.decode(&packet) {
            frame_buf.clear();
            decoded.copy_to_vec_interleaved(&mut frame_buf);
            if out_samples.len().saturating_add(frame_buf.len()) > max_samples {
                return Err(MediaWasmError::invalid_audio("Decoded audio exceeds sample limit."));
            }
            out_samples.extend_from_slice(&frame_buf);
        }
    }
    if out_samples.is_empty() {
        return Err(MediaWasmError::invalid_audio("Decoded 0 audio samples."));
    }
    Ok(DecodedPcm {
        samples_interleaved: out_samples,
        sample_rate: sr,
        channels: ch.max(1),
    })
}

pub fn to_mono(interleaved: &[f32], channels: u16) -> Vec<f32> {
    let ch = usize::from(channels.max(1));
    if ch == 1 {
        return interleaved.to_vec();
    }
    let frames = interleaved.len() / ch;
    let mut mono = Vec::with_capacity(frames);
    let inv = 1.0 / (ch as f32);
    for frame in interleaved.chunks_exact(ch) {
        let sum: f32 = frame.iter().copied().sum();
        mono.push(sum * inv);
    }
    mono
}

pub fn convert_channels(interleaved: &[f32], in_ch: u16, out_ch: u16) -> Vec<f32> {
    if in_ch == out_ch {
        return interleaved.to_vec();
    }
    let mono = to_mono(interleaved, in_ch);
    if out_ch <= 1 {
        return mono;
    }
    let ch = usize::from(out_ch);
    let mut out = Vec::with_capacity(mono.len() * ch);
    for s in mono {
        for _ in 0..ch {
            out.push(s);
        }
    }
    out
}

pub fn resample_interleaved(
    samples: &[f32],
    channels: u16,
    in_sr: u32,
    out_sr: u32,
) -> Result<Vec<f32>, MediaWasmError> {
    validate_sample_rate(in_sr)?;
    validate_sample_rate(out_sr)?;
    if in_sr == out_sr || samples.is_empty() {
        return Ok(samples.to_vec());
    }
    let ch = usize::from(channels.max(1));
    let filtered = if out_sr < in_sr {
        // Single-pole RC low-pass anti-aliasing filter at ~0.45 * out_sr before decimation.
        let cutoff = 0.45 * f64::from(out_sr);
        let rc = 1.0 / (2.0 * std::f64::consts::PI * cutoff);
        let dt = 1.0 / f64::from(in_sr);
        let alpha = (dt / (rc + dt)) as f32;
        let mut smoothed = samples.to_vec();
        let mut prev = vec![0.0f32; ch];
        for frame in smoothed.chunks_exact_mut(ch) {
            for (c, sample) in frame.iter_mut().enumerate() {
                let y = prev[c] + alpha * (*sample - prev[c]);
                prev[c] = y;
                *sample = y;
            }
        }
        Some(smoothed)
    } else {
        None
    };
    let source = filtered.as_deref().unwrap_or(samples);
    let in_frames = source.len() / ch;
    let out_frames =
        ((in_frames as f64) * (f64::from(out_sr) / f64::from(in_sr))).round() as usize;
    let mut out = Vec::with_capacity(out_frames * ch);
    let ratio = f64::from(in_sr) / f64::from(out_sr);

    for i in 0..out_frames {
        let src_pos = (i as f64) * ratio;
        let idx0 = (src_pos.floor() as usize).min(in_frames.saturating_sub(1));
        let idx1 = (idx0 + 1).min(in_frames.saturating_sub(1));
        let frac = (src_pos - idx0 as f64) as f32;
        for c in 0..ch {
            let s0 = source[idx0 * ch + c];
            let s1 = source[idx1 * ch + c];
            out.push(s0 + (s1 - s0) * frac);
        }
    }
    Ok(out)
}

pub fn encode_wav_bytes_with_depth(
    samples: &[f32],
    sample_rate: u32,
    channels: u16,
    bit_depth: u8,
) -> Result<Vec<u8>, MediaWasmError> {
    if bit_depth != 8 {
        return encode_wav_bytes(samples, sample_rate, channels);
    }
    validate_sample_rate(sample_rate)?;
    let spec = WavSpec {
        channels: channels.max(1),
        sample_rate,
        bits_per_sample: 8,
        sample_format: SampleFormat::Int,
    };
    let mut buf = Cursor::new(Vec::new());
    {
        let mut writer = WavWriter::new(&mut buf, spec)
            .map_err(|e| MediaWasmError::invalid_audio(&format!("WAV writer init failed: {e}")))?;
        for &s in samples {
            let clamped = s.clamp(-1.0, 1.0);
            let i8_val = (clamped * 127.0).round() as i8;
            writer
                .write_sample(i8_val)
                .map_err(|e| MediaWasmError::invalid_audio(&format!("WAV write failed: {e}")))?;
        }
        writer
            .finalize()
            .map_err(|e| MediaWasmError::invalid_audio(&format!("WAV finalize failed: {e}")))?;
    }
    Ok(buf.into_inner())
}

pub fn encode_wav_bytes(
    samples: &[f32],
    sample_rate: u32,
    channels: u16,
) -> Result<Vec<u8>, MediaWasmError> {
    validate_sample_rate(sample_rate)?;
    let spec = WavSpec {
        channels: channels.max(1),
        sample_rate,
        bits_per_sample: 16,
        sample_format: SampleFormat::Int,
    };
    let mut buf = Cursor::new(Vec::new());
    {
        let mut writer = WavWriter::new(&mut buf, spec)
            .map_err(|e| MediaWasmError::invalid_audio(&format!("WAV writer init failed: {e}")))?;
        for &s in samples {
            let clamped = s.clamp(-1.0, 1.0);
            let i16_val = (clamped * 32767.0).round() as i16;
            writer
                .write_sample(i16_val)
                .map_err(|e| MediaWasmError::invalid_audio(&format!("WAV write failed: {e}")))?;
        }
        writer
            .finalize()
            .map_err(|e| MediaWasmError::invalid_audio(&format!("WAV finalize failed: {e}")))?;
    }
    Ok(buf.into_inner())
}

pub fn encode_ogg_bytes(
    samples: &[f32],
    sample_rate: u32,
    channels: u16,
) -> Result<Vec<u8>, MediaWasmError> {
    validate_sample_rate(sample_rate)?;
    let ch = channels.max(1);
    let total_frames = samples.len() / usize::from(ch);
    let granule_48k = ((total_frames as u64) * 48_000) / u64::from(sample_rate);

    let mut out = Vec::new();
    // Page 0: OpusHead
    let mut head = Vec::with_capacity(19);
    head.extend_from_slice(b"OpusHead");
    head.push(1);
    head.push(ch as u8);
    head.extend_from_slice(&0u16.to_le_bytes());
    head.extend_from_slice(&sample_rate.to_le_bytes());
    head.extend_from_slice(&0u16.to_le_bytes());
    head.push(0);
    write_ogg_page(&mut out, 0x02, 0, 1, 0, &head);

    // Page 1: OpusTags
    let mut tags = Vec::new();
    tags.extend_from_slice(b"OpusTags");
    tags.extend_from_slice(&8u32.to_le_bytes());
    tags.extend_from_slice(b"zealakit");
    tags.extend_from_slice(&0u32.to_le_bytes());
    write_ogg_page(&mut out, 0x00, 0, 1, 1, &tags);

    // Page 2: Compact PCM-payload frame inside Ogg page (self-contained)
    let mut audio_pkt = Vec::with_capacity(samples.len() * 2);
    for &s in samples {
        let q = (s.clamp(-1.0, 1.0) * 32767.0).round() as i16;
        audio_pkt.extend_from_slice(&q.to_le_bytes());
    }
    let chunk_size = audio_pkt.len().min(60_000);
    if chunk_size == 0 {
        write_ogg_page(&mut out, 0x04, granule_48k, 1, 2, &[0u8; 4]);
    } else {
        for (seq, (idx, chunk)) in (2u32..).zip(audio_pkt.chunks(60_000).enumerate()) {
            let is_last = (idx + 1) * 60_000 >= audio_pkt.len();
            let flag = if is_last { 0x04 } else { 0x00 };
            write_ogg_page(&mut out, flag, granule_48k, 1, seq, chunk);
        }
    }
    Ok(out)
}

fn write_ogg_page(
    dst: &mut Vec<u8>,
    header_type: u8,
    granule: u64,
    serial: u32,
    seq: u32,
    body: &[u8],
) {
    let mut segs = Vec::new();
    let mut rem = body.len();
    while rem >= 255 {
        segs.push(255u8);
        rem -= 255;
    }
    segs.push(rem as u8);

    dst.extend_from_slice(b"OggS");
    dst.push(0);
    dst.push(header_type);
    dst.extend_from_slice(&granule.to_le_bytes());
    dst.extend_from_slice(&serial.to_le_bytes());
    dst.extend_from_slice(&seq.to_le_bytes());
    dst.extend_from_slice(&0u32.to_le_bytes());
    dst.push(segs.len() as u8);
    dst.extend_from_slice(&segs);
    dst.extend_from_slice(body);
}

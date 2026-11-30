use zealakit_media_audio::peaks::compute_waveform_peaks;
use zealakit_media_audio::probe::probe_audio_bytes;
use zealakit_media_audio::resample::{encode_wav_bytes, to_mono, DecodedPcm};
use zealakit_media_audio::silence::{detect_silence, trim_silence_pcm, SilenceDetectOpts, TrimSilenceOpts};
use zealakit_media_audio::stt_split::{split_for_stt, SplitForSttOpts};
use zealakit_media_audio::{convert_audio_bytes, ConvertAudioOpts};

fn make_sine_with_silence(sr: u32) -> Vec<f32> {
    // 1.0s tone + 1.2s silence + 1.0s tone = 3.2s
    let mut out = Vec::with_capacity((sr as usize) * 32 / 10);
    for i in 0..sr {
        let t = (i as f32) / (sr as f32);
        out.push((2.0 * core::f32::consts::PI * 440.0 * t).sin() * 0.5);
    }
    out.resize(out.len() + (sr as usize) * 12 / 10, 0.0);
    for i in 0..sr {
        let t = (i as f32) / (sr as f32);
        out.push((2.0 * core::f32::consts::PI * 440.0 * t).sin() * 0.5);
    }
    out
}

#[test]
fn scans_vbr_mp3_frames_without_xing_header() {
    // MPEG-1 Layer III, 128 kbps (br_idx=9), 44100 Hz (sr_idx=0), padding=0 => 417 bytes/frame
    // Frame 2: 192 kbps (br_idx=11), 44100 Hz, padding=0 => 626 bytes/frame
    let mut mp3 = Vec::new();
    let f1 = [0xFFu8, 0xFB, 0x90, 0x00];
    mp3.extend_from_slice(&f1);
    mp3.resize(417, 0);
    let f2 = [0xFFu8, 0xFB, 0xB0, 0x00];
    mp3.extend_from_slice(&f2);
    mp3.resize(417 + 626, 0);

    let meta = probe_audio_bytes(&mp3).expect("probe vbr mp3");
    assert_eq!(meta.format, "mp3");
    assert_eq!(meta.sample_rate, 44_100);
    let expected_ms = (2.0 * 1152.0 / 44_100.0) * 1000.0;
    assert!((meta.duration_ms - expected_ms).abs() < 0.1);
}

#[test]
fn rejects_out_of_range_sample_rate() {
    let wav = encode_wav_bytes(&[0.0; 1600], 16_000, 1).expect("wav");
    let err_low = convert_audio_bytes(
        &wav,
        &ConvertAudioOpts {
            format: "wav".to_string(),
            sample_rate: Some(4_000),
            ..Default::default()
        },
    )
    .unwrap_err();
    assert_eq!(err_low.code, "MD4002_UNSUPPORTED_SAMPLE_RATE");

    let err_high = convert_audio_bytes(
        &wav,
        &ConvertAudioOpts {
            format: "wav".to_string(),
            sample_rate: Some(384_000),
            ..Default::default()
        },
    )
    .unwrap_err();
    assert_eq!(err_high.code, "MD4002_UNSUPPORTED_SAMPLE_RATE");
}

#[test]
fn rejects_mp3_encode_without_adapter() {
    let wav = encode_wav_bytes(&[0.0; 1600], 16_000, 1).expect("wav");
    let err = convert_audio_bytes(
        &wav,
        &ConvertAudioOpts {
            format: "mp3".to_string(),
            ..Default::default()
        },
    )
    .unwrap_err();
    assert_eq!(err.code, "MD4003_ENCODER_UNAVAILABLE");
}

#[test]
fn detects_and_trims_silence_with_crossfades() {
    let sr = 16_000u32;
    let samples = make_sine_with_silence(sr);
    let meta = detect_silence(&samples, sr, &SilenceDetectOpts::default());
    assert_eq!(meta.silence_segments.len(), 1);
    assert_eq!(meta.speech_segments.len(), 2);

    let pcm = DecodedPcm {
        samples_interleaved: samples,
        sample_rate: sr,
        channels: 1,
    };
    let (trimmed, out_sr, out_ch, _) = trim_silence_pcm(
        &pcm,
        &TrimSilenceOpts {
            mode: Some("all".to_string()),
            max_internal_silence_ms: Some(200.0),
            fade_ms: Some(10.0),
            ..Default::default()
        },
    )
    .expect("trim");
    assert_eq!(out_sr, 16_000);
    assert_eq!(out_ch, 1);
    assert!(trimmed.len() < pcm.samples_interleaved.len());
}

#[test]
fn splits_for_stt_at_silence_valley_and_enforces_max_bytes() {
    let sr = 16_000u32;
    let samples = make_sine_with_silence(sr);
    let pcm = DecodedPcm {
        samples_interleaved: samples,
        sample_rate: sr,
        channels: 1,
    };
    let (packed, meta) = split_for_stt(
        &pcm,
        &SplitForSttOpts {
            format: Some("ogg".to_string()),
            max_chunk_duration_ms: Some(2500.0),
            lookback_window_ms: Some(1500.0),
            ..Default::default()
        },
    )
    .expect("split stt");
    assert_eq!(meta.chunks.len(), 2);
    assert!((meta.chunks[0].end_ms - meta.chunks[1].start_ms).abs() < 10.0);
    assert_eq!(
        meta.chunks.iter().map(|c| c.byte_length).sum::<usize>(),
        packed.len()
    );

    let err = split_for_stt(
        &pcm,
        &SplitForSttOpts {
            max_chunk_bytes: Some(100),
            ..Default::default()
        },
    )
    .unwrap_err();
    assert_eq!(err.code, "MD4004_CHUNK_LIMIT_IMPOSSIBLE");
}

#[test]
fn computes_waveform_peaks_f32_triples() {
    let sr = 16_000u32;
    let samples = make_sine_with_silence(sr);
    let mono = to_mono(&samples, 1);
    let (bytes, meta) = compute_waveform_peaks(&mono, sr, 64);
    assert_eq!(meta.buckets, 64);
    assert_eq!(bytes.len(), 64 * 3 * 4);
    let first_min = f32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
    let first_max = f32::from_le_bytes([bytes[64 * 4], bytes[64 * 4 + 1], bytes[64 * 4 + 2], bytes[64 * 4 + 3]]);
    let first_rms = f32::from_le_bytes([bytes[128 * 4], bytes[128 * 4 + 1], bytes[128 * 4 + 2], bytes[128 * 4 + 3]]);
    assert!(first_min <= 0.0 && first_max >= 0.0 && first_rms >= 0.0);
}

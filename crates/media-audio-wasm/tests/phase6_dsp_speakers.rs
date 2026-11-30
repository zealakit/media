use std::f32::consts::PI;

use zealakit_media_audio::dsp::{measure_loudness, normalize_audio, NormalizeAudioOpts};
use zealakit_media_audio::resample::encode_wav_bytes;
use zealakit_media_audio::speaker_hints::{detect_speaker_hints, DetectSpeakerHintsOpts};

fn make_sine_wav(freq_hz: f32, amp: f32, dur_sec: f32, sr: u32) -> Vec<u8> {
    let n = (dur_sec * sr as f32) as usize;
    let mut samples = Vec::with_capacity(n);
    for i in 0..n {
        let t = i as f32 / sr as f32;
        samples.push((2.0 * PI * freq_hz * t).sin() * amp);
    }
    encode_wav_bytes(&samples, sr, 1).expect("encode wav")
}

#[test]
fn ec_med_30_31_32_loudness_normalize_and_speaker_hints() {
    let quiet = make_sine_wav(180.0, 0.05, 1.0, 16_000);
    let m1 = measure_loudness(&quiet).expect("measure");
    assert!(m1.integrated_lufs < -20.0);

    let err = normalize_audio(
        &quiet,
        &NormalizeAudioOpts {
            target_lufs: Some(2.0),
            ..Default::default()
        },
    )
    .expect_err("expected MD4005");
    assert_eq!(err.code, "MD4005_INVALID_LOUDNESS_TARGET");

    let (norm_wav, m2) = normalize_audio(
        &quiet,
        &NormalizeAudioOpts {
            target_lufs: Some(-16.0),
            true_peak_limit_db: Some(-1.0),
            high_pass_hz: Some(80.0),
            low_pass_hz: None,
            noise_gate_db: None,
            format: Some("wav".to_string()),
        },
    )
    .expect("normalize");
    assert!((m2.integrated_lufs - (-16.0)).abs() < 2.0);
    assert!(m2.true_peak_dbtp <= -0.9);

    let hints = detect_speaker_hints(&norm_wav, &DetectSpeakerHintsOpts::default()).expect("hints");
    assert!(!hints.is_empty());
    assert_eq!(hints[0].speaker_id, "S1");
}

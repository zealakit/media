use zealakit_media::audio::{encode_wav_bytes, measure_loudness, probe_audio_bytes};
use zealakit_media::image::{
    encode_image_rgba, probe_image, transform_image, LimitsOpts, ResizeOpts, TransformOpts,
};
use zealakit_media::video::{
    format_subtitles, parse_subtitles, probe_video, AssignAudioOpts,
};
use zealakit_media::{sniff_format, MediaContainer, MediaError};

#[test]
fn umbrella_links_all_domains_without_symbol_collisions() {
    // Common error Display + std::error::Error trait
    let err = MediaError::empty_or_truncated(0);
    let err_dyn: &dyn std::error::Error = &err;
    assert!(err_dyn.to_string().contains("MD1001_EMPTY_OR_TRUNCATED"));

    // Image round-trip
    let rgba = vec![200u8; 4 * 4 * 4];
    let (png_bytes, _) =
        encode_image_rgba(&rgba, 4, 4, "png", 90, [255, 255, 255, 255]).expect("encode png");
    assert_eq!(sniff_format(&png_bytes).expect("sniff png"), MediaContainer::Png);
    let probe = probe_image(&png_bytes, &LimitsOpts::default()).expect("probe png");
    assert_eq!(probe.width, 4);
    let resized = transform_image(
        &png_bytes,
        None,
        &TransformOpts {
            resize: Some(ResizeOpts {
                width: Some(8),
                height: Some(8),
                fit: Some("fill".to_string()),
                filter: Some("bilinear".to_string()),
                without_enlargement: Some(false),
            }),
            ..Default::default()
        },
    )
    .expect("transform image");
    assert_eq!(resized.width, 8);
    assert_eq!(resized.height, 8);

    // Video subtitles & probe error handling
    let cues = parse_subtitles("1\n00:00:00,000 --> 00:00:01,500\nHi Rust\n", Some("srt"))
        .expect("parse srt");
    let vtt = format_subtitles(&cues, "vtt").expect("format vtt");
    assert!(vtt.contains("WEBVTT"));
    assert!(probe_video(&[0u8; 4]).is_err());
    let _opts = AssignAudioOpts::default();

    // Audio WAV encode -> probe -> loudness
    let mut pcm = Vec::with_capacity(4800);
    for i in 0..4800 {
        let s = ((i as f32) * 0.05).sin() * 0.25;
        pcm.push(s);
    }
    let wav = encode_wav_bytes(&pcm, 48_000, 1).expect("encode wav");
    let ap = probe_audio_bytes(&wav).expect("probe wav");
    assert_eq!(ap.sample_rate, 48_000);
    assert_eq!(ap.channels, 1);
    let loud = measure_loudness(&wav).expect("measure loudness");
    assert!(loud.integrated_lufs.is_finite());
}

#[cfg(feature = "avif")]
#[test]
fn umbrella_avif_feature_works() {
    let rgba = vec![128u8; 16 * 16 * 4];
    let avif = zealakit_media::avif::encode_rgba_to_avif(&rgba, 16, 16, 60, false)
        .expect("encode avif");
    assert!(!avif.is_empty());
}

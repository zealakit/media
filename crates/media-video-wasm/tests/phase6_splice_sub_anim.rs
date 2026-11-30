use zealakit_media_video::anim::{export_animation_from_rgba, ExportAnimOpts};
use zealakit_media_video::subtitles::{
    format_subtitles, parse_subtitles, remap_subtitles_for_segments, TimeSegment,
};

#[test]
fn ec_med_28_29_subtitles_and_animation_export() {
    let srt = "1\n00:00:01,000 --> 00:00:03,000\nHello world\n\n2\n00:00:05,000 --> 00:00:07,000\nSecond line\n\n";
    let cues = parse_subtitles(srt, Some("srt")).expect("parse srt");
    assert_eq!(cues.len(), 2);
    assert_eq!(cues[0].text, "Hello world");

    let remapped = remap_subtitles_for_segments(
        &cues,
        &[TimeSegment {
            start_ms: 4_000.0,
            end_ms: 8_000.0,
        }],
    );
    assert_eq!(remapped.len(), 1);
    assert!((remapped[0].start_ms - 1_000.0).abs() < 1.0);

    let vtt = format_subtitles(&remapped, "vtt").expect("format vtt");
    assert!(vtt.starts_with("WEBVTT"));
    assert!(vtt.contains("Second line"));

    // 2 frames of 8x8 RGBA
    let mut frames = vec![255u8; 8 * 8 * 4 * 2];
    for b in &mut frames[8 * 8 * 4..] {
        *b = 128;
    }
    let (gif, _) = export_animation_from_rgba(
        &frames,
        8,
        8,
        &ExportAnimOpts {
            format: Some("gif".to_string()),
            fps: Some(5.0),
            delay_ms: None,
            max_bytes: None,
        },
    )
    .expect("gif");
    assert!(gif.starts_with(b"GIF89a"));

    let (webp, _) = export_animation_from_rgba(
        &frames,
        8,
        8,
        &ExportAnimOpts {
            format: Some("webp".to_string()),
            fps: Some(5.0),
            delay_ms: None,
            max_bytes: None,
        },
    )
    .expect("webp");
    assert!(webp.starts_with(b"RIFF"));
    assert_eq!(&webp[8..12], b"WEBP");

    let err = export_animation_from_rgba(
        &frames,
        8,
        8,
        &ExportAnimOpts {
            format: Some("gif".to_string()),
            fps: Some(5.0),
            delay_ms: None,
            max_bytes: Some(10),
        },
    )
    .expect_err("expected MD3008");
    assert_eq!(err.code, "MD3008_ANIMATION_BUDGET_EXCEEDED");
}

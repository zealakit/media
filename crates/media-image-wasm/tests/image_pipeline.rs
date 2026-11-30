use zealakit_media_image::codec::encode_image_rgba;
use zealakit_media_image::probe::{probe_header, LimitsOpts};
use zealakit_media_image::transform::{apply_orientation, apply_watermark, WatermarkOpts};
use zealakit_media_image::{run_decode_rgba, run_transform};

fn make_2x2_png() -> Vec<u8> {
    let rgba = vec![
        255, 0, 0, 255,   0, 255, 0, 255,
        0, 0, 255, 255,   255, 255, 0, 255,
    ];
    let (bytes, _) = encode_image_rgba(&rgba, 2, 2, "png", 90, [255, 255, 255, 255]).unwrap();
    bytes
}

#[test]
fn oversized_png_header_rejects_md2001_without_allocating() {
    // 100_000 x 100_000 PNG signature + IHDR
    let mut fake = vec![0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    fake.extend_from_slice(&13u32.to_be_bytes());
    fake.extend_from_slice(b"IHDR");
    fake.extend_from_slice(&100_000u32.to_be_bytes());
    fake.extend_from_slice(&100_000u32.to_be_bytes());
    fake.extend_from_slice(&[8, 6, 0, 0, 0, 0, 0, 0, 0]);
    let err = probe_header(&fake, &LimitsOpts::default()).expect_err("must reject 100k x 100k");
    assert_eq!(err.code, "MD2001_DIMENSIONS_EXCEEDED");
}

#[test]
fn all_eight_exif_orientations_map_cleanly() {
    let rgba = vec![
        10, 0, 0, 255,  20, 0, 0, 255,
        30, 0, 0, 255,  40, 0, 0, 255,
    ];
    for orient in 1..=8 {
        let (w, h, out) = apply_orientation(&rgba, 2, 2, orient);
        assert_eq!((w, h), (2, 2));
        assert_eq!(out.len(), 16);
    }
    // Orientation 6 (90 CW): top-left (10) moves to top-right (index 4)
    let (_, _, rot6) = apply_orientation(&rgba, 2, 2, 6);
    assert_eq!(rot6[4], 10);
}

#[test]
fn invalid_crop_rect_rejects_md2005() {
    let png = make_2x2_png();
    let opts = br#"{"crop":{"unit":"px","x":1,"y":1,"width":5,"height":5}}"#;
    let err = run_transform(&png, &[], opts).expect_err("out-of-bounds crop must fail");
    assert_eq!(err.code, "MD2005_INVALID_CROP_RECT");
}

#[test]
fn lanczos3_resize_and_webp_jpeg_encode_strip_metadata() {
    let png = make_2x2_png();
    let opts = br#"{"resize":{"width":6,"height":6,"fit":"exact","filter":"lanczos3"},"format":"webp","quality":80,"stripAll":true}"#;
    let (out, meta) = run_transform(&png, &[], opts).unwrap();
    let meta_str = String::from_utf8(meta).unwrap();
    assert!(meta_str.contains("\"width\":6"));
    assert!(meta_str.contains("\"metadataStripped\":true"));
    assert!(out.starts_with(b"RIFF"));
}

#[test]
fn watermark_blending_updates_pixels() {
    let mut base = vec![0u8; 4 * 4 * 4];
    let overlay = [200u8, 200, 200, 255].repeat(4);
    let wm = WatermarkOpts {
        anchor: Some("top-left".to_string()),
        x: None,
        y: None,
        unit: None,
        scale: None,
        opacity: Some(0.5),
        margin_px: Some(0.0),
    };
    apply_watermark(&mut base, 4, 4, &overlay, 2, 2, &wm);
    assert!(base[0] > 90 && base[0] < 110);
}

#[test]
fn decode_rgba_returns_tight_rgba_buffer() {
    let png = make_2x2_png();
    let (rgba, meta) = run_decode_rgba(&png, b"{}").unwrap();
    assert_eq!(rgba.len(), 16);
    assert!(String::from_utf8(meta).unwrap().contains("\"width\":2"));
}

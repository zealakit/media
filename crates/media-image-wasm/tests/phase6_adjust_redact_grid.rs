use zealakit_media_image::codec::encode_image_rgba;
use zealakit_media_image::grid::{composite_image_grid, CompositeGridOpts};
use zealakit_media_image::{run_redact, run_transform};

fn make_sample_png(r: u8, g: u8, b: u8) -> Vec<u8> {
    let mut rgba = vec![0u8; 32 * 32 * 4];
    for px in rgba.as_chunks_mut::<4>().0 {
        px.copy_from_slice(&[r, g, b, 255]);
    }
    encode_image_rgba(&rgba, 32, 32, "png", 90, [255, 255, 255, 255])
        .expect("encode sample png")
        .0
}

#[test]
fn ec_med_26_adjustments_and_roi_redaction_strip_metadata() {
    let sample = make_sample_png(200, 100, 50);
    let opts = serde_json::json!({
        "adjustments": { "brightness": 0.1, "contrast": 0.2, "grayscale": true, "sharpen": 0.5 },
        "format": "png"
    });
    let (adj_bytes, _) = run_transform(&sample, &[], opts.to_string().as_bytes()).expect("adjust");
    assert!(!adj_bytes.is_empty());

    let redact_opts = serde_json::json!({
        "regions": [{ "unit": "ratio", "x": 0.25, "y": 0.25, "width": 0.5, "height": 0.5, "mode": "solid", "colorRgba": [0, 0, 0, 255] }],
        "format": "png"
    });
    let (red_bytes, meta_bytes) =
        run_redact(&sample, redact_opts.to_string().as_bytes()).expect("redact");
    assert!(!red_bytes.is_empty());
    let meta: serde_json::Value = serde_json::from_slice(&meta_bytes).expect("meta");
    assert_eq!(meta["metadataStripped"], true);
    assert_eq!(meta["redactedCount"], 1);
}

#[test]
fn ec_med_27_vision_grid_composites_and_rejects_empty() {
    let err = composite_image_grid(&[], &CompositeGridOpts::default()).expect_err("empty grid");
    assert_eq!(err.code, "MD2007_INVALID_GRID_SPEC");

    let img1 = make_sample_png(255, 0, 0);
    let img2 = make_sample_png(0, 255, 0);
    let img3 = make_sample_png(0, 0, 255);
    let (out, meta_bytes) = composite_image_grid(
        &[&img1, &img2, &img3],
        &CompositeGridOpts {
            columns: Some(2),
            gap_px: Some(4),
            tile_width_px: Some(64),
            tile_height_px: Some(64),
            background: None,
            format: Some("png".to_string()),
            quality: None,
            ..Default::default()
        },
    )
    .expect("composite grid");
    assert!(!out.is_empty());
    let meta: serde_json::Value = serde_json::from_slice(&meta_bytes).expect("meta");
    assert_eq!(meta["tileCount"], 3);
    assert_eq!(meta["width"], 132);
    assert_eq!(meta["height"], 132);
}

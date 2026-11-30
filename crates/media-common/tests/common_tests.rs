use zealakit_media_common::{parse_exif_summary, sniff_format, MediaContainer};

#[test]
fn empty_or_short_input_rejects_md1001() {
    let err_empty = sniff_format(&[]).expect_err("empty must fail");
    assert_eq!(err_empty.code, "MD1001_EMPTY_OR_TRUNCATED");
    let err_short = sniff_format(&[0u8; 11]).expect_err("short must fail");
    assert_eq!(err_short.code, "MD1001_EMPTY_OR_TRUNCATED");
}

#[test]
fn vector_svg_rejects_md2002() {
    let err_svg = sniff_format(b"<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>").expect_err("svg rejected");
    assert_eq!(err_svg.code, "MD2002_VECTOR_SVG_NOT_ALLOWED");
    let err_xml_svg = sniff_format(b"<?xml version=\"1.0\"?><svg></svg>").expect_err("xml svg rejected");
    assert_eq!(err_xml_svg.code, "MD2002_VECTOR_SVG_NOT_ALLOWED");
}

#[test]
fn heic_rejects_md2003() {
    let err_heic = sniff_format(b"\x00\x00\x00\x18ftypheic\x00\x00\x00\x00").expect_err("heic rejected");
    assert_eq!(err_heic.code, "MD2003_HEIC_UNSUPPORTED");
    let err_mif1 = sniff_format(b"\x00\x00\x00\x18ftypmif1\x00\x00\x00\x00").expect_err("mif1 rejected");
    assert_eq!(err_mif1.code, "MD2003_HEIC_UNSUPPORTED");
}

#[test]
fn magic_bytes_detect_all_supported_containers() {
    assert_eq!(sniff_format(&[0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0, 0, 0, 0]).unwrap(), MediaContainer::Jpeg);
    assert_eq!(sniff_format(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0]).unwrap(), MediaContainer::Png);
    assert_eq!(sniff_format(b"RIFF\x00\x00\x00\x00WEBP").unwrap(), MediaContainer::WebP);
    assert_eq!(sniff_format(b"RIFF\x00\x00\x00\x00WAVE").unwrap(), MediaContainer::Wav);
    assert_eq!(sniff_format(b"\x00\x00\x00\x18ftypavif\x00\x00\x00\x00").unwrap(), MediaContainer::Avif);
    assert_eq!(sniff_format(b"\x00\x00\x00\x18ftypisom\x00\x00\x00\x00").unwrap(), MediaContainer::Mp4);
    assert_eq!(sniff_format(b"OggS\x00\x02\x00\x00\x00\x00\x00\x00").unwrap(), MediaContainer::Ogg);
    assert_eq!(sniff_format(b"ID3\x04\x00\x00\x00\x00\x00\x00\x00\x00").unwrap(), MediaContainer::Mp3);
    assert_eq!(sniff_format(b"\x1A\x45\xDF\xA3\x93\x42\x82\x88webm\x00\x00").unwrap(), MediaContainer::WebM);
}

#[test]
fn exif_ifd_cycle_terminates_cleanly() {
    // Little-endian TIFF header ("II", 0x002A, offset 8), 1 entry (Orientation=6), next IFD -> 8 (self-loop!)
    let mut tiff = Vec::new();
    tiff.extend_from_slice(b"II");
    tiff.extend_from_slice(&0x002Au16.to_le_bytes());
    tiff.extend_from_slice(&8u32.to_le_bytes());
    // IFD0 at offset 8: 1 entry
    tiff.extend_from_slice(&1u16.to_le_bytes());
    // Tag 0x0112 (Orientation), type 3 (SHORT), count 1, value 6
    tiff.extend_from_slice(&0x0112u16.to_le_bytes());
    tiff.extend_from_slice(&3u16.to_le_bytes());
    tiff.extend_from_slice(&1u32.to_le_bytes());
    tiff.extend_from_slice(&6u16.to_le_bytes());
    tiff.extend_from_slice(&0u16.to_le_bytes());
    // Next IFD offset = 8 (cycle!)
    tiff.extend_from_slice(&8u32.to_le_bytes());

    let summary = parse_exif_summary(&tiff);
    assert!(summary.has_exif);
    assert_eq!(summary.orientation, 6);
    assert!(!summary.has_gps);
}

#[test]
fn unknown_bytes_reject_md1002() {
    let err = sniff_format(b"RANDOM_GARBAGE_BYTES").expect_err("unknown must fail");
    assert_eq!(err.code, "MD1002_UNSUPPORTED_FORMAT");
}

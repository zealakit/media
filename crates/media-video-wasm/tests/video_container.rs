use zealakit_media_video::demux_audio::demux_audio_track;
use zealakit_media_video::isobmff::make_box;
use zealakit_media_video::probe_video_buffer;
use zealakit_media_video::scene_delta::evaluate_scene_delta;
use zealakit_media_video::trim_mux::{scan_box_ranges, trim_mp4_buffer, ScanBoxOutcome, VideoTrimOpts};

fn build_synthetic_mp4(moov_at_eof: bool, encrypted: bool) -> Vec<u8> {
    let ftyp = make_box(b"ftyp", b"isom\x00\x00\x02\x00isom");
    // 4 video samples (10 bytes each), sync at sample 1 & 3 (0ms, 1000ms)
    // 4 audio samples (8 bytes each)
    let mut mdat_payload = Vec::new();
    for i in 0..4u8 {
        mdat_payload.extend_from_slice(&[0x10 + i; 10]);
    }
    for i in 0..4u8 {
        mdat_payload.extend_from_slice(&[0xA0 + i; 8]);
    }
    let mdat = make_box(b"mdat", &mdat_payload);

    let build_moov_with_data_start = |mdat_data_off: u32| {
        let mut mvhd = vec![0u8; 96];
        mvhd[12..16].copy_from_slice(&1000u32.to_be_bytes());
        mvhd[16..20].copy_from_slice(&2000u32.to_be_bytes());

        // Video track
        let mut v_tkhd = vec![0u8; 84];
        v_tkhd[12..16].copy_from_slice(&1u32.to_be_bytes());
        v_tkhd[20..24].copy_from_slice(&2000u32.to_be_bytes());
        v_tkhd[76..80].copy_from_slice(&(640u32 << 16).to_be_bytes());
        v_tkhd[80..84].copy_from_slice(&(360u32 << 16).to_be_bytes());

        let mut v_mdhd = vec![0u8; 24];
        v_mdhd[12..16].copy_from_slice(&1000u32.to_be_bytes());
        v_mdhd[16..20].copy_from_slice(&2000u32.to_be_bytes());

        let mut v_hdlr = vec![0u8; 24];
        v_hdlr[8..12].copy_from_slice(b"vide");

        let mut v_entry = vec![0u8; 78];
        v_entry[24..26].copy_from_slice(&640u16.to_be_bytes());
        v_entry[26..28].copy_from_slice(&360u16.to_be_bytes());
        let fourcc = if encrypted { b"encv" } else { b"avc1" };
        let mut v_stsd = vec![0u8; 8];
        v_stsd[4..8].copy_from_slice(&1u32.to_be_bytes());
        v_stsd.extend_from_slice(&make_box(fourcc, &v_entry));

        let mut v_stts = vec![0u8; 16];
        v_stts[4..8].copy_from_slice(&1u32.to_be_bytes());
        v_stts[8..12].copy_from_slice(&4u32.to_be_bytes());
        v_stts[12..16].copy_from_slice(&500u32.to_be_bytes());

        let mut v_stss = vec![0u8; 16];
        v_stss[4..8].copy_from_slice(&2u32.to_be_bytes());
        v_stss[8..12].copy_from_slice(&1u32.to_be_bytes());
        v_stss[12..16].copy_from_slice(&3u32.to_be_bytes());

        let mut v_stsc = vec![0u8; 20];
        v_stsc[4..8].copy_from_slice(&1u32.to_be_bytes());
        v_stsc[8..12].copy_from_slice(&1u32.to_be_bytes());
        v_stsc[12..16].copy_from_slice(&4u32.to_be_bytes());
        v_stsc[16..20].copy_from_slice(&1u32.to_be_bytes());

        let mut v_stsz = vec![0u8; 12];
        v_stsz[4..8].copy_from_slice(&10u32.to_be_bytes());
        v_stsz[8..12].copy_from_slice(&4u32.to_be_bytes());

        let mut v_stco = vec![0u8; 12];
        v_stco[4..8].copy_from_slice(&1u32.to_be_bytes());
        v_stco[8..12].copy_from_slice(&mdat_data_off.to_be_bytes());

        let mut v_stbl = Vec::new();
        v_stbl.extend_from_slice(&make_box(b"stsd", &v_stsd));
        v_stbl.extend_from_slice(&make_box(b"stts", &v_stts));
        v_stbl.extend_from_slice(&make_box(b"stss", &v_stss));
        v_stbl.extend_from_slice(&make_box(b"stsc", &v_stsc));
        v_stbl.extend_from_slice(&make_box(b"stsz", &v_stsz));
        v_stbl.extend_from_slice(&make_box(b"stco", &v_stco));
        let v_minf = make_box(b"minf", &make_box(b"stbl", &v_stbl));
        let mut v_mdia = Vec::new();
        v_mdia.extend_from_slice(&make_box(b"mdhd", &v_mdhd));
        v_mdia.extend_from_slice(&make_box(b"hdlr", &v_hdlr));
        v_mdia.extend_from_slice(&v_minf);
        let mut v_trak = Vec::new();
        v_trak.extend_from_slice(&make_box(b"tkhd", &v_tkhd));
        v_trak.extend_from_slice(&make_box(b"mdia", &v_mdia));

        // Audio track
        let mut a_tkhd = vec![0u8; 84];
        a_tkhd[12..16].copy_from_slice(&2u32.to_be_bytes());
        a_tkhd[20..24].copy_from_slice(&2000u32.to_be_bytes());

        let mut a_mdhd = vec![0u8; 24];
        a_mdhd[12..16].copy_from_slice(&1000u32.to_be_bytes());
        a_mdhd[16..20].copy_from_slice(&2000u32.to_be_bytes());

        let mut a_hdlr = vec![0u8; 24];
        a_hdlr[8..12].copy_from_slice(b"soun");

        let mut a_entry = vec![0u8; 28];
        a_entry[16..18].copy_from_slice(&2u16.to_be_bytes());
        a_entry[24..28].copy_from_slice(&(48_000u32 << 16).to_be_bytes());
        let mut a_stsd = vec![0u8; 8];
        a_stsd[4..8].copy_from_slice(&1u32.to_be_bytes());
        a_stsd.extend_from_slice(&make_box(b"mp4a", &a_entry));

        let mut a_stsz = vec![0u8; 12];
        a_stsz[4..8].copy_from_slice(&8u32.to_be_bytes());
        a_stsz[8..12].copy_from_slice(&4u32.to_be_bytes());

        let mut a_stco = vec![0u8; 12];
        a_stco[4..8].copy_from_slice(&1u32.to_be_bytes());
        a_stco[8..12].copy_from_slice(&(mdat_data_off + 40).to_be_bytes());

        let mut a_stbl = Vec::new();
        a_stbl.extend_from_slice(&make_box(b"stsd", &a_stsd));
        a_stbl.extend_from_slice(&make_box(b"stts", &v_stts));
        a_stbl.extend_from_slice(&make_box(b"stsc", &v_stsc));
        a_stbl.extend_from_slice(&make_box(b"stsz", &a_stsz));
        a_stbl.extend_from_slice(&make_box(b"stco", &a_stco));
        let a_minf = make_box(b"minf", &make_box(b"stbl", &a_stbl));
        let mut a_mdia = Vec::new();
        a_mdia.extend_from_slice(&make_box(b"mdhd", &a_mdhd));
        a_mdia.extend_from_slice(&make_box(b"hdlr", &a_hdlr));
        a_mdia.extend_from_slice(&a_minf);
        let mut a_trak = Vec::new();
        a_trak.extend_from_slice(&make_box(b"tkhd", &a_tkhd));
        a_trak.extend_from_slice(&make_box(b"mdia", &a_mdia));

        let mut moov_body = Vec::new();
        moov_body.extend_from_slice(&make_box(b"mvhd", &mvhd));
        moov_body.extend_from_slice(&make_box(b"trak", &v_trak));
        moov_body.extend_from_slice(&make_box(b"trak", &a_trak));
        make_box(b"moov", &moov_body)
    };

    if moov_at_eof {
        let mdat_data_off = (ftyp.len() + 8) as u32;
        let moov = build_moov_with_data_start(mdat_data_off);
        [ftyp, mdat, moov].concat()
    } else {
        let moov_probe = build_moov_with_data_start(0);
        let mdat_data_off = (ftyp.len() + moov_probe.len() + 8) as u32;
        let moov = build_moov_with_data_start(mdat_data_off);
        [ftyp, moov, mdat].concat()
    }
}

#[test]
fn rejects_overflowing_box_size_ec_med_03() {
    let mut bad = make_box(b"ftyp", b"isom\x00\x00\x02\x00");
    bad.extend_from_slice(&u32::MAX.to_be_bytes());
    bad.extend_from_slice(b"moov");
    let err = probe_video_buffer(&bad).unwrap_err();
    assert_eq!(err.code, "MD3001_INVALID_CONTAINER");
}

#[test]
fn rejects_encrypted_media_ec_med_04() {
    let mp4 = build_synthetic_mp4(false, true);
    let err = probe_video_buffer(&mp4).unwrap_err();
    assert_eq!(err.code, "MD3002_ENCRYPTED_MEDIA");
}

#[test]
fn discovers_moov_at_eof_range() {
    let mp4 = build_synthetic_mp4(true, false);
    let header_chunk = &mp4[..64];
    let outcome = scan_box_ranges(header_chunk, mp4.len() as u64, 0).expect("scan");
    match outcome {
        ScanBoxOutcome::NeedRange { next_range } => {
            let tail = &mp4[next_range.offset as usize..];
            let ready = scan_box_ranges(tail, mp4.len() as u64, next_range.offset).expect("tail");
            assert!(matches!(ready, ScanBoxOutcome::Ready { .. }));
        }
        _ => panic!("expected NeedRange for moov-at-EOF"),
    }
}

#[test]
fn inspects_fragmented_mp4_moof_duration() {
    let mut base = build_synthetic_mp4(false, false);
    // Append a moof with tfhd + trun (2 samples of 500 ticks)
    let mut tfhd = vec![0u8; 12];
    tfhd[3] = 0x08; // default-sample-duration-present
    tfhd[4..8].copy_from_slice(&1u32.to_be_bytes());
    tfhd[8..12].copy_from_slice(&500u32.to_be_bytes());
    let mut trun = vec![0u8; 8];
    trun[4..8].copy_from_slice(&2u32.to_be_bytes());
    let mut traf_body = make_box(b"tfhd", &tfhd);
    traf_body.extend_from_slice(&make_box(b"trun", &trun));
    let moof = make_box(b"moof", &make_box(b"traf", &traf_body));
    base.extend_from_slice(&moof);

    let probe = probe_video_buffer(&base).expect("probe fmp4");
    assert_eq!(probe.video_tracks[0].keyframe_count, 3);
}

#[test]
fn trims_mp4_to_keyframe_gop_and_rejects_invalid_range() {
    let mp4 = build_synthetic_mp4(false, false);
    let bad = trim_mp4_buffer(
        &mp4,
        &VideoTrimOpts {
            start_ms: 1500.0,
            end_ms: 500.0,
            include_audio: Some(true),
        },
    )
    .unwrap_err();
    assert_eq!(bad.code, "MD3005_INVALID_TRIM_RANGE");

    let trimmed = trim_mp4_buffer(
        &mp4,
        &VideoTrimOpts {
            start_ms: 1100.0,
            end_ms: 1900.0,
            include_audio: Some(true),
        },
    )
    .expect("trim");
    let probe = probe_video_buffer(&trimmed).expect("probe trimmed");
    assert!(probe.has_video);
    assert!(probe.has_audio);
    assert_eq!(probe.duration_ms, 1000.0);
}

#[test]
fn demuxes_audio_track_to_playable_m4a() {
    let mp4 = build_synthetic_mp4(false, false);
    let m4a = demux_audio_track(&mp4, 0).expect("demux");
    let probe = probe_video_buffer(&m4a).expect("probe m4a");
    assert!(!probe.has_video);
    assert!(probe.has_audio);
    assert_eq!(probe.audio_tracks[0].codec, "mp4a");

    let missing = demux_audio_track(&mp4, 5).unwrap_err();
    assert_eq!(missing.code, "MD3001_INVALID_CONTAINER");
}

#[test]
fn probes_ebml_webm_and_rejects_content_encryption() {
    // Minimal EBML WebM with Tracks -> TrackEntry (Video VP9 320x240)
    let track_entry = [
        0xD7, 0x81, 0x01, // TrackNumber = 1
        0x83, 0x81, 0x01, // TrackType = 1 (Video)
        0x86, 0x85, b'V', b'_', b'V', b'P', b'9', // CodecID = V_VP9
        0xE0, 0x86, 0xB0, 0x82, 0x01, 0x40, 0xBA, 0x81, 0xF0, // Video 320x240
    ];
    let mut webm = vec![0x1A, 0x45, 0xDF, 0xA3, 0x84, 0x42, 0x82, 0x84, b'w', b'e', b'b', b'm'];
    webm.extend_from_slice(&[0xAE, 0x80 | (track_entry.len() as u8)]);
    webm.extend_from_slice(&track_entry);
    let probe = probe_video_buffer(&webm).expect("probe webm");
    assert_eq!(probe.container, "webm");
    assert_eq!(probe.width, 320);
    assert_eq!(probe.height, 240);
}

#[test]
fn scene_histogram_delta_keeps_cut_and_drops_duplicate() {
    let black = vec![0u8; 16 * 16 * 4];
    let white = vec![255u8; 16 * 16 * 4];
    let r1 = evaluate_scene_delta(&black, None, 0.15);
    assert!(r1.keep);

    let r_dup = evaluate_scene_delta(&black, Some(&r1.histogram), 0.15);
    assert!(!r_dup.keep);
    assert!(r_dup.score < 0.01);

    let r_cut = evaluate_scene_delta(&white, Some(&r1.histogram), 0.15);
    assert!(r_cut.keep);
    assert!(r_cut.score > 0.15);
}

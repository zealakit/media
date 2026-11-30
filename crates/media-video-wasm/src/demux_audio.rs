use zealakit_media_common::error::MediaWasmError;

use crate::isobmff::{build_mp4_from_tracks, parse_isobmff};

pub fn demux_audio_track(data: &[u8], track_index: usize) -> Result<Vec<u8>, MediaWasmError> {
    let parsed = parse_isobmff(data, data.len() as u64)?;
    let audio_tracks: Vec<_> = parsed
        .tracks
        .iter()
        .filter(|t| &t.handler == b"soun")
        .collect();
    let trk = audio_tracks
        .get(track_index)
        .copied()
        .ok_or_else(|| {
            MediaWasmError::invalid_container(&format!(
                "Audio track index {track_index} not found."
            ))
        })?;

    build_mp4_from_tracks(&parsed, &[(trk, trk.samples.clone())], |s| {
        let start = s.offset as usize;
        let end = start.saturating_add(s.size as usize);
        data.get(start..end).map(|sl| sl.to_vec()).unwrap_or_default()
    })
}

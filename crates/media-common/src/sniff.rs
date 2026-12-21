use crate::error::MediaWasmError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MediaContainer {
    Jpeg,
    Png,
    WebP,
    Avif,
    Mp4,
    Mov,
    WebM,
    Mkv,
    Wav,
    Mp3,
    Ogg,
    Flac,
}

fn contains_svg_prefix(bytes: &[u8]) -> bool {
    let head = &bytes[..bytes.len().min(1024)];
    let text = String::from_utf8_lossy(head);
    let trimmed = text.trim_start_matches(|c: char| c.is_whitespace() || c == '\u{feff}');
    let lower = trimmed.to_ascii_lowercase();
    lower.starts_with("<svg")
        || ((lower.starts_with("<?xml")
            || lower.starts_with("<!--")
            || lower.starts_with("<!doctype"))
            && lower.contains("<svg"))
}

fn is_mpeg_audio_sync(bytes: &[u8]) -> bool {
    if bytes.len() < 4 {
        return false;
    }
    let b0 = bytes[0];
    let b1 = bytes[1];
    let b2 = bytes[2];
    if b0 != 0xFF || (b1 & 0xE0) != 0xE0 {
        return false;
    }
    let version_bits = (b1 >> 3) & 0x03;
    let layer_bits = (b1 >> 1) & 0x03;
    let bitrate_idx = (b2 >> 4) & 0x0F;
    let sample_rate_idx = (b2 >> 2) & 0x03;
    version_bits != 0x01 && layer_bits != 0x00 && bitrate_idx != 0x0F && sample_rate_idx != 0x03
}

pub fn sniff_format(bytes: &[u8]) -> Result<MediaContainer, MediaWasmError> {
    if bytes.len() < 12 {
        return Err(MediaWasmError::empty_or_truncated(bytes.len()));
    }
    if contains_svg_prefix(bytes) {
        return Err(MediaWasmError::vector_svg_not_allowed());
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Ok(MediaContainer::Jpeg);
    }
    if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Ok(MediaContainer::Png);
    }
    if bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        return Ok(MediaContainer::WebP);
    }
    if bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WAVE" {
        return Ok(MediaContainer::Wav);
    }
    if &bytes[4..8] == b"ftyp" {
        let brand = &bytes[8..12];
        if brand == b"avif" || brand == b"avis" {
            return Ok(MediaContainer::Avif);
        }
        if brand == b"heic" || brand == b"heix" || brand == b"mif1" || brand == b"msf1" {
            return Err(MediaWasmError::heic_unsupported());
        }
        if brand == b"qt  " {
            return Ok(MediaContainer::Mov);
        }
        if brand == b"isom" || brand == b"mp41" || brand == b"mp42" || brand == b"M4V " || brand == b"M4A " {
            return Ok(MediaContainer::Mp4);
        }
        return Ok(MediaContainer::Mp4);
    }
    if bytes.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]) {
        let head = &bytes[..bytes.len().min(512)];
        if head.windows(4).any(|w| w == b"webm") {
            return Ok(MediaContainer::WebM);
        }
        return Ok(MediaContainer::Mkv);
    }
    if bytes.starts_with(b"OggS") {
        return Ok(MediaContainer::Ogg);
    }
    if bytes.starts_with(b"fLaC") {
        return Ok(MediaContainer::Flac);
    }
    if bytes.starts_with(b"ID3") || is_mpeg_audio_sync(bytes) {
        return Ok(MediaContainer::Mp3);
    }
    Err(MediaWasmError::unsupported_format("unrecognized container magic bytes"))
}

use zealakit_media_common::error::MediaWasmError;
use zealakit_media_common::exif_guard::{parse_exif_summary, ExifSummary};
use zealakit_media_common::limits::{IMAGE_MAX_BYTES, IMAGE_MAX_DIM, IMAGE_MAX_PIXELS};
use zealakit_media_common::sniff::{sniff_format, MediaContainer};
use serde::{Deserialize, Serialize};

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LimitsOpts {
    pub max_input_bytes: Option<usize>,
    pub max_pixels: Option<u64>,
    pub max_dimension: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeMeta {
    pub format: &'static str,
    pub mime_type: &'static str,
    pub width: u32,
    pub height: u32,
    pub display_width: u32,
    pub display_height: u32,
    pub orientation: u8,
    pub has_alpha: bool,
    pub color_space: &'static str,
    pub has_exif: bool,
    pub has_gps: bool,
    pub has_icc: bool,
    pub byte_length: usize,
}

fn read_be_u16(b: &[u8], off: usize) -> Option<u16> {
    let s = b.get(off..off.checked_add(2)?)?;
    Some(u16::from_be_bytes([s[0], s[1]]))
}

fn read_be_u32(b: &[u8], off: usize) -> Option<u32> {
    let s = b.get(off..off.checked_add(4)?)?;
    Some(u32::from_be_bytes([s[0], s[1], s[2], s[3]]))
}

fn read_le_u24_plus1(b: &[u8], off: usize) -> Option<u32> {
    let s = b.get(off..off.checked_add(3)?)?;
    Some((u32::from(s[0]) | (u32::from(s[1]) << 8) | (u32::from(s[2]) << 16)) + 1)
}

fn probe_png(bytes: &[u8]) -> Result<(u32, u32, bool, bool), MediaWasmError> {
    if bytes.len() < 26 || &bytes[12..16] != b"IHDR" {
        return Err(MediaWasmError::corrupt_image("missing PNG IHDR chunk"));
    }
    let w = read_be_u32(bytes, 16).ok_or_else(|| MediaWasmError::corrupt_image("bad PNG width"))?;
    let h = read_be_u32(bytes, 20).ok_or_else(|| MediaWasmError::corrupt_image("bad PNG height"))?;
    let color_type = bytes[25];
    let has_alpha = color_type == 4 || color_type == 6;
    let has_icc = bytes.windows(4).any(|w| w == b"iCCP");
    Ok((w, h, has_alpha, has_icc))
}

fn probe_jpeg(bytes: &[u8]) -> Result<(u32, u32, ExifSummary, bool), MediaWasmError> {
    let mut pos = 2usize;
    let mut dims: Option<(u32, u32)> = None;
    let mut exif = ExifSummary::default();
    let mut has_icc = false;

    while pos + 4 <= bytes.len() {
        if bytes[pos] != 0xFF {
            pos += 1;
            continue;
        }
        while pos < bytes.len() && bytes[pos] == 0xFF {
            pos += 1;
        }
        if pos >= bytes.len() {
            break;
        }
        let marker = bytes[pos];
        pos += 1;
        if marker == 0xD9 || marker == 0xDA {
            break;
        }
        if (0xD0..=0xD7).contains(&marker) || marker == 0x01 {
            continue;
        }
        let Some(seg_len) = read_be_u16(bytes, pos) else {
            break;
        };
        if seg_len < 2 {
            break;
        }
        let payload_start = pos + 2;
        let payload_end = pos.saturating_add(seg_len as usize).min(bytes.len());
        let payload = &bytes[payload_start..payload_end];

        if matches!(marker, 0xC0 | 0xC1 | 0xC2 | 0xC3 | 0xC5 | 0xC6 | 0xC7 | 0xC9 | 0xCA | 0xCB) {
            if let (Some(h), Some(w)) = (read_be_u16(payload, 1), read_be_u16(payload, 3)) {
                dims = Some((u32::from(w), u32::from(h)));
            }
        } else if marker == 0xE1 && payload.starts_with(b"Exif\0\0") {
            exif = parse_exif_summary(&payload[6..]);
        } else if marker == 0xE2 && payload.starts_with(b"ICC_PROFILE\0") {
            has_icc = true;
        }
        pos = payload_end;
    }

    let (w, h) = dims.ok_or_else(|| MediaWasmError::corrupt_image("missing JPEG SOF dimensions"))?;
    Ok((w, h, exif, has_icc))
}

fn probe_webp(bytes: &[u8]) -> Result<(u32, u32, bool, bool), MediaWasmError> {
    if bytes.len() < 30 {
        return Err(MediaWasmError::corrupt_image("truncated WebP header"));
    }
    let chunk = &bytes[12..16];
    if chunk == b"VP8X" {
        let flags = bytes[20];
        let w = read_le_u24_plus1(bytes, 24).ok_or_else(|| MediaWasmError::corrupt_image("bad VP8X width"))?;
        let h = read_le_u24_plus1(bytes, 27).ok_or_else(|| MediaWasmError::corrupt_image("bad VP8X height"))?;
        return Ok((w, h, (flags & 0x10) != 0, (flags & 0x20) != 0));
    }
    if chunk == b"VP8L" {
        let b0 = u32::from(bytes[21]);
        let b1 = u32::from(bytes[22]);
        let b2 = u32::from(bytes[23]);
        let b3 = u32::from(bytes[24]);
        let bits = b0 | (b1 << 8) | (b2 << 16) | (b3 << 24);
        let w = (bits & 0x3FFF) + 1;
        let h = ((bits >> 14) & 0x3FFF) + 1;
        let has_alpha = ((bits >> 28) & 1) != 0;
        return Ok((w, h, has_alpha, false));
    }
    if chunk == b"VP8 " {
        let w = u32::from(u16::from_le_bytes([bytes[26], bytes[27]]) & 0x3FFF);
        let h = u32::from(u16::from_le_bytes([bytes[28], bytes[29]]) & 0x3FFF);
        return Ok((w, h, false, false));
    }
    Err(MediaWasmError::corrupt_image("unrecognized WebP chunk"))
}

fn probe_avif(bytes: &[u8]) -> Result<(u32, u32), MediaWasmError> {
    for (idx, win) in bytes.windows(4).enumerate() {
        if win == b"ispe" && idx + 16 <= bytes.len() {
            let w = read_be_u32(bytes, idx + 8).unwrap_or(0);
            let h = read_be_u32(bytes, idx + 12).unwrap_or(0);
            if w > 0 && h > 0 {
                return Ok((w, h));
            }
        }
    }
    Err(MediaWasmError::corrupt_image("missing AVIF ispe dimensions"))
}

pub fn probe_header(bytes: &[u8], limits: &LimitsOpts) -> Result<ProbeMeta, MediaWasmError> {
    let max_bytes = limits.max_input_bytes.unwrap_or(IMAGE_MAX_BYTES);
    if bytes.len() > max_bytes {
        return Err(MediaWasmError::input_too_large(bytes.len() as u64, max_bytes as u64));
    }
    let container = sniff_format(bytes)?;
    let (format, mime_type, width, height, exif, has_alpha, has_icc) = match container {
        MediaContainer::Png => {
            let (w, h, alpha, icc) = probe_png(bytes)?;
            ("png", "image/png", w, h, ExifSummary::default(), alpha, icc)
        }
        MediaContainer::Jpeg => {
            let (w, h, ex, icc) = probe_jpeg(bytes)?;
            ("jpeg", "image/jpeg", w, h, ex, false, icc)
        }
        MediaContainer::WebP => {
            let (w, h, alpha, icc) = probe_webp(bytes)?;
            ("webp", "image/webp", w, h, ExifSummary::default(), alpha, icc)
        }
        MediaContainer::Avif => {
            let (w, h) = probe_avif(bytes)?;
            ("avif", "image/avif", w, h, ExifSummary::default(), true, false)
        }
        _ => return Err(MediaWasmError::unsupported_format("container is not an image")),
    };

    let max_dim = limits.max_dimension.unwrap_or(IMAGE_MAX_DIM);
    let max_pixels = limits.max_pixels.unwrap_or(IMAGE_MAX_PIXELS);
    let pixels = (width as u64).saturating_mul(height as u64);
    if width == 0 || height == 0 || width > max_dim || height > max_dim || pixels > max_pixels {
        return Err(MediaWasmError::dimensions_exceeded(width, height, max_dim, max_pixels));
    }

    let swap = matches!(exif.orientation, 5..=8);
    let (display_width, display_height) = if swap { (height, width) } else { (width, height) };

    Ok(ProbeMeta {
        format,
        mime_type,
        width,
        height,
        display_width,
        display_height,
        orientation: exif.orientation,
        has_alpha,
        color_space: "srgb",
        has_exif: exif.has_exif,
        has_gps: exif.has_gps,
        has_icc,
        byte_length: bytes.len(),
    })
}

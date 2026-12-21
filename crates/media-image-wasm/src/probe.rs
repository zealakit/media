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
    #[serde(skip)]
    pub has_extra_metadata: bool,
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

fn probe_png(bytes: &[u8]) -> Result<(u32, u32, bool, bool, bool, bool), MediaWasmError> {
    if bytes.len() < 26 || &bytes[12..16] != b"IHDR" {
        return Err(MediaWasmError::corrupt_image("missing PNG IHDR chunk"));
    }
    let w = read_be_u32(bytes, 16).ok_or_else(|| MediaWasmError::corrupt_image("bad PNG width"))?;
    let h = read_be_u32(bytes, 20).ok_or_else(|| MediaWasmError::corrupt_image("bad PNG height"))?;
    let color_type = bytes[25];
    let has_alpha = color_type == 4 || color_type == 6;
    let mut has_icc = false;
    let mut has_exif = false;
    let mut has_extra_meta = false;
    let mut pos = 8usize;
    while pos + 12 <= bytes.len() {
        let Some(chunk_len) = read_be_u32(bytes, pos) else {
            break;
        };
        let chunk_type = &bytes[pos + 4..pos + 8];
        match chunk_type {
            b"iCCP" => has_icc = true,
            b"eXIf" => has_exif = true,
            b"tEXt" | b"iTXt" | b"zTXt" => has_extra_meta = true,
            b"IEND" => break,
            _ => {}
        }
        let Some(next_pos) = pos
            .checked_add(12)
            .and_then(|p| p.checked_add(chunk_len as usize))
        else {
            break;
        };
        if next_pos > bytes.len() {
            break;
        }
        pos = next_pos;
    }
    Ok((w, h, has_alpha, has_icc, has_exif, has_extra_meta))
}

fn probe_jpeg(bytes: &[u8]) -> Result<(u32, u32, ExifSummary, bool, bool), MediaWasmError> {
    let mut pos = 2usize;
    let mut dims: Option<(u32, u32)> = None;
    let mut exif = ExifSummary::default();
    let mut has_icc = false;
    let mut has_extra_meta = false;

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
                let next_dims = (u32::from(w), u32::from(h));
                if let Some(prev) = dims {
                    if prev != next_dims {
                        return Err(MediaWasmError::corrupt_image("conflicting JPEG SOF dimensions"));
                    }
                }
                dims = Some(next_dims);
            }
        } else if marker == 0xE1 && payload.starts_with(b"Exif\0\0") {
            let parsed = parse_exif_summary(&payload[6..]);
            exif.has_exif |= parsed.has_exif;
            exif.has_gps |= parsed.has_gps;
            if exif.orientation == 1 && parsed.orientation != 1 {
                exif.orientation = parsed.orientation;
            }
        } else if marker == 0xE1 && payload.starts_with(b"http://ns.adobe.com/xap/1.0/\0") {
            has_extra_meta = true;
        } else if marker == 0xE2 && payload.starts_with(b"ICC_PROFILE\0") {
            has_icc = true;
        } else if (marker == 0xED && payload.starts_with(b"Photoshop 3.0\0")) || marker == 0xFE {
            has_extra_meta = true;
        }
        pos = payload_end;
    }

    let (w, h) = dims.ok_or_else(|| MediaWasmError::corrupt_image("missing JPEG SOF dimensions"))?;
    Ok((w, h, exif, has_icc, has_extra_meta))
}

fn probe_webp(bytes: &[u8]) -> Result<(u32, u32, bool, bool, bool, bool), MediaWasmError> {
    if bytes.len() < 30 {
        return Err(MediaWasmError::corrupt_image("truncated WebP header"));
    }
    let chunk = &bytes[12..16];
    if chunk == b"VP8X" {
        let flags = bytes[20];
        let w = read_le_u24_plus1(bytes, 24).ok_or_else(|| MediaWasmError::corrupt_image("bad VP8X width"))?;
        let h = read_le_u24_plus1(bytes, 27).ok_or_else(|| MediaWasmError::corrupt_image("bad VP8X height"))?;
        let has_alpha = (flags & 0x10) != 0;
        let has_icc = (flags & 0x20) != 0;
        let has_exif = (flags & 0x08) != 0;
        let has_xmp = (flags & 0x04) != 0;
        return Ok((w, h, has_alpha, has_icc, has_exif, has_xmp));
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
        return Ok((w, h, has_alpha, false, false, false));
    }
    if chunk == b"VP8 " {
        let w = u32::from(u16::from_le_bytes([bytes[26], bytes[27]]) & 0x3FFF);
        let h = u32::from(u16::from_le_bytes([bytes[28], bytes[29]]) & 0x3FFF);
        return Ok((w, h, false, false, false, false));
    }
    Err(MediaWasmError::corrupt_image("unrecognized WebP chunk"))
}

fn iter_bmff_boxes<'a>(
    data: &'a [u8],
    mut f: impl FnMut([u8; 4], &'a [u8]) -> Result<bool, MediaWasmError>,
) -> Result<(), MediaWasmError> {
    let mut pos = 0usize;
    while pos + 8 <= data.len() {
        let size32 = u32::from_be_bytes([data[pos], data[pos + 1], data[pos + 2], data[pos + 3]]);
        let box_type = [data[pos + 4], data[pos + 5], data[pos + 6], data[pos + 7]];
        let (header_len, total_len) = if size32 == 1 {
            if pos + 16 > data.len() {
                return Err(MediaWasmError::corrupt_image("truncated ISO-BMFF largesize box"));
            }
            let size64 = u64::from_be_bytes([
                data[pos + 8],
                data[pos + 9],
                data[pos + 10],
                data[pos + 11],
                data[pos + 12],
                data[pos + 13],
                data[pos + 14],
                data[pos + 15],
            ]);
            let total = usize::try_from(size64)
                .map_err(|_| MediaWasmError::corrupt_image("ISO-BMFF box size overflow"))?;
            if total < 16 {
                return Err(MediaWasmError::corrupt_image("invalid ISO-BMFF largesize box"));
            }
            (16usize, total)
        } else if size32 == 0 {
            (8usize, data.len() - pos)
        } else {
            let total = size32 as usize;
            if total < 8 {
                return Err(MediaWasmError::corrupt_image("invalid ISO-BMFF box size"));
            }
            (8usize, total)
        };
        let end = pos
            .checked_add(total_len)
            .ok_or_else(|| MediaWasmError::corrupt_image("ISO-BMFF box offset overflow"))?;
        if end > data.len() {
            return Err(MediaWasmError::corrupt_image("truncated ISO-BMFF box"));
        }
        let payload = &data[pos + header_len..end];
        if !f(box_type, payload)? {
            break;
        }
        pos = end;
    }
    Ok(())
}

fn probe_avif(bytes: &[u8]) -> Result<(u32, u32), MediaWasmError> {
    let mut found: Option<(u32, u32)> = None;
    iter_bmff_boxes(bytes, |box_type, payload| {
        if &box_type == b"meta" && payload.len() >= 4 {
            // `meta` is a FullBox (4-byte version+flags before child boxes).
            let meta_children = &payload[4..];
            iter_bmff_boxes(meta_children, |child_type, child_payload| {
                if &child_type == b"iprp" {
                    iter_bmff_boxes(child_payload, |iprp_type, iprp_payload| {
                        if &iprp_type == b"ipco" {
                            iter_bmff_boxes(iprp_payload, |prop_type, prop_payload| {
                                if &prop_type == b"ispe" && prop_payload.len() >= 12 {
                                    let w = read_be_u32(prop_payload, 4).unwrap_or(0);
                                    let h = read_be_u32(prop_payload, 8).unwrap_or(0);
                                    if w > 0 && h > 0 {
                                        found = Some((w, h));
                                        return Ok(false);
                                    }
                                }
                                Ok(true)
                            })?;
                        }
                        Ok(found.is_none())
                    })?;
                }
                Ok(found.is_none())
            })?;
        }
        Ok(found.is_none())
    })?;
    found.ok_or_else(|| MediaWasmError::corrupt_image("missing AVIF ispe dimensions"))
}

pub fn effective_limits(limits: &LimitsOpts) -> (usize, u32, u64) {
    let max_bytes = limits
        .max_input_bytes
        .unwrap_or(IMAGE_MAX_BYTES)
        .min(IMAGE_MAX_BYTES);
    let max_dim = limits
        .max_dimension
        .unwrap_or(IMAGE_MAX_DIM)
        .min(IMAGE_MAX_DIM);
    let max_pixels = limits
        .max_pixels
        .unwrap_or(IMAGE_MAX_PIXELS)
        .min(IMAGE_MAX_PIXELS);
    (max_bytes, max_dim, max_pixels)
}

pub fn probe_header(bytes: &[u8], limits: &LimitsOpts) -> Result<ProbeMeta, MediaWasmError> {
    let (max_bytes, max_dim, max_pixels) = effective_limits(limits);
    if bytes.len() > max_bytes {
        return Err(MediaWasmError::input_too_large(bytes.len() as u64, max_bytes as u64));
    }
    let container = sniff_format(bytes)?;
    let (format, mime_type, width, height, exif, has_alpha, has_icc, has_extra_metadata) = match container {
        MediaContainer::Png => {
            let (w, h, alpha, icc, has_exif, extra) = probe_png(bytes)?;
            let ex = ExifSummary {
                has_exif,
                ..ExifSummary::default()
            };
            ("png", "image/png", w, h, ex, alpha, icc, extra)
        }
        MediaContainer::Jpeg => {
            let (w, h, ex, icc, extra) = probe_jpeg(bytes)?;
            ("jpeg", "image/jpeg", w, h, ex, false, icc, extra)
        }
        MediaContainer::WebP => {
            let (w, h, alpha, icc, has_exif, has_xmp) = probe_webp(bytes)?;
            let ex = ExifSummary {
                has_exif,
                ..ExifSummary::default()
            };
            ("webp", "image/webp", w, h, ex, alpha, icc, has_xmp)
        }
        MediaContainer::Avif => {
            let (w, h) = probe_avif(bytes)?;
            ("avif", "image/avif", w, h, ExifSummary::default(), true, false, false)
        }
        _ => return Err(MediaWasmError::unsupported_format("container is not an image")),
    };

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
        has_extra_metadata,
        byte_length: bytes.len(),
    })
}

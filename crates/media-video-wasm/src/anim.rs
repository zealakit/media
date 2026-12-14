use std::io::Cursor;

use image_webp::{ColorType, WebPEncoder};
use zealakit_media_common::error::MediaWasmError;
use serde::Deserialize;
use serde_json::json;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportAnimOpts {
    pub format: Option<String>,
    pub fps: Option<f64>,
    pub delay_ms: Option<u32>,
    pub max_bytes: Option<usize>,
}

fn lzw_encode_gif(indices: &[u8], min_code_size: u8) -> Vec<u8> {
    let mut out = Vec::new();
    out.push(min_code_size);
    let clear_code = 1u16 << min_code_size;
    let eoi_code = clear_code + 1;
    let code_bits = min_code_size + 1;

    let mut bit_buf = 0u32;
    let mut bit_count = 0u8;
    let mut sub_block = Vec::with_capacity(255);

    let flush_sub = |sub: &mut Vec<u8>, dst: &mut Vec<u8>| {
        if !sub.is_empty() {
            dst.push(sub.len() as u8);
            dst.extend_from_slice(sub);
            sub.clear();
        }
    };
    let mut emit = |code: u16, bits: u8, sub: &mut Vec<u8>, dst: &mut Vec<u8>| {
        bit_buf |= u32::from(code) << bit_count;
        bit_count += bits;
        while bit_count >= 8 {
            sub.push((bit_buf & 0xFF) as u8);
            if sub.len() == 255 {
                flush_sub(sub, dst);
            }
            bit_buf >>= 8;
            bit_count -= 8;
        }
    };

    emit(clear_code, code_bits, &mut sub_block, &mut out);
    for (i, &px) in indices.iter().enumerate() {
        emit(u16::from(px), code_bits, &mut sub_block, &mut out);
        if (i + 1) % 120 == 0 {
            emit(clear_code, code_bits, &mut sub_block, &mut out);
        }
    }
    emit(eoi_code, code_bits, &mut sub_block, &mut out);
    if bit_count > 0 {
        sub_block.push((bit_buf & 0xFF) as u8);
    }
    flush_sub(&mut sub_block, &mut out);
    out.push(0x00);
    out
}

fn encode_gif89a(frames: &[&[u8]], w: u16, h: u16, delay_cs: u16) -> Vec<u8> {
    let mut out = Vec::new();
    out.extend_from_slice(b"GIF89a");
    out.extend_from_slice(&w.to_le_bytes());
    out.extend_from_slice(&h.to_le_bytes());
    // Global color table flag (1) | color res (7) | sort (0) | size of GCT (7 => 256 colors)
    out.push(0xF7);
    out.push(0x00);
    out.push(0x00);

    // 256-entry 6x6x6 RGB cube + padding
    for i in 0..256u16 {
        if i < 216 {
            let r = ((i / 36) * 51) as u8;
            let g = (((i / 6) % 6) * 51) as u8;
            let b = ((i % 6) * 51) as u8;
            out.extend_from_slice(&[r, g, b]);
        } else {
            out.extend_from_slice(&[0, 0, 0]);
        }
    }

    // Netscape 2.0 looping extension
    out.extend_from_slice(&[0x21, 0xFF, 0x0B]);
    out.extend_from_slice(b"NETSCAPE2.0");
    out.extend_from_slice(&[0x03, 0x01, 0x00, 0x00, 0x00]);

    for frame in frames {
        out.extend_from_slice(&[0x21, 0xF9, 0x04, 0x04]);
        out.extend_from_slice(&delay_cs.to_le_bytes());
        out.extend_from_slice(&[0x00, 0x00]);
        out.push(0x2C);
        out.extend_from_slice(&[0, 0, 0, 0]);
        out.extend_from_slice(&w.to_le_bytes());
        out.extend_from_slice(&h.to_le_bytes());
        out.push(0x00);

        let mut indices = Vec::with_capacity(usize::from(w) * usize::from(h));
        for px in frame.as_chunks::<4>().0 {
            let r = (u16::from(px[0]) * 5 / 255).min(5);
            let g = (u16::from(px[1]) * 5 / 255).min(5);
            let b = (u16::from(px[2]) * 5 / 255).min(5);
            indices.push((r * 36 + g * 6 + b) as u8);
        }
        out.extend_from_slice(&lzw_encode_gif(&indices, 8));
    }
    out.push(0x3B);
    out
}

fn push_chunk(dst: &mut Vec<u8>, tag: &[u8; 4], payload: &[u8]) {
    dst.extend_from_slice(tag);
    dst.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    dst.extend_from_slice(payload);
    if !payload.len().is_multiple_of(2) {
        dst.push(0);
    }
}

fn encode_animated_webp(frames: &[&[u8]], w: u32, h: u32, delay_ms: u32) -> Result<Vec<u8>, MediaWasmError> {
    let mut body = Vec::new();
    body.extend_from_slice(b"WEBP");

    // VP8X: flags (ANIM=0x02 | ALPHA=0x10)
    let mut vp8x = [0u8; 10];
    vp8x[0] = 0x12;
    let wm1 = w.saturating_sub(1);
    let hm1 = h.saturating_sub(1);
    vp8x[4..7].copy_from_slice(&wm1.to_le_bytes()[..3]);
    vp8x[7..10].copy_from_slice(&hm1.to_le_bytes()[..3]);
    push_chunk(&mut body, b"VP8X", &vp8x);

    // ANIM: bg color (4) + loop count (2)
    push_chunk(&mut body, b"ANIM", &[255, 255, 255, 255, 0, 0]);

    for frame in frames {
        let mut single = Vec::new();
        WebPEncoder::new(Cursor::new(&mut single))
            .encode(frame, w, h, ColorType::Rgba8)
            .map_err(|e| MediaWasmError::corrupt_image(&format!("webp frame encode: {e}")))?;
        // Single RIFF WEBP container starts with 12-byte header; inner chunk follows
        let inner = if single.len() > 12 { &single[12..] } else { &single[..] };
        let mut anmf = Vec::with_capacity(16 + inner.len());
        anmf.extend_from_slice(&[0, 0, 0, 0, 0, 0]); // x=0, y=0
        anmf.extend_from_slice(&wm1.to_le_bytes()[..3]);
        anmf.extend_from_slice(&hm1.to_le_bytes()[..3]);
        anmf.extend_from_slice(&delay_ms.to_le_bytes()[..3]);
        anmf.push(0x02); // dispose to bg
        anmf.extend_from_slice(inner);
        push_chunk(&mut body, b"ANMF", &anmf);
    }

    let mut riff = Vec::with_capacity(8 + body.len());
    riff.extend_from_slice(b"RIFF");
    riff.extend_from_slice(&(body.len() as u32).to_le_bytes());
    riff.extend_from_slice(&body);
    Ok(riff)
}

pub fn export_animation_from_rgba(
    packed_rgba: &[u8],
    width: u32,
    height: u32,
    opts: &ExportAnimOpts,
) -> Result<(Vec<u8>, Vec<u8>), MediaWasmError> {
    let max_dim = zealakit_media_common::VIDEO_MAX_DIM;
    let max_pixels = zealakit_media_common::IMAGE_MAX_PIXELS;
    let total_pixels = u64::from(width).saturating_mul(u64::from(height));
    if width == 0 || height == 0 || width > max_dim || height > max_dim || total_pixels > max_pixels {
        return Err(MediaWasmError::dimensions_exceeded(width, height, max_dim, max_pixels));
    }
    let frame_len = usize::try_from(
        u64::from(width)
            .checked_mul(u64::from(height))
            .and_then(|p| p.checked_mul(4))
            .ok_or_else(|| MediaWasmError::dimensions_exceeded(width, height, u32::MAX, u64::MAX))?,
    )
    .map_err(|_| MediaWasmError::dimensions_exceeded(width, height, u32::MAX, u64::MAX))?;
    if frame_len == 0 || packed_rgba.is_empty() || !packed_rgba.len().is_multiple_of(frame_len) {
        return Err(MediaWasmError::corrupt_image("invalid packed RGBA frame buffer"));
    }
    let frames: Vec<&[u8]> = packed_rgba.chunks_exact(frame_len).collect();
    let fps = opts.fps.unwrap_or(10.0).clamp(1.0, 60.0);
    let delay_ms = opts.delay_ms.unwrap_or((1000.0 / fps).round() as u32).max(10);
    let fmt = opts.format.as_deref().unwrap_or("webp");

    let (out, mime) = match fmt {
        "gif" => {
            let w16 = u16::try_from(width).unwrap_or(u16::MAX);
            let h16 = u16::try_from(height).unwrap_or(u16::MAX);
            let delay_cs = (delay_ms / 10).max(2) as u16;
            (encode_gif89a(&frames, w16, h16, delay_cs), "image/gif")
        }
        _ => (encode_animated_webp(&frames, width, height, delay_ms)?, "image/webp"),
    };

    if let Some(max_b) = opts.max_bytes {
        if out.len() > max_b {
            return Err(MediaWasmError::animation_budget_exceeded(&format!(
                "output {} bytes exceeds maxBytes {}",
                out.len(),
                max_b
            )));
        }
    }

    let meta = serde_json::to_vec(&json!({
        "format": if fmt == "gif" { "gif" } else { "webp" },
        "mimeType": mime,
        "width": width,
        "height": height,
        "frameCount": frames.len(),
        "byteLength": out.len(),
    }))
    .unwrap_or_default();
    Ok((out, meta))
}

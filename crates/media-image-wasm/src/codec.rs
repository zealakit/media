use image_webp::{ColorType as WebpColorType, WebPDecoder, WebPEncoder};
use jpeg_encoder::{ColorType as JpegColorType, Encoder as JpegEncoder};
use zealakit_media_common::error::MediaWasmError;
use std::io::Cursor;
use zune_jpeg::zune_core::bytestream::ZCursor;
use zune_jpeg::zune_core::colorspace::ColorSpace;
use zune_jpeg::zune_core::options::DecoderOptions;
use zune_jpeg::JpegDecoder;

pub struct DecodedRgba {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

pub fn checked_pixel_bytes(width: u32, height: u32, channels: usize) -> Result<usize, MediaWasmError> {
    let pixels = u64::from(width)
        .checked_mul(u64::from(height))
        .ok_or_else(|| MediaWasmError::dimensions_exceeded(width, height, u32::MAX, u64::MAX))?;
    let bytes = pixels
        .checked_mul(channels as u64)
        .ok_or_else(|| MediaWasmError::dimensions_exceeded(width, height, u32::MAX, u64::MAX))?;
    usize::try_from(bytes)
        .map_err(|_| MediaWasmError::dimensions_exceeded(width, height, u32::MAX, u64::MAX))
}

pub fn decode_image_rgba(bytes: &[u8], format: &str) -> Result<DecodedRgba, MediaWasmError> {
    decode_image_rgba_with_limits(
        bytes,
        format,
        zealakit_media_common::IMAGE_MAX_DIM,
        zealakit_media_common::IMAGE_MAX_PIXELS,
    )
}

pub fn decode_image_rgba_with_limits(
    bytes: &[u8],
    format: &str,
    max_dim: u32,
    max_pixels: u64,
) -> Result<DecodedRgba, MediaWasmError> {
    let clamped_dim = max_dim.min(zealakit_media_common::IMAGE_MAX_DIM);
    let clamped_pixels = max_pixels.min(zealakit_media_common::IMAGE_MAX_PIXELS);
    match format {
        "png" => decode_png(bytes, clamped_dim, clamped_pixels),
        "jpeg" => decode_jpeg(bytes, clamped_dim, clamped_pixels),
        "webp" => decode_webp(bytes, clamped_dim, clamped_pixels),
        _ => Err(MediaWasmError::unsupported_format("decode format unsupported in core wasm")),
    }
}

fn check_decoded_dims(
    width: u32,
    height: u32,
    max_dim: u32,
    max_pixels: u64,
) -> Result<(), MediaWasmError> {
    let pixels = u64::from(width).saturating_mul(u64::from(height));
    if width == 0 || height == 0 || width > max_dim || height > max_dim || pixels > max_pixels {
        return Err(MediaWasmError::dimensions_exceeded(
            width,
            height,
            max_dim,
            max_pixels,
        ));
    }
    Ok(())
}

fn decode_png(bytes: &[u8], max_dim: u32, max_pixels: u64) -> Result<DecodedRgba, MediaWasmError> {
    let max_rgba = usize::try_from(max_pixels)
        .unwrap_or(usize::MAX / 4)
        .saturating_mul(4);
    let png_limits = png::Limits {
        bytes: max_rgba.saturating_add(16 * 1024 * 1024),
    };
    let mut decoder = png::Decoder::new_with_limits(Cursor::new(bytes), png_limits);
    decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    let mut reader = decoder
        .read_info()
        .map_err(|_| MediaWasmError::corrupt_image("PNG header error"))?;
    let (info_w, info_h) = {
        let info = reader.info();
        (info.width, info.height)
    };
    check_decoded_dims(info_w, info_h, max_dim, max_pixels)?;
    let buf_size = reader
        .output_buffer_size()
        .ok_or_else(|| MediaWasmError::corrupt_image("PNG output buffer size overflow"))?;
    if buf_size > max_rgba {
        return Err(MediaWasmError::dimensions_exceeded(
            info_w,
            info_h,
            max_dim,
            max_pixels,
        ));
    }
    let mut buf = vec![0u8; buf_size];
    let info = reader
        .next_frame(&mut buf)
        .map_err(|_| MediaWasmError::corrupt_image("PNG frame error"))?;
    let out_len = info.buffer_size();
    let (w, h, ct) = (info.width, info.height, info.color_type);
    let rgba = match ct {
        png::ColorType::Rgba => {
            buf.truncate(out_len);
            buf
        }
        png::ColorType::Rgb => {
            let raw = &buf[..out_len];
            let cap = checked_pixel_bytes(w, h, 4)?;
            let mut out = Vec::with_capacity(cap);
            for chunk in raw.as_chunks::<3>().0 {
                out.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 255]);
            }
            out
        }
        png::ColorType::Grayscale => {
            let raw = &buf[..out_len];
            let cap = checked_pixel_bytes(w, h, 4)?;
            let mut out = Vec::with_capacity(cap);
            for &g in raw {
                out.extend_from_slice(&[g, g, g, 255]);
            }
            out
        }
        png::ColorType::GrayscaleAlpha => {
            let raw = &buf[..out_len];
            let cap = checked_pixel_bytes(w, h, 4)?;
            let mut out = Vec::with_capacity(cap);
            for chunk in raw.as_chunks::<2>().0 {
                out.extend_from_slice(&[chunk[0], chunk[0], chunk[0], chunk[1]]);
            }
            out
        }
        png::ColorType::Indexed => {
            return Err(MediaWasmError::corrupt_image("unexpanded indexed PNG"));
        }
    };
    Ok(DecodedRgba {
        width: w,
        height: h,
        rgba,
    })
}

fn decode_jpeg(bytes: &[u8], max_dim: u32, max_pixels: u64) -> Result<DecodedRgba, MediaWasmError> {
    let opts = DecoderOptions::default()
        .jpeg_set_out_colorspace(ColorSpace::RGBA)
        .set_max_width(max_dim as usize)
        .set_max_height(max_dim as usize);
    let mut decoder = JpegDecoder::new_with_options(ZCursor::new(bytes), opts);
    decoder
        .decode_headers()
        .map_err(|_| MediaWasmError::corrupt_image("JPEG header decode error"))?;
    let info = decoder
        .info()
        .ok_or_else(|| MediaWasmError::corrupt_image("missing JPEG info after header decode"))?;
    let w = u32::from(info.width);
    let h = u32::from(info.height);
    check_decoded_dims(w, h, max_dim, max_pixels)?;
    let _ = checked_pixel_bytes(w, h, 4)?;
    let rgba = decoder
        .decode()
        .map_err(|_| MediaWasmError::corrupt_image("JPEG decode error"))?;
    Ok(DecodedRgba {
        width: w,
        height: h,
        rgba,
    })
}

fn decode_webp(bytes: &[u8], max_dim: u32, max_pixels: u64) -> Result<DecodedRgba, MediaWasmError> {
    let mut decoder = WebPDecoder::new(Cursor::new(bytes))
        .map_err(|_| MediaWasmError::corrupt_image("WebP decode error"))?;
    let (width, height) = decoder.dimensions();
    check_decoded_dims(width, height, max_dim, max_pixels)?;
    let has_alpha = decoder.has_alpha();
    let expected = if has_alpha {
        checked_pixel_bytes(width, height, 4)?
    } else {
        checked_pixel_bytes(width, height, 3)?
    };
    let mut raw = vec![0u8; expected];
    decoder
        .read_image(&mut raw)
        .map_err(|_| MediaWasmError::corrupt_image("WebP read error"))?;
    let rgba = if has_alpha {
        raw
    } else {
        let cap = checked_pixel_bytes(width, height, 4)?;
        let mut out = Vec::with_capacity(cap);
        for chunk in raw.as_chunks::<3>().0 {
            out.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 255]);
        }
        out
    };
    Ok(DecodedRgba { width, height, rgba })
}

pub fn encode_image_rgba(
    rgba: &[u8],
    width: u32,
    height: u32,
    format: &str,
    quality: u8,
    background: [u8; 4],
) -> Result<(Vec<u8>, &'static str), MediaWasmError> {
    match format {
        "png" => {
            let mut out = Vec::new();
            {
                let mut enc = png::Encoder::new(&mut out, width, height);
                enc.set_color(png::ColorType::Rgba);
                enc.set_depth(png::BitDepth::Eight);
                let mut writer = enc
                    .write_header()
                    .map_err(|_| MediaWasmError::corrupt_image("PNG encode header"))?;
                writer
                    .write_image_data(rgba)
                    .map_err(|_| MediaWasmError::corrupt_image("PNG encode data"))?;
            }
            Ok((out, "image/png"))
        }
        "jpeg" => {
            let jpeg_w = u16::try_from(width)
                .map_err(|_| MediaWasmError::dimensions_exceeded(width, height, u32::from(u16::MAX), u64::MAX))?;
            let jpeg_h = u16::try_from(height)
                .map_err(|_| MediaWasmError::dimensions_exceeded(width, height, u32::from(u16::MAX), u64::MAX))?;
            let rgb_cap = checked_pixel_bytes(width, height, 3)?;
            let mut rgb = Vec::with_capacity(rgb_cap);
            let bg_r = f32::from(background[0]);
            let bg_g = f32::from(background[1]);
            let bg_b = f32::from(background[2]);
            for px in rgba.as_chunks::<4>().0 {
                let a = f32::from(px[3]) / 255.0;
                let inv = 1.0 - a;
                rgb.push((f32::from(px[0]) * a + bg_r * inv).round().clamp(0.0, 255.0) as u8);
                rgb.push((f32::from(px[1]) * a + bg_g * inv).round().clamp(0.0, 255.0) as u8);
                rgb.push((f32::from(px[2]) * a + bg_b * inv).round().clamp(0.0, 255.0) as u8);
            }
            let mut out = Vec::new();
            let enc = JpegEncoder::new(&mut out, quality.clamp(1, 100));
            enc.encode(&rgb, jpeg_w, jpeg_h, JpegColorType::Rgb)
                .map_err(|_| MediaWasmError::corrupt_image("JPEG encode error"))?;
            Ok((out, "image/jpeg"))
        }
        "webp" => {
            let mut out = Vec::new();
            let enc = WebPEncoder::new(&mut out);
            enc.encode(rgba, width, height, WebpColorType::Rgba8)
                .map_err(|_| MediaWasmError::corrupt_image("WebP encode error"))?;
            Ok((out, "image/webp"))
        }
        _ => Err(MediaWasmError::unsupported_format("unknown encode format")),
    }
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn checked_pixel_bytes_rejects_u32_and_u64_overflow() {
        let large = checked_pixel_bytes(u32::MAX, 2, 4);
        if usize::BITS == 32 {
            let err = large.expect_err("must reject 32-bit usize overflow");
            assert_eq!(err.code, "MD2001_DIMENSIONS_EXCEEDED");
        } else {
            // On 64-bit targets, must not wrap around in u32 arithmetic.
            assert_eq!(large.expect("fits in 64-bit usize"), (u32::MAX as usize) * 8);
        }

        let err2 = checked_pixel_bytes(u32::MAX, u32::MAX, 4).expect_err("must reject u64 overflow");
        assert_eq!(err2.code, "MD2001_DIMENSIONS_EXCEEDED");

        let ok = checked_pixel_bytes(1024, 1024, 4).expect("1024x1024x4 fits");
        assert_eq!(ok, 1024 * 1024 * 4);
    }
}

use fast_image_resize::images::TypedImage;
use fast_image_resize::pixels::U8x4;
use fast_image_resize::{FilterType, ResizeAlg, ResizeOptions as FirOptions, Resizer};
use zealakit_media_common::error::MediaWasmError;
use serde::Deserialize;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CropOpts {
    pub unit: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResizeOpts {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fit: Option<String>,
    pub filter: Option<String>,
    pub without_enlargement: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatermarkOpts {
    pub anchor: Option<String>,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub unit: Option<String>,
    pub scale: Option<f64>,
    pub opacity: Option<f64>,
    pub margin_px: Option<f64>,
}

pub fn apply_orientation(rgba: &[u8], w: u32, h: u32, orientation: u8) -> (u32, u32, Vec<u8>) {
    if orientation <= 1 || orientation > 8 {
        return (w, h, rgba.to_vec());
    }
    let (dst_w, dst_h) = if matches!(orientation, 5..=8) { (h, w) } else { (w, h) };
    let mut out = vec![0u8; (dst_w as usize) * (dst_h as usize) * 4];
    for sy in 0..h {
        for sx in 0..w {
            let (dx, dy) = match orientation {
                2 => (w - 1 - sx, sy),
                3 => (w - 1 - sx, h - 1 - sy),
                4 => (sx, h - 1 - sy),
                5 => (sy, sx),
                6 => (h - 1 - sy, sx),
                7 => (h - 1 - sy, w - 1 - sx),
                8 => (sy, w - 1 - sx),
                _ => (sx, sy),
            };
            let s_idx = ((sy * w + sx) * 4) as usize;
            let d_idx = ((dy * dst_w + dx) * 4) as usize;
            out[d_idx..d_idx + 4].copy_from_slice(&rgba[s_idx..s_idx + 4]);
        }
    }
    (dst_w, dst_h, out)
}

pub fn apply_crop(rgba: &[u8], w: u32, h: u32, crop: &CropOpts) -> Result<(u32, u32, Vec<u8>), MediaWasmError> {
    let is_norm = crop.unit.as_deref() == Some("normalized");
    if !crop.x.is_finite()
        || !crop.y.is_finite()
        || !crop.width.is_finite()
        || !crop.height.is_finite()
    {
        return Err(MediaWasmError::invalid_crop_rect(
            "crop rectangle contains non-finite values",
        ));
    }
    let (fx, fy, fw, fh) = if is_norm {
        (
            (crop.x * f64::from(w)).round(),
            (crop.y * f64::from(h)).round(),
            (crop.width * f64::from(w)).round(),
            (crop.height * f64::from(h)).round(),
        )
    } else {
        (
            crop.x.round(),
            crop.y.round(),
            crop.width.round(),
            crop.height.round(),
        )
    };
    if !fx.is_finite()
        || !fy.is_finite()
        || !fw.is_finite()
        || !fh.is_finite()
        || fx < 0.0
        || fy < 0.0
        || fw <= 0.0
        || fh <= 0.0
        || fx > f64::from(w)
        || fy > f64::from(h)
        || fw > f64::from(w)
        || fh > f64::from(h)
    {
        return Err(MediaWasmError::invalid_crop_rect("crop rectangle out of image bounds"));
    }
    let ux = fx as u32;
    let uy = fy as u32;
    let uw = fw as u32;
    let uh = fh as u32;
    let x_end = ux
        .checked_add(uw)
        .ok_or_else(|| MediaWasmError::invalid_crop_rect("crop rectangle width overflow"))?;
    let y_end = uy
        .checked_add(uh)
        .ok_or_else(|| MediaWasmError::invalid_crop_rect("crop rectangle height overflow"))?;
    if x_end > w || y_end > h {
        return Err(MediaWasmError::invalid_crop_rect("crop rectangle out of image bounds"));
    }
    let out_bytes = (uw as usize)
        .checked_mul(uh as usize)
        .and_then(|px| px.checked_mul(4))
        .ok_or_else(|| MediaWasmError::invalid_crop_rect("crop buffer size overflow"))?;
    let mut out = vec![0u8; out_bytes];
    for row in 0..uh {
        let src_start = (((uy + row) * w + ux) * 4) as usize;
        let dst_start = (row * uw * 4) as usize;
        let row_bytes = (uw * 4) as usize;
        out[dst_start..dst_start + row_bytes].copy_from_slice(&rgba[src_start..src_start + row_bytes]);
    }
    Ok((uw, uh, out))
}

pub fn apply_resize(rgba: Vec<u8>, w: u32, h: u32, opts: &ResizeOpts) -> Result<(u32, u32, Vec<u8>), MediaWasmError> {
    let fit = opts.fit.as_deref().unwrap_or("inside");
    let (mut tw, mut th) = match (opts.width, opts.height) {
        (None, None) => return Ok((w, h, rgba)),
        (Some(rw), None) => {
            let rh = ((f64::from(h) * f64::from(rw)) / f64::from(w)).round().max(1.0) as u32;
            (rw.max(1), rh)
        }
        (None, Some(rh)) => {
            let rw = ((f64::from(w) * f64::from(rh)) / f64::from(h)).round().max(1.0) as u32;
            (rw, rh.max(1))
        }
        (Some(rw), Some(rh)) => match fit {
            "inside" | "contain" => {
                let scale = (f64::from(rw) / f64::from(w)).min(f64::from(rh) / f64::from(h));
                (
                    (f64::from(w) * scale).round().max(1.0) as u32,
                    (f64::from(h) * scale).round().max(1.0) as u32,
                )
            }
            _ => (rw.max(1), rh.max(1)),
        },
    };
    if opts.without_enlargement.unwrap_or(false) {
        if tw >= w && th >= h {
            return Ok((w, h, rgba));
        }
        if tw > w || th > h {
            if fit == "inside" || fit == "contain" {
                let clamp_scale = (f64::from(w) / f64::from(tw)).min(f64::from(h) / f64::from(th));
                tw = ((f64::from(tw) * clamp_scale).floor().max(1.0) as u32).min(w);
                th = ((f64::from(th) * clamp_scale).floor().max(1.0) as u32).min(h);
            } else {
                tw = tw.min(w);
                th = th.min(h);
            }
            if tw == w && th == h {
                return Ok((w, h, rgba));
            }
        }
    }
    if tw > zealakit_media_common::IMAGE_MAX_DIM
        || th > zealakit_media_common::IMAGE_MAX_DIM
        || u64::from(tw) * u64::from(th) > zealakit_media_common::IMAGE_MAX_PIXELS
    {
        return Err(MediaWasmError::dimensions_exceeded(
            tw,
            th,
            zealakit_media_common::IMAGE_MAX_DIM,
            zealakit_media_common::IMAGE_MAX_PIXELS,
        ));
    }
    let filter = match opts.filter.as_deref() {
        Some("bilinear") => FilterType::Bilinear,
        Some("catmullRom") => FilterType::CatmullRom,
        _ => FilterType::Lanczos3,
    };
    let mut pixels: Vec<U8x4> = Vec::with_capacity((w as usize) * (h as usize));
    for c in rgba.as_chunks::<4>().0 {
        pixels.push(U8x4::new([c[0], c[1], c[2], c[3]]));
    }
    let src_img = TypedImage::from_pixels(w, h, pixels)
        .map_err(|_| MediaWasmError::corrupt_image("resize src"))?;
    let mut dst_img = TypedImage::<U8x4>::new(tw, th);
    let mut resizer = Resizer::new();
    let fir_opts = FirOptions::new().resize_alg(ResizeAlg::Convolution(filter));
    resizer
        .resize_typed(&src_img, &mut dst_img, Some(&fir_opts))
        .map_err(|_| MediaWasmError::corrupt_image("resize exec"))?;
    let mut out = Vec::with_capacity((tw as usize) * (th as usize) * 4);
    for px in dst_img.pixels() {
        out.extend_from_slice(&px.0);
    }
    Ok((tw, th, out))
}

pub fn apply_flip(rgba: &[u8], w: u32, h: u32, horiz: bool, vert: bool) -> Vec<u8> {
    if !horiz && !vert {
        return rgba.to_vec();
    }
    let mut out = vec![0u8; rgba.len()];
    for y in 0..h {
        let sy = if vert { h - 1 - y } else { y };
        for x in 0..w {
            let sx = if horiz { w - 1 - x } else { x };
            let s = ((sy * w + sx) * 4) as usize;
            let d = ((y * w + x) * 4) as usize;
            out[d..d + 4].copy_from_slice(&rgba[s..s + 4]);
        }
    }
    out
}

pub fn apply_rotate(rgba: &[u8], w: u32, h: u32, degrees: f64) -> (u32, u32, Vec<u8>) {
    let norm = ((degrees % 360.0) + 360.0) % 360.0;
    if (norm - 90.0).abs() < 1e-4 {
        return apply_orientation(rgba, w, h, 6);
    }
    if (norm - 180.0).abs() < 1e-4 {
        return apply_orientation(rgba, w, h, 3);
    }
    if (norm - 270.0).abs() < 1e-4 {
        return apply_orientation(rgba, w, h, 8);
    }
    (w, h, rgba.to_vec())
}

pub fn apply_watermark(
    base: &mut [u8],
    bw: u32,
    bh: u32,
    overlay: &[u8],
    ow: u32,
    oh: u32,
    opts: &WatermarkOpts,
) {
    let opacity = opts.opacity.unwrap_or(1.0).clamp(0.0, 1.0);
    let margin = opts.margin_px.unwrap_or(16.0).round() as i64;
    let (ox, oy) = match opts.anchor.as_deref() {
        Some("top-left") => (margin, margin),
        Some("top-right") => (i64::from(bw) - i64::from(ow) - margin, margin),
        Some("bottom-left") => (margin, i64::from(bh) - i64::from(oh) - margin),
        Some("center") => ((i64::from(bw) - i64::from(ow)) / 2, (i64::from(bh) - i64::from(oh)) / 2),
        Some("bottom-right") | None => (i64::from(bw) - i64::from(ow) - margin, i64::from(bh) - i64::from(oh) - margin),
        _ => (
            opts.x.unwrap_or(0.0).round() as i64,
            opts.y.unwrap_or(0.0).round() as i64,
        ),
    };
    for y in 0..oh {
        let dy = oy + i64::from(y);
        if dy < 0 || dy >= i64::from(bh) {
            continue;
        }
        for x in 0..ow {
            let dx = ox + i64::from(x);
            if dx < 0 || dx >= i64::from(bw) {
                continue;
            }
            let s_idx = ((y * ow + x) * 4) as usize;
            let d_idx = ((dy as u32 * bw + dx as u32) * 4) as usize;
            let sa = (f64::from(overlay[s_idx + 3]) / 255.0) * opacity;
            let inv = 1.0 - sa;
            for c in 0..3 {
                let blended = f64::from(overlay[s_idx + c]) * sa + f64::from(base[d_idx + c]) * inv;
                base[d_idx + c] = blended.round().clamp(0.0, 255.0) as u8;
            }
            let da = sa + (f64::from(base[d_idx + 3]) / 255.0) * inv;
            base[d_idx + 3] = (da * 255.0).round().clamp(0.0, 255.0) as u8;
        }
    }
}

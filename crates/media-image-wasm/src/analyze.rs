use serde::{Deserialize, Serialize};
use zealakit_media_common::error::MediaWasmError;

use crate::codec::encode_image_rgba;
use crate::probe::{probe_header, LimitsOpts};
use crate::transform::{apply_orientation, apply_resize, ResizeOpts};

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageAnalysisOpts {
    pub palette_max_colors: Option<usize>,
    pub placeholder_kind: Option<String>,
    pub fingerprints: Option<bool>,
    pub limits: Option<LimitsOpts>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaletteColor {
    pub hex: String,
    pub rgb: [u8; 3],
    pub ratio: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImagePlaceholder {
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbhash_base64: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Vec<u8>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mime_type: Option<String>,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageFingerprints {
    pub dhash64: String,
    pub phash64: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageAnalysisResult {
    pub width: u32,
    pub height: u32,
    pub aspect_ratio: f64,
    pub palette: Vec<PaletteColor>,
    pub placeholder: ImagePlaceholder,
    pub fingerprints: ImageFingerprints,
}

fn format_hex(r: u8, g: u8, b: u8) -> String {
    format!("#{r:02x}{g:02x}{b:02x}")
}

fn downsample_rgba(rgba: &[u8], w: u32, h: u32, tw: u32, th: u32) -> Vec<u8> {
    let mut out = vec![0u8; (tw as usize) * (th as usize) * 4];
    for y in 0..th {
        let sy = ((y as u64 * h as u64) / th.max(1) as u64).min(h.saturating_sub(1) as u64) as u32;
        for x in 0..tw {
            let sx = ((x as u64 * w as u64) / tw.max(1) as u64).min(w.saturating_sub(1) as u64) as u32;
            let s_idx = ((sy * w + sx) * 4) as usize;
            let d_idx = ((y * tw + x) * 4) as usize;
            out[d_idx..d_idx + 4].copy_from_slice(&rgba[s_idx..s_idx + 4]);
        }
    }
    out
}

fn extract_palette(rgba: &[u8], w: u32, h: u32, max_colors: usize) -> Vec<PaletteColor> {
    let k = max_colors.clamp(1, 16);
    let sample_w = w.clamp(1, 64);
    let sample_h = h.clamp(1, 64);
    let sampled = downsample_rgba(rgba, w, h, sample_w, sample_h);

    // 4-bit-per-channel color histogram (4096 buckets)
    let mut counts = vec![0u32; 4096];
    let mut r_sum = vec![0u64; 4096];
    let mut g_sum = vec![0u64; 4096];
    let mut b_sum = vec![0u64; 4096];
    let mut total = 0u64;

    for px in sampled.as_chunks::<4>().0 {
        if px[3] < 16 {
            continue;
        }
        let bin = (((px[0] >> 4) as usize) << 8)
            | (((px[1] >> 4) as usize) << 4)
            | ((px[2] >> 4) as usize);
        counts[bin] += 1;
        r_sum[bin] += u64::from(px[0]);
        g_sum[bin] += u64::from(px[1]);
        b_sum[bin] += u64::from(px[2]);
        total += 1;
    }

    if total == 0 {
        return vec![PaletteColor {
            hex: "#000000".to_string(),
            rgb: [0, 0, 0],
            ratio: 1.0,
        }];
    }

    let mut buckets: Vec<(u32, [u8; 3])> = Vec::new();
    for (bin, &cnt) in counts.iter().enumerate() {
        if cnt == 0 {
            continue;
        }
        let c = u64::from(cnt);
        let rgb = [
            (r_sum[bin] / c) as u8,
            (g_sum[bin] / c) as u8,
            (b_sum[bin] / c) as u8,
        ];
        buckets.push((cnt, rgb));
    }
    buckets.sort_by_key(|a| core::cmp::Reverse(a.0));

    let mut chosen: Vec<(u32, [u8; 3])> = Vec::new();
    for (cnt, rgb) in buckets {
        // Merge very close colors to keep palette diverse
        if let Some(existing) = chosen.iter_mut().find(|(_, er)| {
            let dr = i32::from(er[0]) - i32::from(rgb[0]);
            let dg = i32::from(er[1]) - i32::from(rgb[1]);
            let db = i32::from(er[2]) - i32::from(rgb[2]);
            dr * dr + dg * dg + db * db < 900
        }) {
            existing.0 += cnt;
        } else if chosen.len() < k {
            chosen.push((cnt, rgb));
        } else if let Some(last) = chosen.last_mut() {
            last.0 += cnt;
        }
    }

    chosen.sort_by_key(|a| core::cmp::Reverse(a.0));
    chosen
        .into_iter()
        .map(|(cnt, rgb)| PaletteColor {
            hex: format_hex(rgb[0], rgb[1], rgb[2]),
            rgb,
            ratio: (f64::from(cnt) / total as f64 * 10_000.0).round() / 10_000.0,
        })
        .collect()
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[(n >> 18) & 63] as char);
        out.push(TABLE[(n >> 12) & 63] as char);
        out.push(if chunk.len() > 1 { TABLE[(n >> 6) & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[n & 63] as char } else { '=' });
    }
    out
}

fn compute_thumbhash_bytes(rgba: &[u8], w: u32, h: u32) -> Vec<u8> {
    let grid = downsample_rgba(rgba, w, h, 8, 8);
    let mut l_dc = 0.0f64;
    let mut p_dc = 0.0f64;
    let mut q_dc = 0.0f64;
    let mut a_dc = 0.0f64;
    for px in grid.as_chunks::<4>().0 {
        let r = f64::from(px[0]) / 255.0;
        let g = f64::from(px[1]) / 255.0;
        let b = f64::from(px[2]) / 255.0;
        let a = f64::from(px[3]) / 255.0;
        let l = (r + g + b) / 3.0;
        l_dc += l;
        p_dc += (r + g) * 0.5 - b;
        q_dc += r - g;
        a_dc += a;
    }
    let n = 64.0;
    let l_q = ((l_dc / n).clamp(0.0, 1.0) * 63.0).round() as u8;
    let p_q = (((p_dc / n + 1.0) * 0.5).clamp(0.0, 1.0) * 63.0).round() as u8;
    let q_q = (((q_dc / n + 1.0) * 0.5).clamp(0.0, 1.0) * 63.0).round() as u8;
    let is_landscape = w >= h;
    let ratio_q = if is_landscape {
        ((f64::from(h) / f64::from(w.max(1))) * 15.0).round() as u8
    } else {
        ((f64::from(w) / f64::from(h.max(1))) * 15.0).round() as u8
    };
    let has_alpha = (a_dc / n) < 0.99;

    let mut bytes = Vec::with_capacity(25);
    bytes.push((l_q & 0x3F) | ((p_q & 0x03) << 6));
    bytes.push(((p_q >> 2) & 0x0F) | ((q_q & 0x0F) << 4));
    bytes.push(((q_q >> 4) & 0x03) | (u8::from(has_alpha) << 2) | (u8::from(is_landscape) << 3) | ((ratio_q & 0x0F) << 4));
    // Compact 4x4 luminance AC residuals
    for y in 0..4u32 {
        for x in 0..4u32 {
            let idx = (((y * 2) * 8 + (x * 2)) * 4) as usize;
            let l = (u16::from(grid[idx]) + u16::from(grid[idx + 1]) + u16::from(grid[idx + 2])) / 3;
            bytes.push(l as u8);
        }
    }
    bytes
}

fn luma_grid(rgba: &[u8], w: u32, h: u32, gw: u32, gh: u32) -> Vec<f64> {
    let small = downsample_rgba(rgba, w, h, gw, gh);
    small
        .as_chunks::<4>()
        .0
        .iter()
        .map(|px| 0.299 * f64::from(px[0]) + 0.587 * f64::from(px[1]) + 0.114 * f64::from(px[2]))
        .collect()
}

fn compute_dhash64(rgba: &[u8], w: u32, h: u32) -> String {
    let luma = luma_grid(rgba, w, h, 9, 8);
    let mut bits = 0u64;
    let mut bit = 0u32;
    for y in 0..8usize {
        for x in 0..8usize {
            let left = luma[y * 9 + x];
            let right = luma[y * 9 + x + 1];
            if left > right {
                bits |= 1u64 << (63 - bit);
            }
            bit += 1;
        }
    }
    format!("{bits:016x}")
}

fn compute_phash64(rgba: &[u8], w: u32, h: u32) -> String {
    let n = 32usize;
    let luma = luma_grid(rgba, w, h, n as u32, n as u32);
    let mut vals = Vec::with_capacity(64);
    let pi = core::f64::consts::PI;
    for u in 0..8usize {
        for v in 0..8usize {
            let mut sum = 0.0f64;
            for x in 0..n {
                let cx = ((2 * x + 1) as f64 * (u as f64) * pi / (2.0 * n as f64)).cos();
                for y in 0..n {
                    let cy = ((2 * y + 1) as f64 * (v as f64) * pi / (2.0 * n as f64)).cos();
                    sum += luma[x * n + y] * cx * cy;
                }
            }
            vals.push(sum);
        }
    }
    let mut ac = vals[1..].to_vec();
    ac.sort_by(|a, b| a.total_cmp(b));
    let median = ac[ac.len() / 2];
    let mut bits = 0u64;
    for (i, &val) in vals.iter().enumerate() {
        if i > 0 && val > median {
            bits |= 1u64 << (63 - i);
        }
    }
    format!("{bits:016x}")
}

pub fn analyze_image(
    bytes: &[u8],
    opts: &ImageAnalysisOpts,
) -> Result<ImageAnalysisResult, MediaWasmError> {
    let default_limits = LimitsOpts::default();
    let limits = opts.limits.as_ref().unwrap_or(&default_limits);
    let (_, max_dim, max_pixels) = crate::probe::effective_limits(limits);
    let probe = probe_header(bytes, limits)?;
    let decoded =
        crate::codec::decode_image_rgba_with_limits(bytes, probe.format, max_dim, max_pixels)?;
    let (w, h, rgba) = apply_orientation(&decoded.rgba, decoded.width, decoded.height, probe.orientation);

    let palette = extract_palette(&rgba, w, h, opts.palette_max_colors.unwrap_or(5));
    let kind = opts.placeholder_kind.as_deref().unwrap_or("thumbhash");

    let thumbhash_base64 = if kind == "thumbhash" || kind == "both" {
        Some(encode_base64(&compute_thumbhash_bytes(&rgba, w, h)))
    } else {
        None
    };

    let (lqip_data, lqip_mime, ph_w, ph_h) = if kind == "lqip" || kind == "both" {
        let scale = (16.0 / f64::from(w.max(h).max(1))).min(1.0);
        let tw = (f64::from(w) * scale).round().max(1.0) as u32;
        let th = (f64::from(h) * scale).round().max(1.0) as u32;
        let (_, _, resized) = apply_resize(
            rgba.clone(),
            w,
            h,
            &ResizeOpts {
                width: Some(tw),
                height: Some(th),
                fit: Some("exact".to_string()),
                filter: Some("bilinear".to_string()),
                without_enlargement: Some(false),
            },
        )?;
        let (encoded, _) = encode_image_rgba(&resized, tw, th, "webp", 60, [255, 255, 255, 255])?;
        (Some(encoded), Some("image/webp".to_string()), tw, th)
    } else {
        (None, None, w.min(32), h.min(32))
    };

    let fingerprints = if opts.fingerprints.unwrap_or(true) {
        ImageFingerprints {
            dhash64: compute_dhash64(&rgba, w, h),
            phash64: compute_phash64(&rgba, w, h),
        }
    } else {
        ImageFingerprints {
            dhash64: "0000000000000000".to_string(),
            phash64: "0000000000000000".to_string(),
        }
    };

    Ok(ImageAnalysisResult {
        width: w,
        height: h,
        aspect_ratio: (f64::from(w) / f64::from(h.max(1)) * 10_000.0).round() / 10_000.0,
        palette,
        placeholder: ImagePlaceholder {
            kind: if kind == "both" { "lqip" } else { kind }.to_string(),
            thumbhash_base64,
            data: lqip_data,
            mime_type: lqip_mime,
            width: ph_w,
            height: ph_h,
        },
        fingerprints,
    })
}

use image_webp::{ColorType as WebpColor, WebPEncoder};
use jpeg_encoder::{ColorType as JpegColor, Encoder as JpegEncoder};
use png::{BitDepth, ColorType as PngColor, Encoder as PngEncoder};
use serde::Deserialize;
use zealakit_media_common::error::MediaWasmError;

use crate::sanitize::validate_svg_safety;

const MAX_DIM: u32 = 8192;
const MAX_PIXELS: u64 = 33_554_432;
pub const SVG_MAX_BYTES: usize = 8 * 1024 * 1024;
const MAX_STROKE_WIDTH: f64 = 128.0;
const MIN_VIEWBOX_DIM: f64 = 1e-6;
const MAX_SHAPES: usize = 4096;
const MAX_VERTICES: usize = 4096;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SvgLimitsOpts {
    pub max_input_bytes: Option<usize>,
    pub max_pixels: Option<u64>,
    pub max_dimension: Option<u32>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SvgRasterizeOpts {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub scale: Option<f64>,
    pub background: Option<[u8; 4]>,
    pub format: Option<String>,
    pub quality: Option<u8>,
    pub limits: Option<SvgLimitsOpts>,
}

#[derive(Debug, Clone)]
pub struct RasterizedSvg {
    pub data: Vec<u8>,
    pub format: String,
    pub mime_type: String,
    pub width: u32,
    pub height: u32,
}

fn parse_attr(tag: &str, name: &str) -> Option<String> {
    let needle_eq = format!("{name}=");
    let lower = tag.to_ascii_lowercase();
    let mut search_from = 0usize;
    while let Some(pos) = lower[search_from..].find(&needle_eq) {
        let abs = search_from + pos;
        if abs > 0 {
            let prev = lower.as_bytes()[abs - 1];
            if !prev.is_ascii_whitespace() {
                search_from = abs + 1;
                continue;
            }
        }
        let after = &tag[abs + needle_eq.len()..];
        let trimmed = after.trim_start();
        let quote = trimmed.chars().next()?;
        if quote != '"' && quote != '\'' {
            return None;
        }
        let rest = &trimmed[1..];
        let end = rest.find(quote)?;
        return Some(rest[..end].to_string());
    }
    None
}

fn parse_len(s: &str) -> Option<f64> {
    let cleaned = s.trim().trim_end_matches("px");
    cleaned.parse::<f64>().ok().filter(|v| v.is_finite())
}

fn parse_color(s: &str) -> Option<[u8; 4]> {
    let t = s.trim().to_ascii_lowercase();
    if t == "none" || t == "transparent" {
        return None;
    }
    if let Some(hex) = t.strip_prefix('#') {
        if !hex.is_ascii() {
            return None;
        }
        if hex.len() == 6 {
            let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
            let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
            let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
            return Some([r, g, b, 255]);
        }
        if hex.len() == 3 {
            let r = u8::from_str_radix(&hex[0..1], 16).ok()? * 17;
            let g = u8::from_str_radix(&hex[1..2], 16).ok()? * 17;
            let b = u8::from_str_radix(&hex[2..3], 16).ok()? * 17;
            return Some([r, g, b, 255]);
        }
    }
    match t.as_str() {
        "black" => Some([0, 0, 0, 255]),
        "white" => Some([255, 255, 255, 255]),
        "red" => Some([255, 0, 0, 255]),
        "green" => Some([0, 128, 0, 255]),
        "blue" => Some([0, 0, 255, 255]),
        "yellow" => Some([255, 255, 0, 255]),
        "cyan" => Some([0, 255, 255, 255]),
        "magenta" => Some([255, 0, 255, 255]),
        "gray" | "grey" => Some([128, 128, 128, 255]),
        _ => None,
    }
}

fn blend_pixel(rgba: &mut [u8], w: u32, h: u32, x: i32, y: i32, color: [u8; 4]) {
    if x < 0 || y < 0 || x >= w as i32 || y >= h as i32 || color[3] == 0 {
        return;
    }
    let idx = ((y as usize) * (w as usize) + (x as usize)) * 4;
    let sa = f64::from(color[3]) / 255.0;
    let inv = 1.0 - sa;
    for c in 0..3 {
        let dst = f64::from(rgba[idx + c]);
        let src = f64::from(color[c]);
        rgba[idx + c] = (src * sa + dst * inv).round().clamp(0.0, 255.0) as u8;
    }
    let da = f64::from(rgba[idx + 3]) / 255.0;
    rgba[idx + 3] = ((sa + da * inv) * 255.0).round().clamp(0.0, 255.0) as u8;
}

fn fill_polygon(rgba: &mut [u8], w: u32, h: u32, pts: &[(f64, f64)], color: [u8; 4]) {
    if pts.len() < 3 {
        return;
    }
    let mut min_x = f64::INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut max_y = f64::NEG_INFINITY;
    for &(px, py) in pts {
        if !px.is_finite() || !py.is_finite() {
            return;
        }
        min_x = min_x.min(px);
        min_y = min_y.min(py);
        max_x = max_x.max(px);
        max_y = max_y.max(py);
    }
    let x0 = (min_x.floor() as i32).max(0);
    let y0 = (min_y.floor() as i32).max(0);
    let x1 = (max_x.ceil() as i32).min(w as i32);
    let y1 = (max_y.ceil() as i32).min(h as i32);
    for y in y0..y1 {
        let fy = f64::from(y) + 0.5;
        for x in x0..x1 {
            let fx = f64::from(x) + 0.5;
            let mut inside = false;
            let mut j = pts.len() - 1;
            for i in 0..pts.len() {
                let (xi, yi) = pts[i];
                let (xj, yj) = pts[j];
                if ((yi > fy) != (yj > fy))
                    && (fx < (xj - xi) * (fy - yi) / ((yj - yi) + 1e-12) + xi)
                {
                    inside = !inside;
                }
                j = i;
            }
            if inside {
                blend_pixel(rgba, w, h, x, y, color);
            }
        }
    }
}

fn clip_segment_to_rect(
    p0: (f64, f64),
    p1: (f64, f64),
    min_x: f64,
    min_y: f64,
    max_x: f64,
    max_y: f64,
) -> Option<((f64, f64), (f64, f64))> {
    let (x0, y0) = p0;
    let (x1, y1) = p1;
    if !x0.is_finite() || !y0.is_finite() || !x1.is_finite() || !y1.is_finite() {
        return None;
    }
    let dx = x1 - x0;
    let dy = y1 - y0;
    let mut t0 = 0.0f64;
    let mut t1 = 1.0f64;
    let checks = [
        (-dx, x0 - min_x),
        (dx, max_x - x0),
        (-dy, y0 - min_y),
        (dy, max_y - y0),
    ];
    for (p, q) in checks {
        if p == 0.0 {
            if q < 0.0 {
                return None;
            }
        } else {
            let r = q / p;
            if p < 0.0 {
                if r > t1 {
                    return None;
                }
                if r > t0 {
                    t0 = r;
                }
            } else {
                if r < t0 {
                    return None;
                }
                if r < t1 {
                    t1 = r;
                }
            }
        }
    }
    Some(((x0 + t0 * dx, y0 + t0 * dy), (x0 + t1 * dx, y0 + t1 * dy)))
}

fn draw_line(
    rgba: &mut [u8],
    w: u32,
    h: u32,
    p0: (f64, f64),
    p1: (f64, f64),
    stroke_w: f64,
    color: [u8; 4],
) {
    if !stroke_w.is_finite() || stroke_w <= 0.0 {
        return;
    }
    let clamped_stroke = stroke_w.min(MAX_STROKE_WIDTH);
    let r = (clamped_stroke * 0.5).max(0.5);
    let r_ceil = r.ceil() as i32;
    let margin = f64::from(r_ceil) + 1.0;
    let Some(((x0, y0), (x1, y1))) = clip_segment_to_rect(
        p0,
        p1,
        -margin,
        -margin,
        f64::from(w) + margin,
        f64::from(h) + margin,
    ) else {
        return;
    };
    let dx = x1 - x0;
    let dy = y1 - y0;
    let max_steps = f64::from(w.max(h)) * 4.0 + margin * 4.0;
    let steps = dx.abs().max(dy.abs()).ceil().clamp(1.0, max_steps) as i32;
    let r_sq_limit = r * r + 0.25;
    for s in 0..=steps {
        let t = f64::from(s) / f64::from(steps);
        let cx = x0 + dx * t;
        let cy = y0 + dy * t;
        let ix = cx.round() as i32;
        let iy = cy.round() as i32;
        for oy in -r_ceil..=r_ceil {
            let py = iy + oy;
            if py < 0 || py >= h as i32 {
                continue;
            }
            for ox in -r_ceil..=r_ceil {
                let px = ix + ox;
                if px < 0 || px >= w as i32 {
                    continue;
                }
                let dist_sq = f64::from(ox) * f64::from(ox) + f64::from(oy) * f64::from(oy);
                if dist_sq <= r_sq_limit {
                    blend_pixel(rgba, w, h, px, py, color);
                }
            }
        }
    }
}

const MAX_PATH_TOKENS: usize = 16_384;

fn parse_points_list(s: &str) -> Vec<(f64, f64)> {
    let nums: Vec<f64> = s
        .split(|c: char| c == ',' || c.is_ascii_whitespace())
        .filter(|tok| !tok.is_empty())
        .filter_map(|tok| tok.parse::<f64>().ok())
        .take(MAX_PATH_TOKENS)
        .collect();
    nums.as_chunks::<2>().0.iter().map(|c| (c[0], c[1])).collect()
}

fn parse_path_subpaths(d: &str) -> Vec<(Vec<(f64, f64)>, bool)> {
    let mut subpaths = Vec::new();
    let mut current: Vec<(f64, f64)> = Vec::new();
    let mut closed = false;
    let mut tokens: Vec<String> = Vec::new();
    let mut buf = String::new();
    for ch in d.chars() {
        if tokens.len() >= MAX_PATH_TOKENS {
            break;
        }
        if ch.is_ascii_alphabetic() {
            if !buf.is_empty() {
                tokens.push(core::mem::take(&mut buf));
                if tokens.len() >= MAX_PATH_TOKENS {
                    break;
                }
            }
            tokens.push(ch.to_string());
        } else if ch == ',' || ch.is_ascii_whitespace() {
            if !buf.is_empty() {
                tokens.push(core::mem::take(&mut buf));
            }
        } else if ch == '-' && !buf.is_empty() && !buf.ends_with('e') && !buf.ends_with('E') {
            tokens.push(core::mem::take(&mut buf));
            buf.push(ch);
        } else {
            buf.push(ch);
        }
    }
    if !buf.is_empty() && tokens.len() < MAX_PATH_TOKENS {
        tokens.push(buf);
    }

    let mut i = 0usize;
    let mut cx = 0.0f64;
    let mut cy = 0.0f64;
    let mut cmd = 'M';
    while i < tokens.len() {
        let tok = &tokens[i];
        if tok.len() == 1 && tok.chars().next().is_some_and(|c| c.is_ascii_alphabetic()) {
            cmd = tok.chars().next().unwrap_or('M');
            i += 1;
            if cmd == 'Z' || cmd == 'z' {
                closed = true;
                if !current.is_empty() {
                    subpaths.push((core::mem::take(&mut current), closed));
                    closed = false;
                }
            }
            continue;
        }
        let next_f64 = |idx: &mut usize| -> Option<f64> {
            let v = tokens.get(*idx)?.parse::<f64>().ok()?;
            *idx += 1;
            Some(v)
        };
        match cmd {
            'M' | 'm' => {
                if let (Some(x), Some(y)) = (next_f64(&mut i), next_f64(&mut i)) {
                    if !current.is_empty() {
                        subpaths.push((core::mem::take(&mut current), closed));
                        closed = false;
                    }
                    cx = if cmd == 'm' { cx + x } else { x };
                    cy = if cmd == 'm' { cy + y } else { y };
                    current.push((cx, cy));
                    cmd = if cmd == 'm' { 'l' } else { 'L' };
                } else {
                    i += 1;
                }
            }
            'L' | 'l' => {
                if let (Some(x), Some(y)) = (next_f64(&mut i), next_f64(&mut i)) {
                    cx = if cmd == 'l' { cx + x } else { x };
                    cy = if cmd == 'l' { cy + y } else { y };
                    current.push((cx, cy));
                } else {
                    i += 1;
                }
            }
            'H' | 'h' => {
                if let Some(x) = next_f64(&mut i) {
                    cx = if cmd == 'h' { cx + x } else { x };
                    current.push((cx, cy));
                } else {
                    i += 1;
                }
            }
            'V' | 'v' => {
                if let Some(y) = next_f64(&mut i) {
                    cy = if cmd == 'v' { cy + y } else { y };
                    current.push((cx, cy));
                } else {
                    i += 1;
                }
            }
            _ => {
                i += 1;
            }
        }
    }
    if !current.is_empty() {
        subpaths.push((current, closed));
    }
    subpaths
}

pub fn rasterize_svg(bytes: &[u8], opts: &SvgRasterizeOpts) -> Result<RasterizedSvg, MediaWasmError> {
    let max_input_bytes = opts
        .limits
        .as_ref()
        .and_then(|l| l.max_input_bytes)
        .unwrap_or(SVG_MAX_BYTES)
        .min(SVG_MAX_BYTES);
    if bytes.len() > max_input_bytes {
        return Err(MediaWasmError::input_too_large(
            bytes.len() as u64,
            max_input_bytes as u64,
        ));
    }
    let max_dim = opts
        .limits
        .as_ref()
        .and_then(|l| l.max_dimension)
        .unwrap_or(MAX_DIM)
        .clamp(1, MAX_DIM);
    let max_pixels = opts
        .limits
        .as_ref()
        .and_then(|l| l.max_pixels)
        .unwrap_or(MAX_PIXELS)
        .clamp(1, MAX_PIXELS);

    let text = validate_svg_safety(bytes)?;

    let mut intrinsic_w = 128.0f64;
    let mut intrinsic_h = 128.0f64;
    let mut vb_x = 0.0f64;
    let mut vb_y = 0.0f64;
    let mut vb_w = 0.0f64;
    let mut vb_h = 0.0f64;

    if let Some(svg_start) = text.to_ascii_lowercase().find("<svg") {
        if let Some(svg_end_rel) = text[svg_start..].find('>') {
            let svg_tag = &text[svg_start..svg_start + svg_end_rel + 1];
            if let Some(vb) = parse_attr(svg_tag, "viewbox") {
                let nums: Vec<f64> = vb
                    .split(|c: char| c == ',' || c.is_ascii_whitespace())
                    .filter(|s| !s.is_empty())
                    .filter_map(|s| s.parse::<f64>().ok())
                    .collect();
                if nums.len() == 4 {
                    if !nums[0].is_finite()
                        || !nums[1].is_finite()
                        || !nums[2].is_finite()
                        || !nums[3].is_finite()
                        || nums[2] <= MIN_VIEWBOX_DIM
                        || nums[3] <= MIN_VIEWBOX_DIM
                    {
                        return Err(MediaWasmError::svg_rasterize_unsafe(
                            "SVG viewBox dimensions must be finite and greater than 1e-6",
                        ));
                    }
                    vb_x = nums[0];
                    vb_y = nums[1];
                    vb_w = nums[2];
                    vb_h = nums[3];
                    intrinsic_w = vb_w;
                    intrinsic_h = vb_h;
                }
            }
            if let Some(w_attr) = parse_attr(svg_tag, "width").and_then(|s| parse_len(&s)) {
                if w_attr > 0.0 {
                    intrinsic_w = w_attr;
                }
            }
            if let Some(h_attr) = parse_attr(svg_tag, "height").and_then(|s| parse_len(&s)) {
                if h_attr > 0.0 {
                    intrinsic_h = h_attr;
                }
            }
        }
    }

    if vb_w <= MIN_VIEWBOX_DIM || vb_h <= MIN_VIEWBOX_DIM || !vb_w.is_finite() || !vb_h.is_finite() {
        vb_w = intrinsic_w.max(1.0);
        vb_h = intrinsic_h.max(1.0);
    }

    let scale = opts.scale.unwrap_or(1.0).clamp(0.1, 16.0);
    let target_w = opts
        .width
        .unwrap_or((intrinsic_w * scale).round().clamp(1.0, f64::from(max_dim)) as u32);
    let target_h = opts
        .height
        .unwrap_or((intrinsic_h * scale).round().clamp(1.0, f64::from(max_dim)) as u32);

    if target_w == 0 || target_h == 0 || target_w > max_dim || target_h > max_dim {
        return Err(MediaWasmError::dimensions_exceeded(
            target_w,
            target_h,
            max_dim,
            max_pixels,
        ));
    }
    let total_pixels = u64::from(target_w) * u64::from(target_h);
    if total_pixels > max_pixels {
        return Err(MediaWasmError::dimensions_exceeded(
            target_w,
            target_h,
            max_dim,
            max_pixels,
        ));
    }

    let mut rgba = vec![0u8; (total_pixels as usize) * 4];
    if let Some(bg) = opts.background {
        for px in rgba.as_chunks_mut::<4>().0 {
            px.copy_from_slice(&bg);
        }
    }

    let sx = f64::from(target_w) / vb_w;
    let sy = f64::from(target_h) / vb_h;
    if !sx.is_finite() || !sy.is_finite() {
        return Err(MediaWasmError::svg_rasterize_unsafe(
            "SVG viewBox scale is non-finite",
        ));
    }
    let map_pt = |x: f64, y: f64| -> (f64, f64) { ((x - vb_x) * sx, (y - vb_y) * sy) };

    let mut pos = 0usize;
    let mut shape_count = 0usize;
    while let Some(rel_start) = text[pos..].find('<') {
        shape_count += 1;
        if shape_count > MAX_SHAPES {
            return Err(MediaWasmError::svg_rasterize_unsafe(
                "SVG exceeds maximum element count",
            ));
        }
        let start = pos + rel_start;
        let Some(rel_end) = text[start..].find('>') else {
            break;
        };
        let tag = &text[start..start + rel_end + 1];
        pos = start + rel_end + 1;
        let lower = tag.to_ascii_lowercase();
        let fill_color = parse_attr(tag, "fill")
            .map(|s| parse_color(&s))
            .unwrap_or(Some([0, 0, 0, 255]));
        let stroke_color = parse_attr(tag, "stroke").and_then(|s| parse_color(&s));
        let raw_stroke_w = parse_attr(tag, "stroke-width")
            .and_then(|s| parse_len(&s))
            .unwrap_or(1.0);
        let stroke_w = if raw_stroke_w.is_finite() && raw_stroke_w > 0.0 {
            (raw_stroke_w * ((sx + sy) * 0.5)).min(MAX_STROKE_WIDTH)
        } else {
            0.0
        };

        if lower.starts_with("<rect") {
            let rx = parse_attr(tag, "x").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let ry = parse_attr(tag, "y").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let rw = parse_attr(tag, "width").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let rh = parse_attr(tag, "height").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            if rw > 0.0 && rh > 0.0 {
                let p0 = map_pt(rx, ry);
                let p1 = map_pt(rx + rw, ry);
                let p2 = map_pt(rx + rw, ry + rh);
                let p3 = map_pt(rx, ry + rh);
                if let Some(fc) = fill_color {
                    fill_polygon(&mut rgba, target_w, target_h, &[p0, p1, p2, p3], fc);
                }
                if let Some(sc) = stroke_color {
                    draw_line(&mut rgba, target_w, target_h, p0, p1, stroke_w, sc);
                    draw_line(&mut rgba, target_w, target_h, p1, p2, stroke_w, sc);
                    draw_line(&mut rgba, target_w, target_h, p2, p3, stroke_w, sc);
                    draw_line(&mut rgba, target_w, target_h, p3, p0, stroke_w, sc);
                }
            }
        } else if lower.starts_with("<circle") {
            let cx = parse_attr(tag, "cx").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let cy = parse_attr(tag, "cy").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let r = parse_attr(tag, "r").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            if r > 0.0 {
                let (mcx, mcy) = map_pt(cx, cy);
                let rx_px = r * sx;
                let ry_px = r * sy;
                if let Some(fc) = fill_color {
                    let x0 = ((mcx - rx_px).floor() as i32).max(0);
                    let y0 = ((mcy - ry_px).floor() as i32).max(0);
                    let x1 = ((mcx + rx_px).ceil() as i32).min(target_w as i32);
                    let y1 = ((mcy + ry_px).ceil() as i32).min(target_h as i32);
                    for py in y0..y1 {
                        for px in x0..x1 {
                            let dx = (f64::from(px) + 0.5 - mcx) / rx_px;
                            let dy = (f64::from(py) + 0.5 - mcy) / ry_px;
                            if dx * dx + dy * dy <= 1.0 {
                                blend_pixel(&mut rgba, target_w, target_h, px, py, fc);
                            }
                        }
                    }
                }
            }
        } else if lower.starts_with("<ellipse") {
            let cx = parse_attr(tag, "cx").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let cy = parse_attr(tag, "cy").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let rx = parse_attr(tag, "rx").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let ry = parse_attr(tag, "ry").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            if rx > 0.0 && ry > 0.0 {
                let (mcx, mcy) = map_pt(cx, cy);
                let rx_px = rx * sx;
                let ry_px = ry * sy;
                if let Some(fc) = fill_color {
                    let x0 = ((mcx - rx_px).floor() as i32).max(0);
                    let y0 = ((mcy - ry_px).floor() as i32).max(0);
                    let x1 = ((mcx + rx_px).ceil() as i32).min(target_w as i32);
                    let y1 = ((mcy + ry_px).ceil() as i32).min(target_h as i32);
                    for py in y0..y1 {
                        for px in x0..x1 {
                            let dx = (f64::from(px) + 0.5 - mcx) / rx_px;
                            let dy = (f64::from(py) + 0.5 - mcy) / ry_px;
                            if dx * dx + dy * dy <= 1.0 {
                                blend_pixel(&mut rgba, target_w, target_h, px, py, fc);
                            }
                        }
                    }
                }
            }
        } else if lower.starts_with("<line") {
            let x1 = parse_attr(tag, "x1").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let y1 = parse_attr(tag, "y1").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let x2 = parse_attr(tag, "x2").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            let y2 = parse_attr(tag, "y2").and_then(|s| parse_len(&s)).unwrap_or(0.0);
            if let Some(sc) = stroke_color {
                let p0 = map_pt(x1, y1);
                let p1 = map_pt(x2, y2);
                draw_line(&mut rgba, target_w, target_h, p0, p1, stroke_w, sc);
            }
        } else if lower.starts_with("<polygon") || lower.starts_with("<polyline") {
            if let Some(pts_str) = parse_attr(tag, "points") {
                let raw_pts = parse_points_list(&pts_str);
                if raw_pts.len() > MAX_VERTICES {
                    return Err(MediaWasmError::svg_rasterize_unsafe(
                        "SVG polygon exceeds maximum vertex count",
                    ));
                }
                let pts: Vec<(f64, f64)> = raw_pts
                    .into_iter()
                    .map(|(x, y)| map_pt(x, y))
                    .collect();
                if lower.starts_with("<polygon") {
                    if let Some(fc) = fill_color {
                        fill_polygon(&mut rgba, target_w, target_h, &pts, fc);
                    }
                }
                if let Some(sc) = stroke_color {
                    for win in pts.windows(2) {
                        draw_line(&mut rgba, target_w, target_h, win[0], win[1], stroke_w, sc);
                    }
                }
            }
        } else if lower.starts_with("<path") {
            if let Some(d_str) = parse_attr(tag, "d") {
                let subpaths = parse_path_subpaths(&d_str);
                if subpaths.len() > MAX_SHAPES {
                    return Err(MediaWasmError::svg_rasterize_unsafe(
                        "SVG path exceeds maximum subpath count",
                    ));
                }
                let mut total_verts = 0usize;
                for (sub, closed) in subpaths {
                    total_verts = total_verts.saturating_add(sub.len());
                    if sub.len() > MAX_VERTICES || total_verts > MAX_VERTICES {
                        return Err(MediaWasmError::svg_rasterize_unsafe(
                            "SVG path exceeds maximum vertex count",
                        ));
                    }
                    let pts: Vec<(f64, f64)> = sub.into_iter().map(|(x, y)| map_pt(x, y)).collect();
                    if closed {
                        if let Some(fc) = fill_color {
                            fill_polygon(&mut rgba, target_w, target_h, &pts, fc);
                        }
                    }
                    if let Some(sc) = stroke_color {
                        for win in pts.windows(2) {
                            draw_line(&mut rgba, target_w, target_h, win[0], win[1], stroke_w, sc);
                        }
                    }
                }
            }
        }
    }

    let fmt = opts.format.as_deref().unwrap_or("webp");
    if fmt == "raw-rgba" {
        return Ok(RasterizedSvg {
            data: rgba,
            format: "raw-rgba".to_string(),
            mime_type: "application/octet-stream".to_string(),
            width: target_w,
            height: target_h,
        });
    }

    let quality = opts.quality.unwrap_or(85);
    let (data, mime) = match fmt {
        "png" => {
            let mut out = Vec::new();
            let mut enc = PngEncoder::new(&mut out, target_w, target_h);
            enc.set_color(PngColor::Rgba);
            enc.set_depth(BitDepth::Eight);
            let mut writer = enc
                .write_header()
                .map_err(|e| MediaWasmError::corrupt_image(&e.to_string()))?;
            writer
                .write_image_data(&rgba)
                .map_err(|e| MediaWasmError::corrupt_image(&e.to_string()))?;
            drop(writer);
            (out, "image/png")
        }
        "jpeg" => {
            let mut rgb = Vec::with_capacity((total_pixels as usize) * 3);
            let bg = opts.background.unwrap_or([255, 255, 255, 255]);
            for px in rgba.as_chunks::<4>().0 {
                let a = f32::from(px[3]) / 255.0;
                let inv = 1.0 - a;
                rgb.push((f32::from(px[0]) * a + f32::from(bg[0]) * inv) as u8);
                rgb.push((f32::from(px[1]) * a + f32::from(bg[1]) * inv) as u8);
                rgb.push((f32::from(px[2]) * a + f32::from(bg[2]) * inv) as u8);
            }
            let mut out = Vec::new();
            let enc = JpegEncoder::new(&mut out, quality.clamp(1, 100));
            enc.encode(&rgb, target_w as u16, target_h as u16, JpegColor::Rgb)
                .map_err(|e| MediaWasmError::corrupt_image(&e.to_string()))?;
            (out, "image/jpeg")
        }
        _ => {
            let mut out = Vec::new();
            let enc = WebPEncoder::new(&mut out);
            enc.encode(&rgba, target_w, target_h, WebpColor::Rgba8)
                .map_err(|e| MediaWasmError::corrupt_image(&e.to_string()))?;
            (out, "image/webp")
        }
    };

    Ok(RasterizedSvg {
        data,
        format: fmt.to_string(),
        mime_type: mime.to_string(),
        width: target_w,
        height: target_h,
    })
}

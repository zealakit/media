use serde::Deserialize;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageAdjustments {
    pub brightness: Option<f64>,
    pub contrast: Option<f64>,
    pub saturation: Option<f64>,
    pub sharpen: Option<f64>,
    pub grayscale: Option<bool>,
}

fn clamp_u8(v: f64) -> u8 {
    v.round().clamp(0.0, 255.0) as u8
}

pub fn apply_adjustments(rgba: &mut [u8], w: u32, h: u32, adj: &ImageAdjustments) {
    let brightness = adj.brightness.unwrap_or(0.0).clamp(-1.0, 1.0) * 255.0;
    let contrast = adj.contrast.unwrap_or(0.0).clamp(-1.0, 1.0);
    let contrast_factor = if contrast >= 0.0 {
        1.0 + contrast * 2.0
    } else {
        (1.0 + contrast).max(0.05)
    };
    let saturation = adj.saturation.unwrap_or(0.0).clamp(-1.0, 1.0);
    let sat_factor = 1.0 + saturation;
    let grayscale = adj.grayscale.unwrap_or(false);

    for px in rgba.as_chunks_mut::<4>().0 {
        let mut r = f64::from(px[0]);
        let mut g = f64::from(px[1]);
        let mut b = f64::from(px[2]);

        if brightness != 0.0 {
            r += brightness;
            g += brightness;
            b += brightness;
        }
        if contrast != 0.0 {
            r = (r - 128.0) * contrast_factor + 128.0;
            g = (g - 128.0) * contrast_factor + 128.0;
            b = (b - 128.0) * contrast_factor + 128.0;
        }
        if grayscale {
            let luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = luma;
            g = luma;
            b = luma;
        } else if saturation != 0.0 {
            let luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = luma + (r - luma) * sat_factor;
            g = luma + (g - luma) * sat_factor;
            b = luma + (b - luma) * sat_factor;
        }

        px[0] = clamp_u8(r);
        px[1] = clamp_u8(g);
        px[2] = clamp_u8(b);
    }

    let sharpen = adj.sharpen.unwrap_or(0.0).clamp(0.0, 2.0);
    if sharpen > 0.0 && w >= 3 && h >= 3 {
        let src = rgba.to_vec();
        let k = sharpen * 0.5;
        let stride = (w as usize) * 4;
        for y in 1..(h as usize - 1) {
            for x in 1..(w as usize - 1) {
                let idx = y * stride + x * 4;
                for c in 0..3 {
                    let center = f64::from(src[idx + c]);
                    let up = f64::from(src[(y - 1) * stride + x * 4 + c]);
                    let down = f64::from(src[(y + 1) * stride + x * 4 + c]);
                    let left = f64::from(src[y * stride + (x - 1) * 4 + c]);
                    let right = f64::from(src[y * stride + (x + 1) * 4 + c]);
                    let val = center * (1.0 + 4.0 * k) - k * (up + down + left + right);
                    rgba[idx + c] = clamp_u8(val);
                }
            }
        }
    }
}

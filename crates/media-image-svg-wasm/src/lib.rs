#![deny(clippy::unwrap_used, clippy::expect_used)]
#![cfg_attr(not(feature = "wasm-abi"), forbid(unsafe_code))]
#![cfg_attr(feature = "wasm-abi", deny(unsafe_code))]

pub mod rasterize;
pub mod sanitize;

pub use rasterize::{rasterize_svg, RasterizedSvg, SvgLimitsOpts, SvgRasterizeOpts, SVG_MAX_BYTES};
pub use sanitize::validate_svg_safety;
pub use zealakit_media_common::{MediaDomain, MediaError, MediaWasmError};

#[cfg(feature = "wasm-abi")]
pub use zealakit_media_common::wasm_abi::{
    alloc_bytes, dealloc_bytes, result_header_ptr, shrink_last_output,
};

#[cfg(feature = "wasm-abi")]
use zealakit_media_common::wasm_abi::{with_input_bytes, write_err, write_ok};

use serde_json::json;

pub fn run_rasterize_svg(
    bytes: &[u8],
    opts_bytes: &[u8],
) -> Result<(Vec<u8>, Vec<u8>), MediaWasmError> {
    let opts: SvgRasterizeOpts = if opts_bytes.is_empty() {
        SvgRasterizeOpts::default()
    } else {
        serde_json::from_slice(opts_bytes)
            .map_err(|_| MediaWasmError::svg_rasterize_unsafe("invalid rasterize options"))?
    };
    let res = rasterize_svg(bytes, &opts)?;
    let meta = serde_json::to_vec(&json!({
        "format": res.format,
        "mimeType": res.mime_type,
        "width": res.width,
        "height": res.height,
        "byteLength": res.data.len(),
        "metadataStripped": true,
    }))
    .unwrap_or_default();
    Ok((res.data, meta))
}

#[cfg(feature = "wasm-abi")]
#[allow(unsafe_code)]
#[no_mangle]
pub extern "C" fn img_rasterize_svg(ptr: u32, len: u32, opts_ptr: u32, opts_len: u32) -> u32 {
    with_input_bytes(ptr, len, |bytes| {
        with_input_bytes(opts_ptr, opts_len, |opts| match run_rasterize_svg(bytes, opts) {
            Ok((out, meta)) => write_ok(out, meta),
            Err(err) => write_err(&err),
        })
    })
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn rejects_slash_separated_event_handler() {
        let svg = br#"<svg/onload="alert(1)"><rect width="10" height="10"/></svg>"#;
        let err = validate_svg_safety(svg).expect_err("must reject <svg/onload=...>");
        assert_eq!(err.code, "MD2008_SVG_RASTERIZE_UNSAFE");
    }

    #[test]
    fn rejects_xml_entity_obfuscated_javascript_uri() {
        let hex_svg = br#"<svg><a href="&#x6a;avascript:alert(1)"><rect width="10" height="10"/></a></svg>"#;
        let err = validate_svg_safety(hex_svg).expect_err("must reject hex entity javascript:");
        assert_eq!(err.code, "MD2008_SVG_RASTERIZE_UNSAFE");

        let dec_svg = br#"<svg><a href="&#106;avascript:alert(1)"><rect width="10" height="10"/></a></svg>"#;
        let err_dec = validate_svg_safety(dec_svg).expect_err("must reject decimal entity javascript:");
        assert_eq!(err_dec.code, "MD2008_SVG_RASTERIZE_UNSAFE");
    }

    #[test]
    fn rejects_protocol_relative_href_and_xlink_href() {
        let svg_href = br#"<svg><image href="//evil.tld/p.png"/></svg>"#;
        let err = validate_svg_safety(svg_href).expect_err("must reject protocol-relative href");
        assert_eq!(err.code, "MD2008_SVG_RASTERIZE_UNSAFE");

        let svg_xlink = br#"<svg><image xlink:href=" //evil.tld/p.png"/></svg>"#;
        let err_x = validate_svg_safety(svg_xlink).expect_err("must reject protocol-relative xlink:href");
        assert_eq!(err_x.code, "MD2008_SVG_RASTERIZE_UNSAFE");
    }

    #[test]
    fn clips_extreme_line_and_caps_stroke_width_without_hang_or_overflow() {
        let svg = br#"<svg width="32" height="32"><line x1="0" y1="0" x2="1e15" y2="1e15" stroke="red" stroke-width="100000"/></svg>"#;
        let opts = SvgRasterizeOpts {
            format: Some("raw-rgba".to_string()),
            ..Default::default()
        };
        let res = rasterize_svg(svg, &opts).expect("clipped extreme line should rasterize cleanly");
        assert_eq!(res.width, 32);
        assert_eq!(res.height, 32);
        assert_eq!(res.data.len(), 32 * 32 * 4);
    }

    #[test]
    fn rejects_near_zero_viewbox_dimensions() {
        let svg = br#"<svg width="32" height="32" viewBox="0 0 1e-300 1e-300"><rect width="1" height="1"/></svg>"#;
        let err = rasterize_svg(svg, &SvgRasterizeOpts::default())
            .expect_err("near-zero viewBox must be rejected");
        assert_eq!(err.code, "MD2008_SVG_RASTERIZE_UNSAFE");
    }

    #[test]
    fn rejects_oversized_svg_input_bytes() {
        let svg = br#"<svg width="16" height="16"><rect width="16" height="16"/></svg>"#;
        let opts = SvgRasterizeOpts {
            limits: Some(SvgLimitsOpts {
                max_input_bytes: Some(16),
                ..Default::default()
            }),
            ..Default::default()
        };
        let err = rasterize_svg(svg, &opts).expect_err("oversized SVG must be rejected");
        assert_eq!(err.code, "MD1003_INPUT_TOO_LARGE");
    }

    #[test]
    fn non_ascii_hex_color_does_not_panic() {
        let svg = r##"<svg width="16" height="16"><rect width="16" height="16" fill="#€"/><rect width="8" height="8" fill="#€€"/></svg>"##.as_bytes();
        let res = rasterize_svg(svg, &SvgRasterizeOpts::default()).expect("non-ascii hex color must not panic");
        assert_eq!(res.width, 16);
    }
}

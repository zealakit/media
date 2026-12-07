use zealakit_media_common::error::MediaWasmError;

const FORBIDDEN_PATTERNS: &[(&str, &str)] = &[
    ("<script", "SVG contains <script> element"),
    ("<foreignobject", "SVG contains <foreignObject> element"),
    ("<iframe", "SVG contains <iframe> element"),
    ("<embed", "SVG contains <embed> element"),
    ("<object", "SVG contains <object> element"),
    ("<!entity", "SVG contains XML ENTITY declaration (XXE)"),
    ("<!doctype", "SVG contains XML DOCTYPE declaration"),
    ("javascript:", "SVG contains javascript: URI"),
    ("vbscript:", "SVG contains vbscript: URI"),
    ("data:text/html", "SVG contains data:text/html URI"),
    ("data:image/svg", "SVG contains nested data:image/svg URI"),
    ("http://", "SVG contains external http:// reference"),
    ("https://", "SVG contains external https:// reference"),
    ("file://", "SVG contains external file:// reference"),
];

fn decode_xml_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'&' {
            if let Some(rel_semi) = input[i..].find(';').filter(|&p| p <= 12) {
                let entity = &input[i + 1..i + rel_semi];
                let decoded_char = if let Some(hex) = entity.strip_prefix("#x").or_else(|| entity.strip_prefix("#X")) {
                    u32::from_str_radix(hex, 16).ok().and_then(char::from_u32)
                } else if let Some(dec) = entity.strip_prefix('#') {
                    dec.parse::<u32>().ok().and_then(char::from_u32)
                } else {
                    match entity.to_ascii_lowercase().as_str() {
                        "colon" => Some(':'),
                        "tab" => Some('\t'),
                        "newline" => Some('\n'),
                        "lt" => Some('<'),
                        "gt" => Some('>'),
                        "amp" => Some('&'),
                        "quot" => Some('"'),
                        "apos" => Some('\''),
                        _ => None,
                    }
                };
                if let Some(ch) = decoded_char {
                    out.push(ch);
                    i += rel_semi + 1;
                    continue;
                }
            }
        }
        if let Some(ch) = input[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    out
}

fn has_inline_event_handler(lower: &str) -> bool {
    let bytes_lower = lower.as_bytes();
    let mut i = 0usize;
    while i + 3 < bytes_lower.len() {
        let sep = bytes_lower[i];
        if (sep.is_ascii_whitespace() || sep == b'/')
            && bytes_lower[i + 1] == b'o'
            && bytes_lower[i + 2] == b'n'
            && bytes_lower[i + 3].is_ascii_alphabetic()
        {
            let mut j = i + 3;
            while j < bytes_lower.len() && bytes_lower[j].is_ascii_alphanumeric() {
                j += 1;
            }
            while j < bytes_lower.len() && bytes_lower[j].is_ascii_whitespace() {
                j += 1;
            }
            if j < bytes_lower.len() && bytes_lower[j] == b'=' {
                return true;
            }
        }
        i += 1;
    }
    false
}

fn has_protocol_relative_ref(lower: &str) -> bool {
    let bytes = lower.as_bytes();
    for attr in ["href", "xlink:href", "src"] {
        let mut search_from = 0usize;
        while let Some(pos) = lower[search_from..].find(attr) {
            let abs = search_from + pos;
            let valid_prefix = abs == 0
                || bytes[abs - 1].is_ascii_whitespace()
                || bytes[abs - 1] == b'/'
                || bytes[abs - 1] == b':';
            if valid_prefix {
                let after_attr = lower[abs + attr.len()..].trim_start();
                if let Some(after_eq) = after_attr.strip_prefix('=') {
                    let after = after_eq.trim_start();
                    let val = if let Some(rest) = after.strip_prefix('"') {
                        rest.split('"').next().unwrap_or("")
                    } else if let Some(rest) = after.strip_prefix('\'') {
                        rest.split('\'').next().unwrap_or("")
                    } else {
                        after
                            .split(|c: char| c.is_ascii_whitespace() || c == '>')
                            .next()
                            .unwrap_or("")
                    };
                    if val.trim_start().starts_with("//") {
                        return true;
                    }
                }
            }
            search_from = abs + 1;
        }
    }
    false
}

pub fn validate_svg_safety(bytes: &[u8]) -> Result<&str, MediaWasmError> {
    if bytes.is_empty() {
        return Err(MediaWasmError::empty_or_truncated(0));
    }
    let text = core::str::from_utf8(bytes)
        .map_err(|_| MediaWasmError::svg_rasterize_unsafe("SVG input is not valid UTF-8"))?;
    let lower = text.to_ascii_lowercase();
    if !lower.contains("<svg") {
        return Err(MediaWasmError::svg_rasterize_unsafe(
            "Input does not contain a root <svg> element",
        ));
    }
    let decoded_lower = decode_xml_entities(&lower).to_ascii_lowercase();
    for candidate in [&lower, &decoded_lower] {
        let scrubbed = candidate
            .replace("http://www.w3.org/2000/svg", "")
            .replace("https://www.w3.org/2000/svg", "")
            .replace("http://www.w3.org/1999/xlink", "");
        let compact: String = scrubbed.chars().filter(|c| !c.is_ascii_control() && !c.is_ascii_whitespace()).collect();
        for (pat, reason) in FORBIDDEN_PATTERNS {
            if scrubbed.contains(pat) || compact.contains(pat) {
                return Err(MediaWasmError::svg_rasterize_unsafe(reason));
            }
        }
        if has_inline_event_handler(candidate) {
            return Err(MediaWasmError::svg_rasterize_unsafe(
                "SVG contains inline on* event handler attribute",
            ));
        }
        if has_protocol_relative_ref(&scrubbed) {
            return Err(MediaWasmError::svg_rasterize_unsafe(
                "SVG contains protocol-relative // URI",
            ));
        }
    }
    Ok(text)
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn rejects_protocol_relative_ref_with_whitespace_around_equals() {
        let cases: &[&[u8]] = &[
            br#"<svg><image href = "//evil.tld/x.png"/></svg>"#,
            br#"<svg><image xlink:href  =  ' //evil.tld/x.png'/></svg>"#,
            b"<svg><image src\t=\n//evil.tld/x.png/></svg>",
        ];
        for svg in cases {
            let err = validate_svg_safety(svg)
                .expect_err("must reject protocol-relative ref with whitespace around '='");
            assert_eq!(err.code, "MD2008_SVG_RASTERIZE_UNSAFE");
        }
    }
}

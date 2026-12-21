use zealakit_media_common::error::MediaWasmError;

const FORBIDDEN_PATTERNS: &[(&str, &str)] = &[
    ("<script", "SVG contains <script> element"),
    ("<foreignobject", "SVG contains <foreignObject> element"),
    ("<iframe", "SVG contains <iframe> element"),
    ("<embed", "SVG contains <embed> element"),
    ("<object", "SVG contains <object> element"),
    ("<animate", "SVG contains <animate> element"),
    ("<handler", "SVG contains <handler> element"),
    ("<use", "SVG contains <use> element"),
    ("<style", "SVG contains <style> element"),
    ("<feimage", "SVG contains <feImage> element"),
    ("<?xml-stylesheet", "SVG contains <?xml-stylesheet processing instruction"),
    ("<!entity", "SVG contains XML ENTITY declaration (XXE)"),
    ("<!doctype", "SVG contains XML DOCTYPE declaration"),
    ("javascript:", "SVG contains javascript: URI"),
    ("vbscript:", "SVG contains vbscript: URI"),
    ("data:text/html", "SVG contains data:text/html URI"),
    ("data:text/xml", "SVG contains data:text/xml URI"),
    ("data:application/xhtml+xml", "SVG contains data:application/xhtml+xml URI"),
    ("data:image/svg", "SVG contains nested data:image/svg URI"),
    ("blob:", "SVG contains blob: URI"),
    ("http://", "SVG contains external http:// reference"),
    ("https://", "SVG contains external https:// reference"),
    ("ftp://", "SVG contains external ftp:// reference"),
    ("file://", "SVG contains external file:// reference"),
];

const FORBIDDEN_TAG_NAMES: &[&str] = &[
    "script",
    "foreignobject",
    "iframe",
    "embed",
    "object",
    "animate",
    "set",
    "handler",
    "use",
    "style",
    "feimage",
];

fn has_forbidden_tag(lower: &str) -> Option<&'static str> {
    let bytes = lower.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'<' {
            let mut j = i + 1;
            if j < bytes.len() && bytes[j] == b'/' {
                j += 1;
            }
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            let name_start = j;
            while j < bytes.len()
                && (bytes[j].is_ascii_alphanumeric() || bytes[j] == b'-' || bytes[j] == b'_' || bytes[j] == b':')
            {
                j += 1;
            }
            let valid_delim = j == bytes.len()
                || bytes[j].is_ascii_whitespace()
                || bytes[j] == b'>'
                || bytes[j] == b'/';
            if valid_delim && j > name_start {
                let raw_name = &lower[name_start..j];
                let local_name = raw_name.rsplit(':').next().unwrap_or(raw_name);
                if let Some(&matched) = FORBIDDEN_TAG_NAMES.iter().find(|&&t| t == local_name) {
                    return Some(matched);
                }
            }
        }
        i += 1;
    }
    None
}

fn scrub_allowed_xmlns(lower: &str) -> String {
    let mut out = lower.to_string();
    for ns in [
        "http://www.w3.org/2000/svg",
        "https://www.w3.org/2000/svg",
        "http://www.w3.org/1999/xlink",
    ] {
        for q in ['"', '\''] {
            let exact = format!("={q}{ns}{q}");
            let mut search_from = 0usize;
            while let Some(pos) = out[search_from..].find(&exact) {
                let abs = search_from + pos;
                let prefix_slice = &out[..abs];
                let trimmed = prefix_slice.trim_end();
                // Check that the attribute name immediately before '=' is `xmlns` or `xmlns:<prefix>`
                let attr_start = trimmed
                    .rfind(|c: char| c.is_ascii_whitespace() || matches!(c, '<' | '"' | '\'' | '/'))
                    .map_or(0, |p| p + 1);
                let attr_name = &trimmed[attr_start..];
                if attr_name == "xmlns" || attr_name.starts_with("xmlns:") {
                    let end = abs + exact.len();
                    out.replace_range(abs..end, "=\"\"");
                    search_from = abs + 3;
                } else {
                    search_from = abs + exact.len();
                }
            }
        }
    }
    out
}

fn decode_xml_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'&' {
            if let Some(rel_semi) = input[i..].find(';') {
                let entity = &input[i + 1..i + rel_semi];
                // Only decode if entity contains no '<', '>', '&', or whitespace
                if !entity.contains(['<', '>', '&']) && !entity.chars().any(|c| c.is_ascii_whitespace()) {
                    let decoded_char = if let Some(hex) = entity.strip_prefix("#x").or_else(|| entity.strip_prefix("#X")) {
                        let trimmed = hex.trim_start_matches('0');
                        let norm = if trimmed.is_empty() && !hex.is_empty() { "0" } else { trimmed };
                        if norm.len() <= 8 {
                            u32::from_str_radix(norm, 16).ok().and_then(char::from_u32)
                        } else {
                            None
                        }
                    } else if let Some(dec) = entity.strip_prefix('#') {
                        let trimmed = dec.trim_start_matches('0');
                        let norm = if trimmed.is_empty() && !dec.is_empty() { "0" } else { trimmed };
                        if norm.len() <= 10 {
                            norm.parse::<u32>().ok().and_then(char::from_u32)
                        } else {
                            None
                        }
                    } else if rel_semi <= 12 {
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
                    } else {
                        None
                    };
                    if let Some(ch) = decoded_char {
                        out.push(ch);
                        i += rel_semi + 1;
                        continue;
                    }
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
        if (sep.is_ascii_whitespace() || matches!(sep, b'/' | b'"' | b'\'' | b'<' | b'>'))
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
                || matches!(bytes[abs - 1], b'/' | b':' | b'"' | b'\'');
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
        if let Some(tag) = has_forbidden_tag(candidate) {
            return Err(MediaWasmError::svg_rasterize_unsafe(&format!(
                "SVG contains forbidden <{tag}> element"
            )));
        }
        let scrubbed = scrub_allowed_xmlns(candidate);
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

    #[test]
    fn rejects_zero_padded_entities_animate_and_tight_event_handlers() {
        let cases: &[&[u8]] = &[
            br#"<svg><a href="&#000000000000106;avascript:alert(1)"><rect width="10" height="10"/></a></svg>"#,
            br#"<svg><animate attributeName="href" to="javascript:alert(1)"/></svg>"#,
            br#"<svg><rect x="1"onload="alert(1)"/></svg>"#,
            b"<svg><set\tattributeName=\"href\"/></svg>",
            br#"<svg><s:script>alert(1)</s:script></svg>"#,
            br#"<svg xmlns="http://www.w3.org/2000/svg"><image href="http://www.w3.org/2000/svg.evil.com/x.png"/></svg>"#,
            br#"<svg><image x="1"href="//evil.tld/x.png"/></svg>"#,
        ];
        for svg in cases {
            let err = validate_svg_safety(svg).expect_err("must reject unsafe SVG payload");
            assert_eq!(err.code, "MD2008_SVG_RASTERIZE_UNSAFE");
        }
    }
}

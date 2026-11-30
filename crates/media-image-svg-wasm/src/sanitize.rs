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
    let scrubbed = lower
        .replace("http://www.w3.org/2000/svg", "")
        .replace("https://www.w3.org/2000/svg", "")
        .replace("http://www.w3.org/1999/xlink", "");
    for (pat, reason) in FORBIDDEN_PATTERNS {
        if scrubbed.contains(pat) {
            return Err(MediaWasmError::svg_rasterize_unsafe(reason));
        }
    }
    // Check for inline event handlers like onclick=, onload=, onerror=, onmouseover=
    let bytes_lower = lower.as_bytes();
    let mut i = 0usize;
    while i + 3 < bytes_lower.len() {
        if (bytes_lower[i] == b' ' || bytes_lower[i] == b'\t' || bytes_lower[i] == b'\n' || bytes_lower[i] == b'\r')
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
                return Err(MediaWasmError::svg_rasterize_unsafe(
                    "SVG contains inline on* event handler attribute",
                ));
            }
        }
        i += 1;
    }
    Ok(text)
}

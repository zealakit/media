use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataPolicyOpts {
    pub strip_all: Option<bool>,
    pub preserve_icc: Option<bool>,
    pub strip_sensitive: Option<bool>,
    pub retain_fields: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageMetadataReport {
    pub metadata_stripped: bool,
    pub gps_stripped: bool,
    pub device_tags_stripped: bool,
    pub ifd1_thumbnail_stripped: bool,
    pub retained_fields: Vec<String>,
    pub stripped_fields: Vec<String>,
}

const ALLOWED_RETAIN_FIELDS: &[&str] = &[
    "icc",
    "copyright",
    "artist",
    "description",
    "orientation",
];

pub fn sanitize_metadata_text(raw: &str) -> String {
    let mut cleaned = String::with_capacity(raw.len());
    for ch in raw.chars() {
        if ch == '\0' || (ch.is_control() && ch != '\n' && ch != '\t') {
            continue;
        }
        cleaned.push(ch);
    }
    let lower = cleaned.to_ascii_lowercase();
    if lower.contains("<script")
        || lower.contains("javascript:")
        || lower.contains("onerror=")
        || lower.contains("onload=")
    {
        return String::new();
    }
    cleaned.trim().to_string()
}

pub fn evaluate_metadata_policy(
    has_exif: bool,
    has_gps: bool,
    has_icc: bool,
    policy: Option<&MetadataPolicyOpts>,
    has_redactions: bool,
    encoded_bytes: Option<&[u8]>,
) -> ImageMetadataReport {
    let strip_sensitive = has_redactions || policy.and_then(|p| p.strip_sensitive).unwrap_or(true);
    let strip_all = if has_redactions {
        true
    } else {
        policy.and_then(|p| p.strip_all).unwrap_or(true)
    };

    // Derive retained_fields strictly by scanning the actual encoded output bytes.
    let (out_has_exif, out_has_gps, out_has_icc, out_orientation) = match encoded_bytes {
        Some(bytes) if !bytes.is_empty() => {
            match crate::probe::probe_header(bytes, &crate::probe::LimitsOpts::default()) {
                Ok(p) => (p.has_exif, p.has_gps, p.has_icc, p.orientation),
                Err(_) => (false, false, false, 1),
            }
        }
        _ => (false, false, false, 1),
    };

    let mut retained_fields = Vec::new();
    if out_has_icc {
        retained_fields.push("icc".to_string());
    }
    if out_has_exif {
        retained_fields.push("exif".to_string());
    }
    if out_orientation > 1 {
        retained_fields.push("orientation".to_string());
    }

    let _ = (policy, ALLOWED_RETAIN_FIELDS);

    let mut stripped_fields = Vec::new();
    if has_gps && !out_has_gps && strip_sensitive {
        stripped_fields.push("gps".to_string());
    }
    if has_exif && !out_has_exif && (strip_all || strip_sensitive) {
        stripped_fields.push("deviceTags".to_string());
        stripped_fields.push("makerNotes".to_string());
        stripped_fields.push("ifd1Thumbnail".to_string());
        stripped_fields.push("xmp".to_string());
        stripped_fields.push("iptc".to_string());
    }
    if has_icc && !out_has_icc && (strip_all || strip_sensitive) {
        stripped_fields.push("icc".to_string());
    }

    ImageMetadataReport {
        metadata_stripped: !out_has_exif && !out_has_gps && !out_has_icc && (strip_all || strip_sensitive),
        gps_stripped: !out_has_gps && (has_gps || strip_sensitive),
        device_tags_stripped: !out_has_exif && (has_exif || strip_sensitive),
        ifd1_thumbnail_stripped: !out_has_exif && (has_exif || strip_sensitive),
        retained_fields,
        stripped_fields,
    }
}

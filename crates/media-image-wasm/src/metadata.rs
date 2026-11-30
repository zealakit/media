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
) -> ImageMetadataReport {
    let strip_sensitive = has_redactions || policy.and_then(|p| p.strip_sensitive).unwrap_or(true);
    let strip_all = if has_redactions {
        true
    } else {
        policy.and_then(|p| p.strip_all).unwrap_or(true)
    };

    let mut retained_fields = Vec::new();
    if let Some(p) = policy {
        if !has_redactions {
            if let Some(fields) = &p.retain_fields {
                for f in fields {
                    let norm = f.to_ascii_lowercase();
                    if ALLOWED_RETAIN_FIELDS.contains(&norm.as_str())
                        && !retained_fields.contains(&norm)
                    {
                        retained_fields.push(norm);
                    }
                }
            }
        }
        if p.preserve_icc.unwrap_or(false) && has_icc && !retained_fields.contains(&"icc".to_string())
        {
            retained_fields.push("icc".to_string());
        }
    }

    let mut stripped_fields = Vec::new();
    if has_gps && strip_sensitive {
        stripped_fields.push("gps".to_string());
    }
    if has_exif && (strip_all || strip_sensitive) {
        stripped_fields.push("deviceTags".to_string());
        stripped_fields.push("makerNotes".to_string());
        stripped_fields.push("ifd1Thumbnail".to_string());
        stripped_fields.push("xmp".to_string());
        stripped_fields.push("iptc".to_string());
    }
    if has_icc && !retained_fields.contains(&"icc".to_string()) && strip_all {
        stripped_fields.push("icc".to_string());
    }

    ImageMetadataReport {
        metadata_stripped: strip_all || strip_sensitive,
        gps_stripped: has_gps || strip_sensitive,
        device_tags_stripped: has_exif || strip_sensitive,
        ifd1_thumbnail_stripped: has_exif || strip_sensitive,
        retained_fields,
        stripped_fields,
    }
}

use zealakit_media_common::error::MediaWasmError;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleCue {
    pub id: Option<String>,
    pub start_ms: f64,
    pub end_ms: f64,
    pub text: String,
    pub voice: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeSegment {
    pub start_ms: f64,
    pub end_ms: f64,
}

fn parse_timestamp_ms(ts: &str) -> Option<f64> {
    let clean = ts.split_whitespace().next()?;
    let norm = clean.replace(',', ".");
    let parts: Vec<&str> = norm.split(':').collect();
    match parts.len() {
        2 => {
            let m: f64 = parts[0].parse().ok()?;
            let s: f64 = parts[1].parse().ok()?;
            Some((m * 60.0 + s) * 1000.0)
        }
        3 => {
            let h: f64 = parts[0].parse().ok()?;
            let m: f64 = parts[1].parse().ok()?;
            let s: f64 = parts[2].parse().ok()?;
            Some((h * 3600.0 + m * 60.0 + s) * 1000.0)
        }
        _ => None,
    }
}

pub fn parse_subtitles(
    input: &str,
    format_hint: Option<&str>,
) -> Result<Vec<SubtitleCue>, MediaWasmError> {
    let trimmed = input.trim_start_matches('\u{feff}').trim();
    if trimmed.is_empty() {
        return Err(MediaWasmError::invalid_subtitle_format("empty subtitle payload"));
    }
    let is_vtt = match format_hint {
        Some("vtt") => true,
        Some("srt") => false,
        Some(other) => {
            return Err(MediaWasmError::invalid_subtitle_format(other));
        }
        None => trimmed.starts_with("WEBVTT"),
    };
    if is_vtt && !trimmed.starts_with("WEBVTT") {
        return Err(MediaWasmError::invalid_subtitle_format(
            "VTT must start with WEBVTT header",
        ));
    }

    let mut cues = Vec::new();
    let normalized = trimmed.replace("\r\n", "\n");
    for block in normalized.split("\n\n") {
        let lines: Vec<&str> = block
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty())
            .collect();
        if lines.is_empty() || lines[0].starts_with("WEBVTT") || lines[0].starts_with("NOTE") {
            continue;
        }
        let arrow_idx = lines.iter().position(|l| l.contains("-->"));
        let Some(idx) = arrow_idx else {
            continue;
        };
        let id = if idx > 0 {
            Some(lines[idx - 1].to_string())
        } else {
            None
        };
        let mut sides = lines[idx].split("-->");
        let start_str = sides
            .next()
            .ok_or_else(|| MediaWasmError::subtitle_cues_invalid("missing start timestamp"))?;
        let end_str = sides
            .next()
            .ok_or_else(|| MediaWasmError::subtitle_cues_invalid("missing end timestamp"))?;
        let start_ms = parse_timestamp_ms(start_str)
            .ok_or_else(|| MediaWasmError::subtitle_cues_invalid("invalid start timestamp"))?;
        let end_ms = parse_timestamp_ms(end_str)
            .ok_or_else(|| MediaWasmError::subtitle_cues_invalid("invalid end timestamp"))?;
        if !start_ms.is_finite() || !end_ms.is_finite() || end_ms <= start_ms {
            return Err(MediaWasmError::subtitle_cues_invalid(
                "cue endMs must be greater than startMs",
            ));
        }
        let body = lines[idx + 1..].join("\n");
        let (voice, clean_text) = if let Some(rest) = body.strip_prefix("<v ") {
            if let Some(gt) = rest.find('>') {
                (
                    Some(rest[..gt].trim().to_string()),
                    rest[gt + 1..].trim().to_string(),
                )
            } else {
                (None, body)
            }
        } else {
            (None, body)
        };
        cues.push(SubtitleCue {
            id,
            start_ms,
            end_ms,
            text: clean_text,
            voice,
        });
    }
    Ok(cues)
}

fn format_ts(ms: f64, comma: bool) -> String {
    let total_ms = ms.max(0.0).round() as u64;
    let h = total_ms / 3_600_000;
    let m = (total_ms % 3_600_000) / 60_000;
    let s = (total_ms % 60_000) / 1_000;
    let rem = total_ms % 1_000;
    let sep = if comma { ',' } else { '.' };
    format!("{h:02}:{m:02}:{s:02}{sep}{rem:03}")
}

fn sanitize_cue_text(raw: &str, escape_arrows_html: bool) -> String {
    let normalized = raw.replace("\r\n", "\n").replace('\r', "\n");
    let mut collapsed = normalized;
    while collapsed.contains("\n\n") {
        collapsed = collapsed.replace("\n\n", "\n \n");
    }
    if escape_arrows_html {
        collapsed.replace("-->", "--&gt;")
    } else {
        collapsed.replace("-->", "- ->")
    }
}

fn sanitize_cue_id(raw: &str) -> String {
    raw.replace(['\r', '\n'], " ").replace("-->", "- ->")
}

pub fn format_subtitles(cues: &[SubtitleCue], format: &str) -> Result<String, MediaWasmError> {
    match format {
        "vtt" => {
            let mut out = String::from("WEBVTT\n\n");
            for (i, cue) in cues.iter().enumerate() {
                let id = sanitize_cue_id(&cue.id.clone().unwrap_or_else(|| (i + 1).to_string()));
                let body = sanitize_cue_text(&cue.text, true);
                let voice_prefix = cue
                    .voice
                    .as_deref()
                    .map(|v| {
                        let clean_v: String = v
                            .chars()
                            .filter(|&c| c != '>' && c != '\n' && c != '\r')
                            .collect();
                        format!("<v {clean_v}>")
                    })
                    .unwrap_or_default();
                out.push_str(&format!(
                    "{id}\n{} --> {}\n{voice_prefix}{body}\n\n",
                    format_ts(cue.start_ms, false),
                    format_ts(cue.end_ms, false),
                ));
            }
            Ok(out)
        }
        "srt" => {
            let mut out = String::new();
            for (i, cue) in cues.iter().enumerate() {
                let body = sanitize_cue_text(&cue.text, false);
                out.push_str(&format!(
                    "{}\n{} --> {}\n{body}\n\n",
                    i + 1,
                    format_ts(cue.start_ms, true),
                    format_ts(cue.end_ms, true),
                ));
            }
            Ok(out)
        }
        other => Err(MediaWasmError::invalid_subtitle_format(other)),
    }
}

pub fn remap_subtitles_for_segments(
    cues: &[SubtitleCue],
    kept: &[TimeSegment],
) -> Vec<SubtitleCue> {
    let mut out = Vec::new();
    let mut acc_ms = 0.0f64;
    for seg in kept {
        let seg_len = (seg.end_ms - seg.start_ms).max(0.0);
        for cue in cues {
            let ov_start = cue.start_ms.max(seg.start_ms);
            let ov_end = cue.end_ms.min(seg.end_ms);
            if ov_end > ov_start {
                out.push(SubtitleCue {
                    id: cue.id.clone(),
                    start_ms: acc_ms + (ov_start - seg.start_ms),
                    end_ms: acc_ms + (ov_end - seg.start_ms),
                    text: cue.text.clone(),
                    voice: cue.voice.clone(),
                });
            }
        }
        acc_ms += seg_len;
    }
    out
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleTimingIssue {
    pub cue_index: usize,
    pub kind: &'static str,
    pub start_ms: f64,
    pub end_ms: f64,
    pub message: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleValidationOpts {
    pub duration_ms: Option<f64>,
    pub min_cue_duration_ms: Option<f64>,
    pub auto_resolve_overlaps: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleValidationResult {
    pub valid: bool,
    pub issues: Vec<SubtitleTimingIssue>,
    pub resolved_cues: Vec<SubtitleCue>,
}

pub fn validate_subtitles(
    cues: &[SubtitleCue],
    opts: &SubtitleValidationOpts,
) -> SubtitleValidationResult {
    let min_dur = opts.min_cue_duration_ms.unwrap_or(200.0).max(0.0);
    let max_dur = opts.duration_ms;
    let auto_resolve = opts.auto_resolve_overlaps.unwrap_or(false);

    let mut issues = Vec::new();
    let mut resolved = cues.to_vec();

    for (i, cue) in resolved.iter_mut().enumerate() {
        if !cue.start_ms.is_finite() || !cue.end_ms.is_finite() || cue.start_ms < 0.0 || cue.end_ms <= cue.start_ms {
            issues.push(SubtitleTimingIssue {
                cue_index: i,
                kind: "inverted-bounds",
                start_ms: cue.start_ms,
                end_ms: cue.end_ms,
                message: format!("Cue {i} has inverted or negative bounds [{}, {}].", cue.start_ms, cue.end_ms),
            });
            if auto_resolve {
                cue.start_ms = cue.start_ms.max(0.0);
                if cue.end_ms <= cue.start_ms {
                    cue.end_ms = cue.start_ms + min_dur.max(100.0);
                }
            }
        } else if cue.end_ms - cue.start_ms < min_dur {
            issues.push(SubtitleTimingIssue {
                cue_index: i,
                kind: "too-short",
                start_ms: cue.start_ms,
                end_ms: cue.end_ms,
                message: format!("Cue {i} duration {}ms is below minCueDurationMs {min_dur}ms.", cue.end_ms - cue.start_ms),
            });
        }
        if let Some(limit) = max_dur {
            if cue.end_ms > limit {
                issues.push(SubtitleTimingIssue {
                    cue_index: i,
                    kind: "out-of-bounds",
                    start_ms: cue.start_ms,
                    end_ms: cue.end_ms,
                    message: format!("Cue {i} endMs {} exceeds video duration {limit}ms.", cue.end_ms),
                });
                if auto_resolve {
                    cue.end_ms = limit;
                    if cue.start_ms > cue.end_ms {
                        cue.start_ms = (limit - min_dur).max(0.0);
                    }
                }
            }
        }
    }

    for i in 1..resolved.len() {
        let prev_end = resolved[i - 1].end_ms;
        let curr_start = resolved[i].start_ms;
        if curr_start < prev_end {
            issues.push(SubtitleTimingIssue {
                cue_index: i,
                kind: "overlap",
                start_ms: curr_start,
                end_ms: prev_end,
                message: format!("Cue {i} startMs ({curr_start}) overlaps cue {} endMs ({prev_end}).", i - 1),
            });
            if auto_resolve {
                let prev_start = resolved[i - 1].start_ms;
                let clamped = curr_start.max(prev_start + 1.0);
                resolved[i - 1].end_ms = clamped;
                if resolved[i].start_ms < clamped {
                    resolved[i].start_ms = clamped;
                }
                if resolved[i].end_ms <= resolved[i].start_ms {
                    resolved[i].end_ms = resolved[i].start_ms + min_dur.max(100.0);
                }
            }
        }
    }

    SubtitleValidationResult {
        valid: issues.is_empty(),
        issues,
        resolved_cues: resolved,
    }
}

use serde::Serialize;
use serde_json::json;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum MediaDomain {
    Runtime,
    Image,
    Video,
    Audio,
    Ui,
}

#[derive(Debug, Clone, Serialize)]
pub struct MediaWasmError {
    pub code: &'static str,
    pub domain: MediaDomain,
    pub recoverable: bool,
    pub message: String,
    pub details: serde_json::Value,
}

/// Alias for [`MediaWasmError`] when using the native Rust API.
pub type MediaError = MediaWasmError;

impl core::fmt::Display for MediaWasmError {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        write!(f, "[{}] {}", self.code, self.message)
    }
}

impl std::error::Error for MediaWasmError {}

impl MediaWasmError {
    pub fn new(
        code: &'static str,
        domain: MediaDomain,
        recoverable: bool,
        message: impl Into<String>,
        details: serde_json::Value,
    ) -> Self {
        Self {
            code,
            domain,
            recoverable,
            message: message.into(),
            details,
        }
    }

    pub fn empty_or_truncated(byte_length: usize) -> Self {
        Self::new(
            "MD1001_EMPTY_OR_TRUNCATED",
            MediaDomain::Runtime,
            false,
            "Input media payload is empty or truncated.",
            json!({ "byteLength": byte_length }),
        )
    }

    pub fn unsupported_format(reason: &str) -> Self {
        Self::new(
            "MD1002_UNSUPPORTED_FORMAT",
            MediaDomain::Runtime,
            false,
            format!("Unsupported media format: {reason}"),
            json!({ "reason": reason }),
        )
    }

    pub fn input_too_large(byte_length: u64, max_bytes: u64) -> Self {
        Self::new(
            "MD1003_INPUT_TOO_LARGE",
            MediaDomain::Runtime,
            false,
            format!("Input byteLength {byte_length} exceeds limit {max_bytes}."),
            json!({ "byteLength": byte_length, "maxBytes": max_bytes }),
        )
    }

    pub fn concurrency_limit_exceeded(
        active_jobs: usize,
        queued_jobs: usize,
        max_memory_bytes: u64,
    ) -> Self {
        Self::new(
            "MD1008_CONCURRENCY_LIMIT_EXCEEDED",
            MediaDomain::Runtime,
            true,
            format!(
                "Concurrency/backpressure limit exceeded (active={active_jobs}, queued={queued_jobs})."
            ),
            json!({
                "activeJobs": active_jobs,
                "queuedJobs": queued_jobs,
                "maxMemoryBytes": max_memory_bytes
            }),
        )
    }

    pub fn operation_timeout(job_id: u64, timeout_ms: u64, stage: &str) -> Self {
        Self::new(
            "MD1009_OPERATION_TIMEOUT",
            MediaDomain::Runtime,
            true,
            format!("Operation job {job_id} timed out after {timeout_ms} ms at stage '{stage}'."),
            json!({ "jobId": job_id, "timeoutMs": timeout_ms, "stage": stage }),
        )
    }

    pub fn dimensions_exceeded(width: u32, height: u32, max_dim: u32, max_pixels: u64) -> Self {
        Self::new(
            "MD2001_DIMENSIONS_EXCEEDED",
            MediaDomain::Image,
            false,
            format!("Image dimensions {width}x{height} exceed safety caps."),
            json!({
                "width": width,
                "height": height,
                "maxDimension": max_dim,
                "maxPixels": max_pixels
            }),
        )
    }

    pub fn vector_svg_not_allowed() -> Self {
        Self::new(
            "MD2002_VECTOR_SVG_NOT_ALLOWED",
            MediaDomain::Image,
            false,
            "Vector SVG inputs are rejected by raster image pipelines.",
            json!({}),
        )
    }

    pub fn heic_unsupported() -> Self {
        Self::new(
            "MD2003_HEIC_UNSUPPORTED",
            MediaDomain::Image,
            true,
            "HEIC/HEIF requires browser ImageBitmap fallback.",
            json!({}),
        )
    }

    pub fn corrupt_image(detail: &str) -> Self {
        Self::new(
            "MD2004_CORRUPT_IMAGE",
            MediaDomain::Image,
            false,
            format!("Corrupt image payload: {detail}"),
            json!({ "detail": detail }),
        )
    }

    pub fn invalid_crop_rect(detail: &str) -> Self {
        Self::new(
            "MD2005_INVALID_CROP_RECT",
            MediaDomain::Image,
            true,
            format!("Invalid crop rectangle: {detail}"),
            json!({ "detail": detail }),
        )
    }

    pub fn invalid_grid_spec(detail: &str) -> Self {
        Self::new(
            "MD2007_INVALID_GRID_SPEC",
            MediaDomain::Image,
            true,
            format!("Invalid image grid spec: {detail}"),
            json!({ "detail": detail }),
        )
    }

    pub fn svg_rasterize_unsafe(reason: &str) -> Self {
        Self::new(
            "MD2008_SVG_RASTERIZE_UNSAFE",
            MediaDomain::Image,
            false,
            format!("Unsafe SVG rejected: {reason}"),
            json!({ "reason": reason }),
        )
    }

    pub fn invalid_mask_polygon(vertex_count: usize, reason: &str) -> Self {
        Self::new(
            "MD2009_INVALID_MASK_POLYGON",
            MediaDomain::Image,
            true,
            format!("Invalid redaction mask polygon ({vertex_count} vertices): {reason}"),
            json!({ "vertexCount": vertex_count, "reason": reason }),
        )
    }

    pub fn invalid_container(detail: &str) -> Self {
        Self::new(
            "MD3001_INVALID_CONTAINER",
            MediaDomain::Video,
            false,
            format!("Invalid video container: {detail}"),
            json!({ "detail": detail }),
        )
    }

    pub fn encrypted_media() -> Self {
        Self::new(
            "MD3002_ENCRYPTED_MEDIA",
            MediaDomain::Video,
            false,
            "Encrypted/DRM-protected media streams are not supported.",
            json!({}),
        )
    }

    pub fn invalid_trim_range(start_ms: f64, end_ms: f64) -> Self {
        Self::new(
            "MD3005_INVALID_TRIM_RANGE",
            MediaDomain::Video,
            true,
            format!("Invalid trim range [{start_ms}, {end_ms}]."),
            json!({ "startMs": start_ms, "endMs": end_ms }),
        )
    }

    pub fn invalid_subtitle_format(detail: &str) -> Self {
        Self::new(
            "MD3006_INVALID_SUBTITLE_FORMAT",
            MediaDomain::Video,
            true,
            format!("Invalid subtitle format: {detail}"),
            json!({ "detail": detail }),
        )
    }

    pub fn subtitle_cues_invalid(detail: &str) -> Self {
        Self::new(
            "MD3007_SUBTITLE_CUES_INVALID",
            MediaDomain::Video,
            true,
            format!("Invalid subtitle cues: {detail}"),
            json!({ "detail": detail }),
        )
    }

    pub fn animation_budget_exceeded(detail: &str) -> Self {
        Self::new(
            "MD3008_ANIMATION_BUDGET_EXCEEDED",
            MediaDomain::Video,
            true,
            format!("Animation budget exceeded: {detail}"),
            json!({ "detail": detail }),
        )
    }

    pub fn audio_assign_invalid(detail: &str) -> Self {
        Self::new(
            "MD3009_AUDIO_ASSIGN_INVALID",
            MediaDomain::Video,
            true,
            format!("Invalid audio assignment: {detail}"),
            json!({ "detail": detail }),
        )
    }

    pub fn invalid_audio(detail: &str) -> Self {
        Self::new(
            "MD4001_INVALID_AUDIO",
            MediaDomain::Audio,
            false,
            format!("Invalid audio stream: {detail}"),
            json!({ "detail": detail }),
        )
    }

    pub fn unsupported_sample_rate(sample_rate: u32) -> Self {
        Self::new(
            "MD4002_UNSUPPORTED_SAMPLE_RATE",
            MediaDomain::Audio,
            true,
            format!("Sample rate {sample_rate} Hz is outside supported [8000, 192000] range."),
            json!({ "sampleRate": sample_rate }),
        )
    }

    pub fn chunk_limit_impossible(max_chunk_bytes: u64) -> Self {
        Self::new(
            "MD4004_CHUNK_LIMIT_IMPOSSIBLE",
            MediaDomain::Audio,
            true,
            format!("Minimum frame size exceeds maxChunkBytes={max_chunk_bytes}."),
            json!({ "maxChunkBytes": max_chunk_bytes }),
        )
    }

    pub fn invalid_loudness_target(lufs: f64) -> Self {
        Self::new(
            "MD4005_INVALID_LOUDNESS_TARGET",
            MediaDomain::Audio,
            true,
            format!("Target loudness {lufs} LUFS is outside valid [-40, -5] range."),
            json!({ "targetLufs": lufs }),
        )
    }
}

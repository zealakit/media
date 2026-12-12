#![deny(clippy::unwrap_used, clippy::expect_used)]
#![cfg_attr(not(feature = "wasm-abi"), forbid(unsafe_code))]

pub mod error;
pub mod exif_guard;
pub mod limits;
pub mod sniff;
#[cfg(feature = "wasm-abi")]
pub mod wasm_abi;

pub use error::{MediaDomain, MediaError, MediaWasmError};
pub use exif_guard::{parse_exif_summary, ExifSummary, MAX_IFD_DEPTH, MAX_IFD_TAGS};
pub use limits::{
    AUDIO_MAX_BYTES, AUDIO_MAX_DECODED_SAMPLES, CONTACT_SHEET_MAX_PIXELS, IMAGE_MAX_BYTES,
    IMAGE_MAX_DIM, IMAGE_MAX_PIXELS, VIDEO_MAX_BLOB_BYTES, VIDEO_MAX_DIM, VIDEO_MAX_SAMPLES,
    VIDEO_MAX_TYPED_ARRAY_BYTES,
};
pub use sniff::{sniff_format, MediaContainer};

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CompressionStatus {
    Compressed,
    ClampedNoUpscale,
    SkippedNoUpscale,
    KeptOriginalSmaller,
    TranscodeRequired,
}

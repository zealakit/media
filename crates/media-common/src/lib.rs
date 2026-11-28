#![deny(clippy::unwrap_used, clippy::expect_used)]

pub mod error;
pub mod exif_guard;
pub mod limits;
pub mod sniff;
pub mod wasm_abi;

pub use error::{MediaDomain, MediaWasmError};
pub use exif_guard::{parse_exif_summary, ExifSummary, MAX_IFD_DEPTH, MAX_IFD_TAGS};
pub use limits::{
    AUDIO_MAX_BYTES, IMAGE_MAX_BYTES, IMAGE_MAX_DIM, IMAGE_MAX_PIXELS, VIDEO_MAX_BLOB_BYTES,
    VIDEO_MAX_TYPED_ARRAY_BYTES,
};
pub use sniff::{sniff_format, MediaContainer};

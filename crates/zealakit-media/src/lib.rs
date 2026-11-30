#![deny(clippy::unwrap_used, clippy::expect_used)]
#![forbid(unsafe_code)]

//! Unified pure-Rust image, video, and audio processing suite (`zealakit-media`).

pub use zealakit_media_common as common;
pub use zealakit_media_common::{
    sniff_format, MediaContainer, MediaDomain, MediaError, MediaWasmError,
};

#[cfg(feature = "image")]
pub use zealakit_media_image as image;

#[cfg(feature = "avif")]
pub use zealakit_media_image_avif as avif;

#[cfg(feature = "svg")]
pub use zealakit_media_image_svg as svg;

#[cfg(feature = "video")]
pub use zealakit_media_video as video;

#[cfg(feature = "audio")]
pub use zealakit_media_audio as audio;

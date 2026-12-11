# @zealakit/media

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

[English](https://github.com/zealakit/media/blob/main/docs/overview/overview.en-US.md) · [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/overview/overview.vi-VN.md) · [中文](https://github.com/zealakit/media/blob/main/docs/overview/overview.zh-CN.md) · [Русский](https://github.com/zealakit/media/blob/main/docs/overview/overview.ru-RU.md) · [Español](https://github.com/zealakit/media/blob/main/docs/overview/overview.es-ES.md) · [日本語](https://github.com/zealakit/media/blob/main/docs/overview/overview.ja-JP.md) · [ລາວ](https://github.com/zealakit/media/blob/main/docs/overview/overview.lo-LA.md) · [Français](https://github.com/zealakit/media/blob/main/docs/overview/overview.fr-FR.md) · [Deutsch](https://github.com/zealakit/media/blob/main/docs/overview/overview.de-DE.md)

Fast, zero-dependency **Rust + WebAssembly** toolkit for processing **images, videos, and audio** directly in the browser, Node.js, Edge/Workers, AI agent toolchains, or native Rust.

Status: **`1.0.0-beta.3` — beta pre-release; APIs may change until `1.0.0`.**

> **Note**
> `@zealakit/media` requires no `ffmpeg` binary, no native C++ compilation (`node-gyp`), and no network uploads. The same deterministic Rust core runs in browsers, servers, and native binaries.

## Highlights

- **Image processing (`@zealakit/media-image`)**: Resize, crop, AI optimization (`optimizeImageForAi`), PII redaction, color palette extraction, ThumbHash placeholders, and lazy SVG sidecar rasterization.
- **Video processing (`@zealakit/media-video`)**: MP4/MOV/WebM/MKV probing, zero-reencode keyframe trimming, multi-segment splicing, frame extraction, contact sheets, and SRT/VTT subtitle remapping.
- **Audio & speech (`@zealakit/media-audio`)**: WAV/MP3/OGG/FLAC/M4A decoding, EBU R128 loudness normalization, speech enhancement, silence trimming, and Whisper/STT chunk splitting.

## Quick Install

```bash
npm install @zealakit/media-image
npm install @zealakit/media-video
npm install @zealakit/media-audio
# or native Rust
cargo add zealakit-media
```

## Packages

- [`@zealakit/media-image`](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) — Zero-dependency Rust + WebAssembly image processing core (`JPEG`, `PNG`, `WebP`, `AVIF`, `SVG`).
- [`@zealakit/media-video`](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md) — Video inspection, keyframe/accurate trimming, splicing, frame extraction, and subtitles.
- [`@zealakit/media-audio`](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) — Audio inspection, resampling, EBU R128 normalization, speech enhancement, and STT chunking.
- [`zealakit-media`](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) — Native Rust facade crate (`image`, `video`, `audio`, `avif`, `svg`).

## Releases

- [Changelog](https://github.com/zealakit/media/blob/main/CHANGELOG.md)

---

### 👉 [Read full documentation](https://github.com/zealakit/media/blob/main/docs/overview/overview.en-US.md)

---

## License

MIT. See [LICENSE](https://github.com/zealakit/media/blob/main/LICENSE).

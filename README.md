# @zealakit/media

High-performance Rust/Wasm image, video, and audio processing suite with AI `/tools`, headless UI adapters (npm), and native Rust crates (`crates.io`).

- Version: `1.0.0-beta.1`
- License: MIT (nqhed - Huy Ed. Nguyen)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md).

## Key Features

- **Image Studio & PII Redaction:** Adjustments (`brightness`/`contrast`/`saturation`/`sharpen`/`grayscale`), ROI redaction (`redactImageRegions`, `<ImageRedactionBox>`), Vision-AI grids (`compositeImageGrid`), and `ReadableStream` probing (`probeImageStream`).
- **Video Splice, Audio Assignment, Subtitles & Animated Previews:** Keyframe-aligned multi-cut splicing (`spliceVideo`, `<VideoSegmentTrack>`), zero-reencode audio assignment/replacement (`assignAudioToVideo`, `media_video_assign_audio`), `.srt`/`.vtt` subtitle parsing/remapping, and Animated WebP/GIF89a export (`exportVideoAnimation`).
- **Audio DSP, EBU R128 & Streaming STT:** ITU-R BS.1770-4 / EBU R128 loudness (`measureLoudness`, `normalizeAudio`), YIN speaker-turn hints (`detectSpeakerHints`), and bounded `ReadableStream` chunking (`splitAudioStreamForStt`).

## Native Rust (`crates.io`) & Wasm (`npm`) Dual Distribution

Use the umbrella crate (`zealakit-media`) or individual domain crates (`zealakit-media-common`, `zealakit-media-image`, `zealakit-media-image-avif`, `zealakit-media-video`, `zealakit-media-audio`):

```toml
[dependencies]
zealakit-media = "1.0.0-beta.1"
```

- Native builds use `default = []` (100% safe Rust `#![forbid(unsafe_code)]`, zero Wasm C-ABI exports).
- Wasm builds (`node scripts/build-wasm.mjs`) compile with `--features wasm-abi` and emit `@zealakit/media-{image,video,audio}` `.wasm` artifacts for npm.
- Verify both npm tarballs and crates.io packages locally with `pnpm release:check` (`pnpm pack:packages` + `pnpm cargo:check`).
- Crates.io publish order: `zealakit-media-common` -> `zealakit-media-image` / `zealakit-media-image-avif` / `zealakit-media-video` / `zealakit-media-audio` -> `zealakit-media`.

# Changelog

## Unreleased

- Initial `@zealakit/media` Rust/Wasm cores (`media-image`, `media-video`, `media-audio`), AI `/tools`, headless UI adapters (`vanilla`, `react`, `vue`, `svelte`), conformance suite, and Playwright e2e verification.
- Added Creative Studio, Privacy Sanitization & Smart DSP Pipelines: image adjustments (`brightness`/`contrast`/`saturation`/`sharpen`/`grayscale`), ROI redaction (`redactImageRegions`, `<ImageRedactionBox>`), Vision-AI grid (`compositeImageGrid`), multi-cut video splicing (`spliceVideo`, `<VideoSegmentTrack>`), `.srt`/`.vtt` subtitles, Animated WebP/GIF export (`exportVideoAnimation`), EBU R128 loudness & biquad cleanup (`measureLoudness`, `normalizeAudio`), speaker-turn hints (`detectSpeakerHints`), and `ReadableStream` ingestion (`probeImageStream`, `probeVideoStream`, `probeAudioStream`, `splitAudioStreamForStt`).
- Added `assignAudioToVideo` and `media_video_assign_audio` to replace or add audio tracks onto MP4/MOV video with pure-Rust zero-reencode muxing (M4A/MP4/MOV, ADTS AAC, MP3) and optional WebCodecs AAC fallback for WAV/OGG.
- Prepared dual `crates.io` (`zealakit-media`, `zealakit-media-common`, `zealakit-media-image`, `zealakit-media-image-avif`, `zealakit-media-video`, `zealakit-media-audio`) and `npm` distribution by gating linear-memory Wasm exports behind `--features wasm-abi`, exposing native Rust helpers + `MediaError` (`Display`/`Error`), and adding `pnpm cargo:check`.

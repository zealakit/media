# Changelog

## Unreleased

- Initial `@zealakit/media` Rust/Wasm cores (`media-image`, `media-video`, `media-audio`), AI `/tools`, headless UI adapters (`vanilla`, `react`, `vue`, `svelte`), conformance suite, and Playwright e2e verification.
- Added Creative Studio, Privacy Sanitization & Smart DSP Pipelines: image adjustments (`brightness`/`contrast`/`saturation`/`sharpen`/`grayscale`), ROI redaction (`redactImageRegions`, `<ImageRedactionBox>`), Vision-AI grid (`compositeImageGrid`), multi-cut video splicing (`spliceVideo`, `<VideoSegmentTrack>`), `.srt`/`.vtt` subtitles, Animated WebP/GIF export (`exportVideoAnimation`), EBU R128 loudness & biquad cleanup (`measureLoudness`, `normalizeAudio`), speaker-turn hints (`detectSpeakerHints`), and `ReadableStream` ingestion (`probeImageStream`, `probeVideoStream`, `probeAudioStream`, `splitAudioStreamForStt`).

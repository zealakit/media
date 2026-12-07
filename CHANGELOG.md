# Changelog

## 1.0.0-beta.3

- Bumped all npm packages (`@zealakit/media-image`, `@zealakit/media-video`, `@zealakit/media-audio`), all 7 native Rust crates (`zealakit-media*`), and root workspace manifests to `1.0.0-beta.3`.
- Upgraded root workspace devDependencies to latest stable releases: `typescript` `^7.0.2`, `@types/node` `^26.6.11`, `esbuild` `^0.28.2`, `oxlint` `1.96.0`, and `oxfmt` `0.81.0`.
- Upgraded Rust workspace dependencies to latest stable releases and rebuilt all 5 Wasm bundles: `serde_json` `1.0.157`, `symphonia` `0.6.1`, `ravif` `0.13.0`, `fast_image_resize` `6.2.0`, `zune-jpeg` `0.5.15`, `png` `0.18.1`, `jpeg-encoder` `0.7.1`, and `image-webp` `0.2.5`.
- Migrated Rust codecs for breaking upstream changes (`symphonia` 0.6 probe/decoder/interleaved copy API in `media-audio-wasm`, `png` 0.18 `Option<usize>` output buffer size and `zune-jpeg` 0.5 `ZCursor` in `media-image-wasm`, and `fast_image_resize` 6.2 `std` feature for `wasm32-unknown-unknown`).
- Updated `@zealakit/media-image` worker transfer typing for `@types/node` 26 (`Transferable`), fixed `no-use-before-define` ordering for `customCodecAdapter` under `oxlint` 1.96, and aligned `@zealakit/media-video` WebCodecs hardening test fixtures with `VideoProbeResult` / `VideoTrimResult`.
- Upgraded the local Dependency Monitor (`monitor/`) to a multi-ecosystem (Node + Rust/Cargo) PicoCSS dashboard with npm & crates.io registry inspection, `pnpm-lock.yaml` / `Cargo.lock` resolution, safe/bulk updates, and dual AI Check / AI Auto-Upgrade prompt export.

## 1.0.0-beta.2

- Bumped all npm packages, native Rust crates, and documentation to `1.0.0-beta.2`, hardened Wasm SSR/streaming loading (`readLocalWasmFile` via `getBuiltinModule` / `/* webpackIgnore: true */`, `WebAssembly.instantiateStreaming` with buffered fallback, and recoverable init promises), and restored `examples/nextjs` as a clean SSR + CSR tester.
- Removed all UI adapter packages (`*-vanilla`, `*-react`, `*-vue`, `*-svelte`), `ui-core`, `conformance`, and legacy Vite framework examples (`examples/{vanilla,react,vue,svelte}`), leaving only the 3 zero-dependency cores (`@zealakit/media-{image,video,audio}`), 7 native Rust crates, `examples/node-ai`, and `examples/nextjs`.
- Initial `@zealakit/media` Rust/Wasm cores (`media-image`, `media-video`, `media-audio`), AI `/tools`, and conformance verification.
- Added Creative Studio, Privacy Sanitization & Smart DSP Pipelines: image adjustments (`brightness`/`contrast`/`saturation`/`sharpen`/`grayscale`), ROI redaction (`redactImageRegions`, `<ImageRedactionBox>`), Vision-AI grid (`compositeImageGrid`), multi-cut video splicing (`spliceVideo`, `<VideoSegmentTrack>`), `.srt`/`.vtt` subtitles, Animated WebP/GIF export (`exportVideoAnimation`), EBU R128 loudness & biquad cleanup (`measureLoudness`, `normalizeAudio`), speaker-turn hints (`detectSpeakerHints`), and `ReadableStream` ingestion (`probeImageStream`, `probeVideoStream`, `probeAudioStream`, `splitAudioStreamForStt`).
- Added `assignAudioToVideo` and `media_video_assign_audio` to replace or add audio tracks onto MP4/MOV video with pure-Rust zero-reencode muxing (M4A/MP4/MOV, ADTS AAC, MP3) and optional WebCodecs AAC fallback for WAV/OGG.
- Prepared dual `crates.io` (`zealakit-media`, `zealakit-media-common`, `zealakit-media-image`, `zealakit-media-image-avif`, `zealakit-media-image-svg`, `zealakit-media-video`, `zealakit-media-audio`) and `npm` distribution by gating linear-memory Wasm exports behind `--features wasm-abi`, exposing native Rust helpers + `MediaError` (`Display`/`Error`), and adding `pnpm cargo:check`.
- Phase 5 Media Intelligence, Studio Editing & Pipeline Runtime:
  - Per-core `run*Pipeline` & `run*Batch`, throttled `onProgress`, `maxMemoryBytes`/`maxQueuedJobs` backpressure (`MD1008_CONCURRENCY_LIMIT_EXCEEDED`), and per-job `timeoutMs` watchdogs (`MD1009_OPERATION_TIMEOUT`).
  - Selective `MetadataPolicy` (`retainFields`, `stripSensitive`, unconditional redaction strip), `analyzeImage` (palette, ThumbHash/LQIP, `dhash64`/`phash64` + `compareImageFingerprints`), lazy sandboxed SVG rasterizer (`crates/media-image-svg-wasm`, `rasterizeVector`, `MD2008`), polygon/ellipse redaction masks (`MD2009`), and standardized `ImageOperationVerification`.
  - Video `validateSubtitles`, safe `Canvas2D` `burnSubtitlesOnFrame`, `evaluateFrameQuality` / `qualityFilter`, self-contained `buildVideoContactSheet`, and `probeVideo` v2 (`effectiveFps`, `isVfr`, `totalFrames`, `avgGopFrames`, `colorInfo`, `subtitleTracks`, `chapters`).
  - Audio FLAC/M4A/WebM probing + `registerAudioCodecAdapter` / `getAudioCapabilities`, VAD-gated `enhanceSpeech`, and AI-ready `analyzeAudioSegments`.
  - Interactive studio UI primitives (`ImageMaskOverlay`, `ImageMaskVertex`, `VideoTimelineRuler`, `VideoScrubber`, `VideoChapterMarkers`, `AudioTimeRuler`, `AudioPlayhead`, `AudioSegmentNav`) across `vanilla`, `react`, `vue`, and `svelte`, plus 24 total AI `/tools`.

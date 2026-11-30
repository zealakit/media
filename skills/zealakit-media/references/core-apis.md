# Core TypeScript APIs, Pipelines & Error Codes

All core packages (`@zealakit/media-image`, `@zealakit/media-video`, `@zealakit/media-audio`) have `"dependencies": {}` and `"peerDependencies": {}`.

Common input & option types across all three cores:

- `MediaInput`: `Uint8Array | ArrayBuffer | Blob | File`
- `WasmSource`: `WebAssembly.Module | BufferSource | URL | string`
- `MediaCallOptions`: `{ signal?: AbortSignal, limits?: MediaSafetyLimits, onProgress?: (ev: MediaProgressEvent) => void, timeoutMs?: number }` (Image also supports `worker?: boolean | "auto"` and `transferInput?: boolean`)
- `MediaRuntimeConfig`: `{ worker?, maxWorkers?, idleTimeoutMs?, workerUrl?, maxConcurrency?, maxQueuedJobs?, backpressureStrategy?: "queue" | "reject", maxMemoryBytes?, defaultTimeoutMs? }`

---

## 1. `@zealakit/media-image`

### Exports

- **Runtime & Wasm:** `initImageWasm(source?)`, `initImageSvgWasm(source?)`, `configureImageRuntime(config)`, `disposeImageWorkers()`, `getImageCapabilities()`, `registerImageCodecAdapter(adapter)`
- **Inspect & Analyze:** `probeImage(input, opts?)`, `probeImageStream(stream, opts?)`, `analyzeImage(input, opts?)`, `compareImageFingerprints(a, b)`, `decodeImageToRgba(input, opts?)`
- **Transform & Redact:** `transformImage(input, opts)`, `resizeImage(input, resize, opts?)`, `cropImage(input, rect, opts?)`, `rotateImage(input, deg, opts?)`, `flipImage(input, h, v, opts?)`, `convertImage(input, format, opts?)`, `compressImage(input, opts?)`, `stripImageMetadata(input, opts?)`, `compositeWatermark(input, watermark, opts?)`, `compositeImageGrid(inputs, opts?)`, `redactImageRegions(input, regions, opts?)`, `optimizeImageForAi(input, opts?)`, `rasterizeVector(svgInput, opts?)`
- **Pipelines & Batch:** `runImagePipeline(input, { steps, ...callOpts })`, `runImageBatch(inputs, transformAndBatchOptions)`

### `ImagePipelineStep` Union

```ts
type ImagePipelineStep =
  | { readonly op: "orient" }
  | { readonly op: "crop"; readonly rect: CropRect }
  | { readonly op: "resize"; readonly options: ResizeOptions }
  | { readonly op: "adjust"; readonly adjustments: ImageAdjustments }
  | { readonly op: "redact"; readonly regions: readonly ImageRedactionRegion[] }
  | { readonly op: "watermark"; readonly watermark: WatermarkOptions }
  | { readonly op: "metadata"; readonly policy: MetadataPolicy }
  | { readonly op: "encode"; readonly format: "webp" | "jpeg" | "png" | "avif"; readonly quality?: number }
  | { readonly op: "optimizeForAi"; readonly options?: OptimizeForAiOptions };
```

### Selective Metadata & Self-Verification

```ts
type MetadataRetainField = "icc" | "copyright" | "artist" | "description" | "orientation";
type MetadataPolicy = {
  readonly stripAll?: boolean;
  readonly preserveIcc?: boolean;
  readonly stripSensitive?: boolean; // strips GPS, device serials, IFD1 thumbnails
  readonly retainFields?: readonly MetadataRetainField[];
};
```

`ImageTransformResult` optionally populates:
- `metadataReport`: `{ metadataStripped, gpsStripped, deviceTagsStripped, ifd1ThumbnailStripped, retainedFields, strippedFields }`
- `verification`: `{ outputWidth, outputHeight, inputByteLength, outputByteLength, compressionRatio, metadataStripped, gpsStripped, retainedMetadataFields, redactedRegionCount, redactionVerified, outputFormat }`

---

## 2. `@zealakit/media-video`

### Exports

- **Runtime & Wasm:** `initVideoWasm(source?)`, `configureVideoRuntime(config)`, `disposeVideoWorkers()`, `getVideoCapabilities()`, `registerVideoCodecAdapter(adapter)`
- **Probe & Frames:** `probeVideo(input, opts?)`, `probeVideoStream(stream, opts?)`, `extractVideoFrames(input, opts)`, `evaluateFrameQuality(rgba, width, height, filter?)`, `generateFilmstrip(...)`, `buildVideoContactSheet(input, opts?)`
- **Edit & Audio Mux:** `trimVideo(input, opts)`, `spliceVideo(input, opts)`, `demuxAudioTrack(input, opts?)`, `assignAudioToVideo(videoInput, audioInput, opts?)`, `exportVideoAnimation(input, opts?)`
- **Subtitles:** `parseSubtitles(text)`, `validateSubtitles(cues, opts?)`, `remapSubtitles(cues, keptSegments)`, `formatSubtitles(cues, "srt" | "vtt")`, `burnSubtitlesOnFrame(rgba, w, h, cues, timestampMs, opts?)`
- **Pipelines & Batch:** `runVideoPipeline(input, steps, opts?)`, `runVideoBatch(inputs, fn, batchOpts?)`

### `VideoPipelineStep` Union

```ts
type VideoPipelineStep =
  | { readonly op: "trim"; readonly options: VideoTrimOptions }
  | { readonly op: "splice"; readonly options: SpliceVideoOptions }
  | { readonly op: "assignAudio"; readonly audioInput: MediaInput; readonly options?: AssignAudioOptions }
  | { readonly op: "muxSubtitles"; readonly cues: readonly SubtitleCue[]; readonly language?: string };
```

---

## 3. `@zealakit/media-audio`

### Exports

- **Runtime & Wasm:** `initAudioWasm(source?)`, `configureAudioRuntime(config)`, `disposeAudioWorkers()`, `getAudioCapabilities()`, `registerAudioEncoderAdapter(adapter)`, `registerAudioContainerDecoder(decoder)`, `registerAudioCodecAdapter(adapter)`
- **Probe & Analyze:** `probeAudio(input, opts?)`, `probeAudioStream(stream, opts?)`, `measureLoudness(input, opts?)`, `detectSilence(input, opts?)`, `detectSpeakerHints(input, opts?)`, `analyzeAudioSegments(input, opts?)`, `computeWaveformPeaks(input, opts?)`
- **Process & STT Split:** `convertAudio(input, opts)`, `normalizeAudio(input, opts?)`, `enhanceSpeech(input, opts?)`, `trimSilence(input, opts?)`, `splitAudioForStt(input, opts?)`, `splitAudioStreamForStt(stream, opts?)`
- **Pipelines & Batch:** `runAudioPipeline(input, steps, opts?)`, `runAudioBatch(inputs, fn, batchOpts?)`

### `AudioPipelineStep` Union

```ts
type AudioPipelineStep =
  | { readonly op: "trimSilence"; readonly options?: TrimSilenceOptions }
  | { readonly op: "enhanceSpeech"; readonly options?: SpeechEnhanceOptions }
  | { readonly op: "normalize"; readonly options?: NormalizeAudioOptions }
  | { readonly op: "convert"; readonly options: ConvertAudioOptions };
```

---

## 4. Complete `MediaError` Code Reference

Every failure throws/returns `MediaError` with `{ code, domain, recoverable, message, details }`.

### Runtime Errors (`MD1xxx`)

| Code | Cause & Recovery |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | Input buffer empty or truncated; reject or re-upload |
| `MD1002_UNSUPPORTED_FORMAT` | Unrecognized container/header; check supported formats or plug adapter |
| `MD1003_INPUT_TOO_LARGE` | Exceeds `limits.maxInputBytes`; compress/split input or raise limit safely |
| `MD1004_WASM_TRAP` | Unexpected Wasm/runtime trap |
| `MD1005_ABORTED` | Cancelled via `AbortSignal` (`recoverable: true`) |
| `MD1006_INVALID_TOOL_ARGS` | Malformed args, nesting > 16, or forbidden `__proto__`/`constructor`/`prototype` key |
| `MD1007_WASM_INIT_FAILED` | Failed to load/instantiate `.wasm` (check `init*Wasm(source)` URL/CSP) |
| `MD1008_CONCURRENCY_LIMIT_EXCEEDED` | Queue full under `backpressureStrategy: "reject"` (`recoverable: true`; retry with backoff) |
| `MD1009_OPERATION_TIMEOUT` | Exceeded `timeoutMs` or `defaultTimeoutMs` |

### Image Errors (`MD2xxx`)

| Code | Cause & Recovery |
| --- | --- |
| `MD2001_DIMENSIONS_EXCEEDED` | Exceeds `limits.maxDimension` or `limits.maxPixels` |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | Raw SVG passed to raster API; call `rasterizeVector()` instead |
| `MD2003_HEIC_UNSUPPORTED` | HEIC container without browser decode fallback / custom adapter |
| `MD2004_CORRUPT_IMAGE` | Corrupt pixel stream or header |
| `MD2005_INVALID_CROP_RECT` | Zero-sized or out-of-bounds crop rectangle |
| `MD2006_TARGET_SIZE_UNREACHABLE` | `optimizeImageForAi` cannot fit `maxBytes` at `minQuality` |
| `MD2007_INVALID_GRID_SPEC` | Invalid columns/dimensions in `compositeImageGrid` |
| `MD2008_SVG_RASTERIZE_UNSAFE` | Unsafe `<script>`, event attribute, external resource, or invalid SVG XML |
| `MD2009_INVALID_MASK_POLYGON` | Redaction polygon has `< 3` vertices |

### Video Errors (`MD3xxx`)

| Code | Cause & Recovery |
| --- | --- |
| `MD3001_INVALID_CONTAINER` | Corrupt or non-MP4/MOV/WebM/MKV container |
| `MD3002_ENCRYPTED_MEDIA` | DRM/encrypted tracks are unsupported |
| `MD3003_CODEC_UNSUPPORTED` | Codec needs browser WebCodecs or `registerVideoCodecAdapter()` |
| `MD3004_WEBCODECS_UNAVAILABLE` | `accurate` trim or `uniform`/`interval`/`scene-delta` frames requested without WebCodecs; fallback to `"keyframe"` / `"keyframes"` |
| `MD3005_INVALID_TRIM_RANGE` | `startMs >= endMs`, negative, or past end |
| `MD3006_INVALID_SUBTITLE_FORMAT` | Neither valid SRT nor WebVTT |
| `MD3007_SUBTITLE_CUES_INVALID` | Overlapping/reversed/out-of-bounds cues detected |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | Animated GIF/WebP exceeds `maxBytes` |
| `MD3009_AUDIO_ASSIGN_INVALID` | Incompatible audio track/offset options |

### Audio Errors (`MD4xxx`) & UI Errors (`MD5xxx`)

| Code | Cause & Recovery |
| --- | --- |
| `MD4001_INVALID_AUDIO` | Corrupt or unreadable audio bitstream |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | Outside `[8000, 192000]` Hz |
| `MD4003_ENCODER_UNAVAILABLE` | Output format (`mp3`) needs `registerAudioEncoderAdapter()` |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` smaller than minimum frame |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` outside `[-40, -5]` LUFS |
| `MD5001_MISSING_CONTEXT` | UI sub-component rendered outside its `*Root` provider |
| `MD5002_INVALID_AS_CHILD` | `asChild` used without a single valid element child |

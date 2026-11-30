---
name: zealakit-media
description: Process images, video, and audio locally with zero external runtime dependencies via @zealakit/media-* Rust/Wasm cores, multi-step pipelines & bounded batches, AI /tools (OpenAI, Gemini, Anthropic, MCP), zero-style headless React/Vue/Svelte/Vanilla UI primitives, and native Rust crates.
---

# `@zealakit/media` Usage Guide

Standalone, deterministic **Rust + WebAssembly** media toolkit running in browsers, Node.js (`>=20`), Web Workers, AI agent toolchains, and native Rust binaries (`1.0.0-beta.1`, MIT). No `ffmpeg` CLI and no native C++ compilation required.

---

## 1. When to Use Which Package

### TypeScript / JavaScript Cores (`"dependencies": {}`)

| Task | Package | Highlights |
| --- | --- | --- |
| Resize, crop, EXIF orient, selective metadata retention, PII redaction, palettes/ThumbHash/hashes, SVG -> PNG/WebP, Vision-AI compression | `@zealakit/media-image` (+ `/tools`) | JPEG, PNG, WebP R/W, lazy AVIF encode, lazy SVG 1.1 rasterizer, `runImagePipeline`, `runImageBatch`, 7 AI tools |
| MP4/MOV/WebM/MKV probe (HDR/FPS/chapters), zero-reencode trim & splice, frame extract, contact sheets, SRT/VTT subtitles, GIF/Animated WebP | `@zealakit/media-video` (+ `/tools`) | Pure-Rust ISO-BMFF container edits, optional WebCodecs/adapter pixel decode, `runVideoPipeline`, `runVideoBatch`, 9 AI tools |
| WAV/MP3/OGG/FLAC/M4A probe, resample, EBU R128 loudness, speech enhancement, silence trim, speaker-turn hints, STT/Whisper chunks | `@zealakit/media-audio` (+ `/tools`) | WAV/OGG encode (+ adapter for MP3), `enhanceSpeech`, `analyzeAudioSegments`, `splitAudioForStt`, 8 AI tools |

### Headless UI Adapters (Zero CSS, `asChild` Polymorphic)

Requires `@zealakit/media-{domain}`, `@zealakit/ui-engine`, and your framework peer dep:

- **React (`"use client"`):** `@zealakit/media-image-react`, `@zealakit/media-video-react`, `@zealakit/media-audio-react`
- **Vue 3 (pure `.ts` `h()`):** `@zealakit/media-image-vue`, `@zealakit/media-video-vue`, `@zealakit/media-audio-vue`
- **Svelte 5 (`$props()`, `child` snippets):** `@zealakit/media-image-svelte`, `@zealakit/media-video-svelte`, `@zealakit/media-audio-svelte`
- **Vanilla DOM (`create*` + `destroy()`):** `@zealakit/media-image-vanilla`, `@zealakit/media-video-vanilla`, `@zealakit/media-audio-vanilla`

### Native Rust Crates (`crates.io`, `1.0.0-beta.1`)

- **Umbrella crate:** `zealakit-media` (`default = ["image", "video", "audio"]`, `full = ["image", "avif", "svg", "video", "audio"]`)
- **Single-purpose sub-crates:** `zealakit-media-common`, `zealakit-media-image`, `zealakit-media-image-avif`, `zealakit-media-image-svg`, `zealakit-media-video`, `zealakit-media-audio`

---

## 2. Quick-Start Recipes

All core JS functions accept `MediaInput = Uint8Array | ArrayBuffer | Blob | File`.

### Image (`@zealakit/media-image`)

```ts
import {
  analyzeImage,
  optimizeImageForAi,
  rasterizeVector,
  redactImageRegions,
  runImagePipeline,
} from "@zealakit/media-image";

// 1. Deterministic pipeline: auto-orient -> resize -> strip GPS/camera tags while keeping copyright -> encode WebP
const clean = await runImagePipeline(imageBytes, {
  steps: [
    { op: "orient" },
    { op: "resize", options: { width: 1200, fit: "inside" } },
    {
      op: "metadata",
      policy: { stripSensitive: true, retainFields: ["copyright", "orientation"] },
    },
    { op: "encode", format: "webp", quality: 82 },
  ],
});
// Inspect self-verification report: clean.verification?.gpsStripped, compressionRatio, redactionVerified

// 2. Shrink & clean for Vision-AI under byte/dimension limits
const aiReady = await optimizeImageForAi(imageBytes, { preset: "vision-high" });

// 3. Permanent PII redaction (rect, ellipse, or polygon) + full EXIF strip
const redacted = await redactImageRegions(
  imageBytes,
  [{ x: 0.1, y: 0.1, width: 0.3, height: 0.2, unit: "normalized", mode: "pixelate" }],
  { format: "webp" },
);

// 4. Palette + ThumbHash + perceptual duplicate hashes (dhash64 / phash64)
const analysis = await analyzeImage(imageBytes, {
  paletteMaxColors: 5,
  placeholderKind: "thumbhash",
  fingerprints: true,
});

// 5. Rasterize untrusted/static SVG safely via lazy sidecar
const png = await rasterizeVector(svgBytes, { format: "png", width: 512 });
```

### Video (`@zealakit/media-video`)

```ts
import {
  buildVideoContactSheet,
  extractVideoFrames,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  runVideoPipeline,
  spliceVideo,
  trimVideo,
  validateSubtitles,
} from "@zealakit/media-video";

const info = await probeVideo(mp4Bytes);
const trimmed = await trimVideo(mp4Bytes, { startMs: 5_000, endMs: 15_000, mode: "keyframe" });
const spliced = await spliceVideo(mp4Bytes, {
  keepSegments: [
    { startMs: 0, endMs: 4_000 },
    { startMs: 10_000, endMs: 18_000 },
  ],
});

// Subtitle validate -> remap across kept segments -> format VTT
const cues = parseSubtitles(srtText);
const validated = validateSubtitles(cues, { durationMs: info.durationMs, autoResolveOverlaps: true });
const vtt = formatSubtitles(remapSubtitles(validated.normalizedCues, [{ startMs: 10_000, endMs: 18_000 }]), "vtt");

// Frames & timestamped Vision-AI contact sheet (keyframes work without WebCodecs)
const frames = await extractVideoFrames(mp4Bytes, { strategy: "keyframes", count: 4, format: "webp" });
const sheet = await buildVideoContactSheet(mp4Bytes, { strategy: "keyframes", count: 6, columns: 3, showTimestamps: true });

// Chained edits with AbortSignal & progress
const pipelined = await runVideoPipeline(mp4Bytes, [
  { op: "trim", options: { startMs: 1_000, endMs: 12_000, mode: "keyframe" } },
  { op: "assignAudio", audioInput: wavBytes, options: { mode: "replace", fit: "shortest" } },
]);
```

### Audio (`@zealakit/media-audio`)

```ts
import {
  analyzeAudioSegments,
  computeWaveformPeaks,
  enhanceSpeech,
  normalizeAudio,
  probeAudio,
  runAudioPipeline,
  splitAudioForStt,
} from "@zealakit/media-audio";

const info = await probeAudio(audioBytes);
const normalized = await normalizeAudio(audioBytes, { targetLufs: -16, highPassHz: 80 });
const enhanced = await enhanceSpeech(audioBytes, { targetLufs: -16, format: "wav" });

const pipelineOut = await runAudioPipeline(audioBytes, [
  { op: "trimSilence", options: { mode: "edges" } },
  { op: "enhanceSpeech", options: { targetLufs: -16 } },
  { op: "convert", options: { format: "wav", sampleRate: 16_000, channels: 1 } },
]);

// Whisper / STT silence-valley chunking
const stt = await splitAudioForStt(pipelineOut.data, {
  format: "wav",
  sampleRate: 16_000,
  channels: 1,
  maxChunkDurationMs: 30_000,
});

const segments = await analyzeAudioSegments(audioBytes);
const peaks = await computeWaveformPeaks(audioBytes, { buckets: 200 });
```

### Batch Execution, Progress, Cancellation & Runtime Limits

Note the signature difference between Image and Video/Audio batches:

```ts
import { configureImageRuntime, disposeImageWorkers, runImageBatch } from "@zealakit/media-image";
import { runAudioBatch, splitAudioForStt } from "@zealakit/media-audio";

configureImageRuntime({ maxConcurrency: 2, maxQueuedJobs: 16, backpressureStrategy: "queue" });

// Image batch takes options directly (no callback)
const imgBatch = await runImageBatch(imageList, {
  resize: { width: 800, fit: "inside" },
  format: "webp",
  concurrency: 2,
  timeoutMs: 10_000,
  signal: abortController.signal,
  onProgress: (ev) => console.log(ev.stage, ev.progress),
});

// Video/Audio batches take a per-item callback (input, options) => Promise<T>
const sttBatch = await runAudioBatch(audioList, (item, opts) => splitAudioForStt(item, opts), {
  concurrency: 2,
});
```

### AI Agent `/tools` Integration

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toOpenAiTools,
} from "@zealakit/media-image/tools";

const imageExecutor = createMediaToolExecutor({
  getBytes: async (ref) => store.get(ref)!,
  putBytes: async (bytes, meta) => saveBytes(bytes, meta.mimeType),
});

const tools = toOpenAiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
const result = await imageExecutor.execute("media_image_optimize_for_ai", {
  fileRef: "img_1",
  preset: "vision-high",
});
```

> Watch the slight `/tools` API difference between Image vs Video/Audio! See [AI Tools Reference](./references/ai-tools.md).

---

## 3. Critical Rules & Common Pitfalls

1. **SVG fails with `MD2002_VECTOR_SVG_NOT_ALLOWED` in `probeImage` / `transformImage`:**
   - Intentional security boundary. Always call `rasterizeVector(svgBytes, { format: "png" | "webp" | "jpeg" })` first; it loads the sandboxed SVG sidecar (`initImageSvgWasm()` if preloading).
2. **Node CLI / Tests Hanging or Worker Bundler Issues:**
   - Browsers default to `worker: "auto"` (Web Workers). In Node scripts/tests or strict bundlers, either pass `{ worker: false }` / `configure*Runtime({ worker: false })`, or call `disposeImageWorkers()` / `disposeVideoWorkers()` / `disposeAudioWorkers()` when done.
3. **Pixel Video Decoding Outside WebCodecs (`MD3004_WEBCODECS_UNAVAILABLE`):**
   - `trimVideo({ mode: "accurate" })`, `extractVideoFrames({ strategy: "uniform" | "interval" | "scene-delta" })`, and `exportVideoAnimation` from compressed MP4 require WebCodecs in the browser OR a custom decoder via `registerVideoCodecAdapter()`. In headless/Node environments without WebCodecs, use `mode: "keyframe"` (or `fallbackToKeyframe: true`) and `strategy: "keyframes"`.
4. **MP3 Encoding (`MD4003_ENCODER_UNAVAILABLE`):**
   - Built-in audio encoders cover `wav` and `ogg`. Outputting `format: "mp3"` requires registering an external encoder via `registerAudioEncoderAdapter()`.
5. **`image/tools` vs `video/tools` & `audio/tools` API Difference:**
   - `image/tools`: `createMediaToolExecutor(...)` returns `{ tools, execute }` (call `executor.execute(name, args)`), `putBytes` receives `(bytes, meta)`, and `toOpenAiTools(MEDIA_IMAGE_TOOL_DEFINITIONS)` requires passing the tools array.
   - `video/tools` & `audio/tools`: `createMediaToolExecutor(...)` returns an `execute(name, args)` function directly, `putBytes` receives `(bytes, mimeType: string)`, and `toOpenAiTools()` / `toGeminiTools()` / `toAnthropicTools()` / `toMcpTools()` default to `VIDEO_TOOL_DEFINITIONS` / `AUDIO_TOOL_DEFINITIONS`.
6. **UI Adapter Hygiene:**
   - Always import `@zealakit/ui-engine` only via its public entrypoints when extending adapters. Use `asChild` (`+ child` snippet in Svelte 5), pure `.ts` `defineComponent` + `h()` in Vue (no `.vue` library source files), and call `.destroy()` on Vanilla controllers. Style via `[data-slot="..."]` and `--media-*` CSS vars; never inject raw HTML strings.
7. **Structured Error Handling:**
   - Catch `err instanceof MediaError` and branch on `err.code` (`MD1001`–`MD5002`) and `err.recoverable`. Never guess or swallow unrecovered errors.

---

## 4. Detailed References

Load only the reference file needed for your task:

- **Core TS APIs, Pipelines, Runtime Config, Wasm Init & Error Codes:** [references/core-apis.md](./references/core-apis.md)
- **24 AI `/tools` Catalog & LLM Provider Adapters (OpenAI/Gemini/Anthropic/MCP):** [references/ai-tools.md](./references/ai-tools.md)
- **Headless UI Primitives, Framework Patterns, `data-slot` & `--media-*` Styling:** [references/ui-adapters.md](./references/ui-adapters.md)
- **Native Rust Umbrella & Domain Crates + Feature Flags:** [references/rust-crates.md](./references/rust-crates.md)

# @zealakit/media-video

[English](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md)

Zero-dependency Rust + WebAssembly video inspection, keyframe/accurate trimming, multi-segment splicing, frame extraction, contact sheets, subtitles, and GIF/Animated WebP export.

Status: **`1.0.0-beta.3` — beta pre-release; APIs may change until `1.0.0`.** Containers: MP4, MOV, WebM, MKV (probe); MP4/MOV lossless container edits; GIF89a & Animated WebP export. Node runtime: `>=20` (`"dependencies": {}`). License: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> In browsers, `@zealakit/media-video` uses WebCodecs automatically when available (`getVideoCapabilities()`) for `accurate` trim and `uniform`/`interval`/`scene-delta` frames. In Node or headless environments without WebCodecs, use `mode: "keyframe"` / `strategy: "keyframes"`, pass `fallbackToKeyframe: true`, or plug in a custom decoder via `registerVideoCodecAdapter()`.

---

## Install

```bash
npm install @zealakit/media-video
```

---

## Quick Start

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  assignAudioToVideo,
  buildVideoContactSheet,
  extractVideoFrames,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  spliceVideo,
  trimVideo,
  validateSubtitles,
} from "@zealakit/media-video";

const mp4 = new Uint8Array(await readFile("demo.mp4"));

// 1. Probe container, tracks, effective FPS, HDR metadata, and keyframe positions
const info = await probeVideo(mp4);
console.log(info.container, `${info.width}x${info.height}`, info.durationMs, info.chapters);

// 2. Fast zero-reencode keyframe trim (5s -> 15s)
const trimmed = await trimVideo(mp4, {
  startMs: 5_000,
  endMs: 15_000,
  mode: "keyframe",
});
await writeFile("trimmed.mp4", trimmed.data);

// 3. Remove a middle section or keep multiple highlight clips
const spliced = await spliceVideo(mp4, {
  keepSegments: [
    { startMs: 0, endMs: 4_000 },
    { startMs: 10_000, endMs: 18_000 },
  ],
});

// 4. Parse, validate overlaps, remap to kept segments, and export VTT
const rawSrt = "1\n00:00:01,000 --> 00:00:03,500\nIntro scene\n";
const cues = parseSubtitles(rawSrt);
const checked = validateSubtitles(cues, { durationMs: info.durationMs, autoResolveOverlaps: true });
const shifted = remapSubtitles(checked.normalizedCues, [{ startMs: 10_000, endMs: 18_000 }]);
const vtt = formatSubtitles(shifted, "vtt");

// 5. Extract representative keyframes (or uniform/scene-delta frames via WebCodecs or adapter)
const frames = await extractVideoFrames(mp4, {
  strategy: "keyframes",
  count: 4,
  format: "webp",
  maxDimension: 640,
});

// 6. Generate a single timestamped Vision-AI contact sheet WebP
const sheet = await buildVideoContactSheet(mp4, {
  strategy: "keyframes",
  count: 6,
  columns: 3,
  showTimestamps: true,
});
await writeFile("contact-sheet.webp", sheet.data);
```

---

## API Overview

### Inspection & Frame Extraction

| Function | Description |
| --- | --- |
| `probeVideo(input, options?)` | Parse MP4/MOV/WebM/MKV headers, tracks, HDR flags, rotation, chapters, and keyframes |
| `probeVideoStream(stream, options?)` | Probe metadata progressively from a `ReadableStream<Uint8Array>` |
| `extractVideoFrames(input, options)` | Extract frames using `timestamps`, `uniform`, `interval`, `keyframes`, or `scene-delta` |
| `evaluateFrameQuality(rgba, width, height, filter?)` | Score frame brightness/sharpness to filter black or blurry frames |
| `buildVideoContactSheet(input, options?)` | Tile extracted frames into a single WebP contact sheet with optional timestamps |
| `getVideoCapabilities()` | Check WebCodecs and registered codec adapter availability |

### Editing, Audio Muxing & Export

| Function | Description |
| --- | --- |
| `trimVideo(input, options)` | Trim between `startMs` and `endMs` (`mode: "keyframe"` lossless or `"accurate"` re-encode) |
| `spliceVideo(input, options)` | Multi-segment cut/join via `keepSegments` or `removeSegments` |
| `demuxAudioTrack(input, options?)` | Extract an embedded audio track into standalone AAC/Opus/WAV bytes |
| `assignAudioToVideo(videoInput, audioInput, options?)` | Replace or add an audio track with `trim-audio`, `loop-audio`, `shortest`, or `keep-all` fit |
| `exportVideoAnimation(input, options?)` | Export an animated `webp` or `gif` under a `maxBytes` budget |

### Subtitles, Pipelines, Batch & Runtime

| Function | Description |
| --- | --- |
| `parseSubtitles(text)` | Auto-detect and parse `.srt` or `.vtt` subtitles into typed cues |
| `validateSubtitles(cues, options?)` | Detect overlaps, reversed timestamps, and out-of-bounds cues (optional auto-fix) |
| `remapSubtitles(cues, keptSegments)` | Re-time subtitles after trimming or splicing video segments |
| `formatSubtitles(cues, format)` | Serialize cues back into `"srt"` or `"vtt"` text |
| `burnSubtitlesOnFrame(rgba, width, height, cues, timestampMs, options?)` | Render active subtitle text onto a raw RGBA frame buffer |
| `runVideoPipeline(input, steps, options?)` | Chain `trim`, `splice`, `assignAudio`, and `muxSubtitles` steps with progress & `AbortSignal` |
| `runVideoBatch(inputs, fn, options?)` | Concurrent batch execution with backpressure and failure isolation |
| `initVideoWasm(source?)` / `configureVideoRuntime(config)` / `disposeVideoWorkers()` | Custom Wasm initialization and worker pool controls |
| `registerVideoCodecAdapter(adapter)` | Register a custom software/hardware frame decoder/encoder |

---

## AI Agent Tools (`@zealakit/media-video/tools`)

Provides **9 JSON-schema tools** plus `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools`, and `toMcpTools`:

- `media_video_inspect`
- `media_video_trim`
- `media_video_extract_frames`
- `media_video_demux_audio`
- `media_video_splice`
- `media_video_export_animation`
- `media_video_assign_audio`
- `media_video_subtitles`
- `media_video_contact_sheet`

```ts
import {
  VIDEO_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toGeminiTools,
} from "@zealakit/media-video/tools";

const execute = createMediaToolExecutor({
  getBytes: async (ref) => loadFromStorage(ref),
  putBytes: async (bytes, mimeType) => saveToStorage(bytes, mimeType),
});

const geminiTools = toGeminiTools(VIDEO_TOOL_DEFINITIONS);
const result = await execute("media_video_inspect", { fileRef: "clip_1" });
```

---

## Common Error Codes (`MediaError`)

| Code | Meaning |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Empty payload or input exceeds `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Operation cancelled or timed out |
| `MD3001_INVALID_CONTAINER` | Malformed or unsupported MP4/MOV/WebM container |
| `MD3002_ENCRYPTED_MEDIA` | DRM/encrypted video stream detected (unsupported) |
| `MD3003_CODEC_UNSUPPORTED` | Audio/video codec inside container not supported without adapter |
| `MD3004_WEBCODECS_UNAVAILABLE` | Pixel decode needed, but WebCodecs and custom codec adapter are unavailable |
| `MD3005_INVALID_TRIM_RANGE` | `startMs >= endMs` or negative/out-of-bounds range |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | Invalid SRT/VTT syntax or invalid subtitle cues |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | Animated GIF/WebP could not fit under `maxBytes` |
| `MD3009_AUDIO_ASSIGN_INVALID` | Audio track mismatch or invalid audio assignment options |

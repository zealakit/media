# @zealakit/media

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

Fast, zero-dependency **Rust + WebAssembly** toolkit for processing **images, videos, and audio** directly in the browser, Node.js, Edge/Workers, AI agent toolchains, or native Rust.

> **Why `@zealakit/media`?** No `ffmpeg` binary to install, no native C++ compilation (`node-gyp`), no network uploads required, and the same deterministic Rust core runs in browsers, servers, and native binaries.

- **Version:** `1.0.0-beta.1`
- **Runtime:** Node `>=20`, modern browsers, Web Workers, native Rust
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## 1. Which Package Should I Install?

Pick **only** the domain you need. Every core package is standalone with zero runtime npm dependencies (`"dependencies": {}`).

| What you want to do | Install | Highlights | Docs |
| --- | --- | --- | --- |
| Process images (resize, crop, AI optimization, PII redaction, color palette, SVG) | `npm install @zealakit/media-image` | JPEG, PNG, WebP, AVIF, SVG sidecar, `runImagePipeline`, `/tools` | [Image Docs](./packages/image/README.md) |
| Edit/inspect video (trim, splice, frame extraction, contact sheets, subtitles, GIF/WebP) | `npm install @zealakit/media-video` | MP4/MOV/WebM probe, zero-reencode cut, frame extract, SRT/VTT, `/tools` | [Video Docs](./packages/video/README.md) |
| Process audio & prepare speech for STT/Whisper (normalize, enhance, split chunks) | `npm install @zealakit/media-audio` | WAV/MP3/OGG/FLAC/M4A, EBU R128 loudness, speech enhance, STT split, `/tools` | [Audio Docs](./packages/audio/README.md) |
| Build accessible Image crop / compare / mask UI | `@zealakit/media-image-{react,vue,svelte,vanilla}` | Zero-style `data-slot` primitives (`asChild` supported) | [React](./packages/image-react/README.md) · [Vue](./packages/image-vue/README.md) · [Svelte](./packages/image-svelte/README.md) · [Vanilla](./packages/image-vanilla/README.md) |
| Build accessible Video timeline / trimmer UI | `@zealakit/media-video-{react,vue,svelte,vanilla}` | Scrubber, chapters, segment tracks, dual trim handles | [React](./packages/video-react/README.md) · [Vue](./packages/video-vue/README.md) · [Svelte](./packages/video-svelte/README.md) · [Vanilla](./packages/video-vanilla/README.md) |
| Build accessible Audio waveform / trimmer UI | `@zealakit/media-audio-{react,vue,svelte,vanilla}` | Waveform canvas, time ruler, playhead, speaker-turn nav | [React](./packages/audio-react/README.md) · [Vue](./packages/audio-vue/README.md) · [Svelte](./packages/audio-svelte/README.md) · [Vanilla](./packages/audio-vanilla/README.md) |
| Native Rust CLI / backend | `cargo add zealakit-media` | Single Rust facade crate (`image`, `video`, `audio`, `avif`, `svg`) | [Rust Crate Docs](./crates/zealakit-media/README.md) |

---

## 2. 5-Minute Quick Starts

Every processing function takes a `Uint8Array`, `ArrayBuffer`, `Blob`, or browser `File` as input.

### 2A. Image Processing (`@zealakit/media-image`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeImage,
  optimizeImageForAi,
  rasterizeVector,
  runImagePipeline,
} from "@zealakit/media-image";

const input = new Uint8Array(await readFile("photo.jpg"));

// 1. Multi-step pipeline: fix EXIF orientation, resize, keep copyright, strip GPS, save as WebP
const clean = await runImagePipeline(input, {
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
await writeFile("photo.webp", clean.data);
console.log("GPS stripped:", clean.metadataReport?.gpsStripped);

// 2. Shrink & clean an image under a strict Vision-AI token/byte budget
const aiReady = await optimizeImageForAi(input, { preset: "vision-high" });

// 3. Extract dominant colors, ThumbHash blur placeholder, and duplicate-detection hashes
const analysis = await analyzeImage(input, {
  paletteMaxColors: 5,
  placeholderKind: "thumbhash",
  fingerprints: true,
});

// 4. Safely convert a static SVG into PNG/WebP (loaded lazily in a sidecar Wasm module)
const svgBytes = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="64" cy="64" r="48" fill="#2563eb"/></svg>',
);
const png = await rasterizeVector(svgBytes, { format: "png", width: 512 });
```

### 2B. Video Processing (`@zealakit/media-video`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  extractVideoFrames,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  trimVideo,
} from "@zealakit/media-video";

const mp4 = new Uint8Array(await readFile("clip.mp4"));

// 1. Inspect container, tracks, FPS, HDR/color metadata, and keyframes without full decode
const info = await probeVideo(mp4);
console.log(`${info.width}x${info.height} @ ${info.fps}fps (${info.durationMs}ms)`);

// 2. Zero-reencode keyframe trim (5s to 15s)
const trimmed = await trimVideo(mp4, {
  startMs: 5_000,
  endMs: 15_000,
  mode: "keyframe",
});
await writeFile("clip-trimmed.mp4", trimmed.data);

// 3. Remap subtitles to match kept segments
const cues = parseSubtitles("1\n00:00:06,000 --> 00:00:08,500\nHello world!\n");
const shifted = remapSubtitles(cues, [{ startMs: 5_000, endMs: 15_000 }]);
const vttText = formatSubtitles(shifted, "vtt");

// 4. Grab 4 uniform WebP frames (in Node without WebCodecs, use strategy: "keyframes" or a codec adapter)
const frames = await extractVideoFrames(mp4, {
  strategy: "keyframes",
  count: 4,
  format: "webp",
  maxDimension: 640,
});
```

### 2C. Audio & Speech Preparation (`@zealakit/media-audio`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeAudioSegments,
  enhanceSpeech,
  probeAudio,
  splitAudioForStt,
} from "@zealakit/media-audio";

const wav = new Uint8Array(await readFile("podcast.wav"));

// 1. Inspect codec, sample rate, channels, duration
const info = await probeAudio(wav);
console.log(`${info.codec} ${info.sampleRate}Hz ${info.channels}ch ${info.durationMs}ms`);

// 2. Clean up voice recordings: balance segment loudness (-16 LUFS), reduce background floor, cap peaks
const enhanced = await enhanceSpeech(wav, { targetLufs: -16, format: "wav" });

// 3. Split long audio at natural silence valleys into Whisper/STT-safe 30s chunks
const stt = await splitAudioForStt(enhanced.data, {
  format: "wav",
  sampleRate: 16_000,
  channels: 1,
  maxChunkDurationMs: 30_000,
});
for (const chunk of stt.chunks) {
  await writeFile(`chunk-${chunk.index}.wav`, chunk.data);
}

// 4. Inspect speech vs silence segments + speaker-turn hints
const analysis = await analyzeAudioSegments(wav);
```

### 2D. Headless UI Primitives (React Example)

UI packages provide behavior, keyboard navigation, pointer dragging, ARIA attributes, and `data-slot` / CSS variables — you keep 100% control of the styling.

```bash
npm install @zealakit/media-image @zealakit/media-image-react @zealakit/ui-engine
```

```tsx
import {
  ImageCropBox,
  ImageCropHandle,
  ImageRoot,
} from "@zealakit/media-image-react";

export function AvatarCropper({ src }: { src: string }) {
  return (
    <ImageRoot aspectRatio={1} className="relative overflow-hidden select-none">
      <img src={src} alt="Upload preview" className="block w-full" />
      <ImageCropBox className="absolute border-2 border-white">
        <ImageCropHandle handle="nw" />
        <ImageCropHandle handle="ne" />
        <ImageCropHandle handle="sw" />
        <ImageCropHandle handle="se" />
      </ImageCropBox>
    </ImageRoot>
  );
}
```

See the UI adapter docs for [Vue 3](./packages/image-vue/README.md), [Svelte 5](./packages/image-svelte/README.md), and [Vanilla JS](./packages/image-vanilla/README.md), plus Video and Audio editors.

### 2E. AI Agent `/tools` (Gemini, OpenAI, Anthropic, MCP)

Each core package exports a sandboxed `/tools` subpath (`@zealakit/media-image/tools`, `@zealakit/media-video/tools`, `@zealakit/media-audio/tools`) with schema definitions and adapters for every major LLM SDK. Files stay on your storage host via `fileRef` — the model never handles raw binary buffers directly.

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toOpenAiTools,
} from "@zealakit/media-image/tools";

const store = new Map<string, Uint8Array>();

const executeTool = createMediaToolExecutor({
  getBytes: async (ref) => {
    const bytes = store.get(ref);
    if (!bytes) throw new Error(`Unknown fileRef: ${ref}`);
    return bytes;
  },
  putBytes: async (bytes) => {
    const ref = `mem_${store.size + 1}`;
    store.set(ref, bytes);
    return ref;
  },
});

// 1. Register tool schemas with OpenAI (or toGeminiTools / toAnthropicTools / toMcpTools)
const openAiTools = toOpenAiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);

// 2. When the model returns a tool call:
const result = await executeTool("media_image_optimize_for_ai", {
  fileRef: "mem_1",
  preset: "vision-high",
});
console.log(result);
```

There are **24 built-in AI tools** across the suite: **7 Image** + **9 Video** + **8 Audio**. See each core README for the full list.

### 2F. Native Rust (`zealakit-media`)

```toml
[dependencies]
zealakit-media = "1.0.0-beta.1"
```

```rust
use zealakit_media::image::{probe_image, transform_image, LimitsOpts, ResizeOpts, TransformOpts};

let meta = probe_image(&bytes, &LimitsOpts::default())?;
let out = transform_image(
    &bytes,
    None,
    &TransformOpts {
        resize: Some(ResizeOpts { width: Some(512), height: None, ..Default::default() }),
        ..Default::default()
    },
)?;
```

Need smaller compile times? Install only what you need (`zealakit-media-image`, `zealakit-media-video`, `zealakit-media-audio`, `zealakit-media-image-avif`, `zealakit-media-image-svg`, or `zealakit-media-common`). See [crates/zealakit-media/README.md](./crates/zealakit-media/README.md) for how each crate fits together.

---

## 3. Common Beginner Gotchas & Tips

- **Getting `MD2002_VECTOR_SVG_NOT_ALLOWED` on an `.svg` file?**
  `probeImage` and `transformImage` intentionally reject raw SVG so untrusted XML cannot sneak into raster pipelines. Call `rasterizeVector(svgBytes, { format: "png" })` first to validate and rasterize static SVG 1.1 safely.
- **Process hanging or worker errors in Node/tests?**
  In browsers, `worker: "auto"` offloads jobs onto a Web Worker pool automatically. In Node CLI tools or bundlers without module workers, pass `{ worker: false }` per call or configure globally:
  ```ts
  import { configureImageRuntime, disposeImageWorkers } from "@zealakit/media-image";
  configureImageRuntime({ worker: false });
  // Or if using workers, call disposeImageWorkers() before exiting
  ```
- **Need progress bars, cancellation, or memory caps?**
  Every core async call accepts `{ signal, timeoutMs, onProgress, limits }`:
  ```ts
  const ac = new AbortController();
  const res = await transformImage(bytes, {
    resize: { width: 800 },
    signal: ac.signal,
    timeoutMs: 10_000,
    onProgress: (ev) => console.log(`${ev.stage}: ${Math.round(ev.progress * 100)}%`),
  });
  ```
- **Custom CDN or strict CSP for `.wasm` files?**
  Call `initImageWasm(urlOrModule)` / `initVideoWasm(urlOrModule)` / `initAudioWasm(urlOrModule)` once at startup (and `initImageSvgWasm(...)` if you use `rasterizeVector`).
- **Handling failures predictably:**
  Check `err instanceof MediaError` and switch on `err.code` (`MD1001`..`MD5002`) and `err.recoverable`.

---

## 4. Runnable Examples

Ready-to-run projects live in [`examples/`](./examples):

- [`examples/vanilla`](./examples/vanilla) — Plain HTML/TypeScript DOM studio
- [`examples/react`](./examples/react) — Vite + React 19 headless media editors
- [`examples/vue`](./examples/vue) — Vite + Vue 3 pure-TS adapters
- [`examples/svelte`](./examples/svelte) — Vite + Svelte 5 runes + snippets
- [`examples/nextjs`](./examples/nextjs) — Next.js App Router (`"use client"` leaves)
- [`examples/node-ai`](./examples/node-ai) — Node.js AI pipeline & `/tools` demos

---

## 5. Contributing & Monorepo Commands

```bash
pnpm install                  # Install JS workspace dependencies
pnpm build                    # Build all TypeScript & Svelte packages (and bundle Wasm assets)
pnpm test                     # Run node:test suite across all packages
pnpm typecheck                # TypeScript & svelte-check verification
pnpm cargo:test               # Run native Rust unit & integration tests
pnpm format:check && pnpm lint
```

See [`CHANGELOG.md`](./CHANGELOG.md) for unreleased changes.

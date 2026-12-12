# @zealakit/media

[English](https://github.com/zealakit/media/blob/main/docs/overview/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/overview/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/overview/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/overview/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/overview/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/overview/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/overview/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/overview/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/overview/overview.de-DE.md)

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

Schnelles, abhängigkeitsfreies **Rust + WebAssembly**-Toolkit zur Verarbeitung von **Bildern, Videos und Audio** direkt im Browser, in Node.js, Edge/Workers, KI-Agent-Toolchains oder nativem Rust.

Status: **`1.0.0-beta.4` — Beta-Vorabversion; APIs können sich bis `1.0.0` ändern.** Laufzeit: Node `>=20`, moderne Browser, Web Workers, natives Rust. Lizenz: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> Kein `ffmpeg`-Binary zu installieren, keine native C++-Kompilierung (`node-gyp`), keine Netzwerk-Uploads erforderlich, und derselbe deterministische Rust-Kern läuft in Browsern, auf Servern und in nativen Binaries.

---

## 1. Which Package Should I Install?

Wählen Sie **nur** die benötigte Domäne. Jedes Kernpaket ist eigenständig ohne npm-Laufzeitabhängigkeiten (`"dependencies": {}`).

| Anwendungsfall | Installation | Highlights | Dokumentation |
| --- | --- | --- | --- |
| Bildverarbeitung (Größe ändern, Zuschneiden, KI-Optimierung, PII-Schwärzung, Farbpalette, SVG) | `npm install @zealakit/media-image` | JPEG, PNG, WebP, AVIF, SVG-Sidecar, `runImagePipeline`, `/tools` | [Image Docs](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md) |
| Video bearbeiten/prüfen (Trimmen, Spleißen, Frame-Extraktion, Kontaktbögen, Untertitel, GIF/WebP) | `npm install @zealakit/media-video` | MP4/MOV/WebM-Probe, verlustfreier Schnitt, Frame-Extraktion, SRT/VTT, `/tools` | [Video Docs](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md) |
| Audio verarbeiten & Sprache für STT/Whisper vorbereiten (Normalisieren, Verbessern, Aufteilen) | `npm install @zealakit/media-audio` | WAV/MP3/OGG/FLAC/M4A, EBU-R128-Lautheit, Sprachverbesserung, STT-Split, `/tools` | [Audio Docs](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md) |
| Natives Rust-CLI / Backend | `cargo add zealakit-media` | Einzelne Rust-Fassaden-Crate (`image`, `video`, `audio`, `avif`, `svg`) | [Rust Crate Docs](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) |

---

## 2. 5-Minute Quick Starts

Jede Verarbeitungsfunktion akzeptiert `Uint8Array`, `ArrayBuffer`, `Blob` oder ein Browser-`File` als Eingabe.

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

### 2D. AI Agent `/tools` (Gemini, OpenAI, Anthropic, MCP)

Jedes Kernpaket exportiert einen isolierten `/tools`-Unterpfad (`@zealakit/media-image/tools`, `@zealakit/media-video/tools`, `@zealakit/media-audio/tools`) mit Schema-Definitionen und Adaptern für jedes gängige LLM-SDK. Dateien bleiben über `fileRef` auf Ihrem Speicher-Host — das Modell verarbeitet niemals rohe Binärpuffer direkt.

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toOpenAiTools,
} from "@zealakit/media-image/tools";

const store = new Map<string, Uint8Array>();

const executor = createMediaToolExecutor({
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
const result = await executor.execute("media_image_optimize_for_ai", {
  fileRef: "mem_1",
  preset: "vision-high",
});
console.log(result);
```

Es gibt **24 integrierte KI-Tools** in der Suite: **7 Image** + **9 Video** + **8 Audio**. Die vollständige Liste finden Sie in der jeweiligen Paketübersicht.

### 2E. Native Rust (`zealakit-media`)

```toml
[dependencies]
zealakit-media = "1.0.0-beta.4"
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

Kürzere Kompilierzeiten gewünscht? Installieren Sie nur, was Sie brauchen (`zealakit-media-image`, `zealakit-media-video`, `zealakit-media-audio`, `zealakit-media-image-avif`, `zealakit-media-image-svg` oder `zealakit-media-common`). Wie die Crates zusammenspielen, zeigt [crates/zealakit-media/README.md](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md).

---

## 3. Common Beginner Gotchas & Tips

- **`MD2002_VECTOR_SVG_NOT_ALLOWED` bei einer `.svg`-Datei?** `probeImage` und `transformImage` lehnen rohes SVG absichtlich ab, damit kein nicht vertrauenswürdiges XML in Raster-Pipelines gelangt. Rufen Sie zuerst `rasterizeVector(svgBytes, { format: "png" })` auf, um statisches SVG 1.1 sicher zu validieren und zu rastern.
- **Prozess hängt oder Worker-Fehler in Node/Tests?** In Browsern lagert `worker: "auto"` Aufgaben automatisch auf einen Web-Worker-Pool aus. In Node-CLI-Tools oder Bundlern ohne Module-Worker übergeben Sie `{ worker: false }` pro Aufruf oder konfigurieren global:

  ```ts
  import { configureImageRuntime, disposeImageWorkers } from "@zealakit/media-image";
  configureImageRuntime({ worker: false });
  // Or if using workers, call disposeImageWorkers() before exiting
  ```

- **Fortschrittsbalken, Abbruch oder Speicherlimits benötigt?** Jeder asynchrone Kernaufruf akzeptiert `{ signal, timeoutMs, onProgress, limits }`:

  ```ts
  const ac = new AbortController();
  const res = await transformImage(bytes, {
    resize: { width: 800 },
    signal: ac.signal,
    timeoutMs: 10_000,
    onProgress: (ev) => console.log(`${ev.stage}: ${Math.round(ev.progress * 100)}%`),
  });
  ```

- **Eigenes CDN oder striktes CSP für `.wasm`-Dateien?** Rufen Sie beim Start einmal `initImageWasm(coreSource, avifSource?)` / `initImageSvgWasm(svgSource)` / `initVideoWasm(urlOrModule)` / `initAudioWasm(urlOrModule)` auf. Bild-Worker-Pools leiten konfigurierte `WasmSource`-Werte automatisch an erzeugte Worker weiter, und `initImageWasm` validiert `avifSource` bei Angabe sofort.
- **Genaues Video-Trimmen oder Nicht-Keyframe-Extraktion?** `trimVideo({ mode: "accurate" })` und `extractVideoFrames({ strategy: "uniform" | "interval" | "scene-delta" })` erfordern einen registrierten `VideoCodecAdapter` (`registerVideoCodecAdapter`) zum Demuxen und Dekodieren komprimierter Video-Frames (oder `fallbackToKeyframe: true` bei `trimVideo` für den Rückfall auf GOP-Keyframe-Trimmen).
- **Vorhersehbare Fehlerbehandlung:** Prüfen Sie `err instanceof MediaError` und verzweigen Sie anhand von `err.code` (`MD1001`..`MD4005`) sowie `err.recoverable`.

---

## 4. Runnable Examples

Sofort ausführbare Projekte liegen in [`examples/`](https://github.com/zealakit/media/blob/main/examples):

- [`examples/nextjs`](https://github.com/zealakit/media/blob/main/examples/nextjs) — Next.js App Router SSR + CSR Tester (`pnpm dev:nextjs`)
- [`examples/node-ai`](https://github.com/zealakit/media/blob/main/examples/node-ai) — Node.js KI-Pipeline & `/tools`-Demos

---

## 5. Contributing & Monorepo Commands

```bash
pnpm install                  # Install JS workspace dependencies
pnpm build                    # Build all TypeScript packages (and bundle Wasm assets)
pnpm test                     # Run node:test suite across all packages
pnpm typecheck                # TypeScript verification
cargo test --workspace        # Run native Rust unit & integration tests
pnpm format:check && pnpm lint
```

Unveröffentlichte Änderungen finden Sie in [`CHANGELOG.md`](https://github.com/zealakit/media/blob/main/CHANGELOG.md).

# @zealakit/media

[English](https://github.com/zealakit/media/blob/main/docs/overview/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/overview/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/overview/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/overview/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/overview/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/overview/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/overview/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/overview/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/overview/overview.de-DE.md)

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

Быстрый **Rust + WebAssembly** инструментарий без внешних зависимостей для обработки **изображений, видео и аудио** в браузере, Node.js, Edge/Workers, инструментах ИИ-агентов или нативном Rust.

Статус: **`1.0.0-beta.4` — бета-предрелиз; API могут меняться до `1.0.0`.** Среда выполнения: Node `>=20`, современные браузеры, Web Workers, нативный Rust. Лицензия: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> Не требуется бинарник `ffmpeg`, не нужна компиляция C++ (`node-gyp`), не нужна загрузка файлов по сети — одно и то же детерминированное ядро Rust работает в браузерах, на серверах и в нативных бинарниках.

---

## 1. Which Package Should I Install?

Устанавливайте **только** нужную область. Каждый базовый пакет автономен и не имеет runtime-зависимостей npm (`"dependencies": {}`).

| Задача | Установка | Возможности | Документация |
| --- | --- | --- | --- |
| Обработка изображений (resize, crop, оптимизация для AI, редактирование PII, палитра, SVG) | `npm install @zealakit/media-image` | JPEG, PNG, WebP, AVIF, SVG sidecar, `runImagePipeline`, `/tools` | [Image Docs](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) |
| Монтаж и инспекция видео (trim, splice, извлечение кадров, контакт-листы, субтитры, GIF/WebP) | `npm install @zealakit/media-video` | Разбор MP4/MOV/WebM, нарезка без перекодирования, извлечение кадров, SRT/VTT, `/tools` | [Video Docs](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md) |
| Обработка аудио и подготовка речи для STT/Whisper (нормализация, улучшение, разбиение на чанки) | `npm install @zealakit/media-audio` | WAV/MP3/OGG/FLAC/M4A, громкость EBU R128, улучшение речи, STT-нарезка, `/tools` | [Audio Docs](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) |
| Нативный Rust CLI / бэкенд | `cargo add zealakit-media` | Единый фасадный крейт Rust (`image`, `video`, `audio`, `avif`, `svg`) | [Rust Crate Docs](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) |

---

## 2. 5-Minute Quick Starts

Каждая функция обработки принимает на вход `Uint8Array`, `ArrayBuffer`, `Blob` или браузерный `File`.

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

Каждый базовый пакет экспортирует изолированный подпуть `/tools` (`@zealakit/media-image/tools`, `@zealakit/media-video/tools`, `@zealakit/media-audio/tools`) со схемами и адаптерами для всех популярных LLM SDK. Файлы остаются в вашем хранилище через `fileRef` — модель никогда не работает напрямую с сырыми бинарными буферами.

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

В наборе **24 встроенных ИИ-инструмента**: **7 Image** + **9 Video** + **8 Audio**. Полный список смотрите в обзоре каждого пакета.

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

Хотите ускорить компиляцию? Устанавливайте только нужные крейты (`zealakit-media-image`, `zealakit-media-video`, `zealakit-media-audio`, `zealakit-media-image-avif`, `zealakit-media-image-svg` или `zealakit-media-common`). Подробнее о взаимодействии крейтов смотрите в [crates/zealakit-media/README.md](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md).

---

## 3. Common Beginner Gotchas & Tips

- **Ошибка `MD2002_VECTOR_SVG_NOT_ALLOWED` на файле `.svg`?** `probeImage` и `transformImage` намеренно отклоняют сырой SVG, чтобы недоверенный XML не попадал в растровые конвейеры. Сначала вызовите `rasterizeVector(svgBytes, { format: "png" })` для безопасной проверки и растеризации статического SVG 1.1.
- **Зависание процесса или ошибки воркеров в Node/тестах?** В браузерах `worker: "auto"` автоматически переносит задачи в пул Web Worker. В CLI-скриптах Node или сборщиках без поддержки модульных воркеров передавайте `{ worker: false }` при вызове или задайте глобально:

  ```ts
  import { configureImageRuntime, disposeImageWorkers } from "@zealakit/media-image";
  configureImageRuntime({ worker: false });
  // Or if using workers, call disposeImageWorkers() before exiting
  ```

- **Нужны индикаторы прогресса, отмена или лимиты памяти?** Каждый асинхронный вызов принимает `{ signal, timeoutMs, onProgress, limits }`:

  ```ts
  const ac = new AbortController();
  const res = await transformImage(bytes, {
    resize: { width: 800 },
    signal: ac.signal,
    timeoutMs: 10_000,
    onProgress: (ev) => console.log(`${ev.stage}: ${Math.round(ev.progress * 100)}%`),
  });
  ```

- **Свой CDN или строгий CSP для `.wasm`?** Вызовите `initImageWasm(coreSource, avifSource?)` / `initImageSvgWasm(svgSource)` / `initVideoWasm(urlOrModule)` / `initAudioWasm(urlOrModule)` один раз при запуске. Пулы воркеров изображений автоматически передают настроенные `WasmSource` дочерним воркерам, а `initImageWasm` сразу проверяет `avifSource`, если он указан.
- **Точная обрезка видео или извлечение не-ключевых кадров?** `trimVideo({ mode: "accurate" })` и `extractVideoFrames({ strategy: "uniform" | "interval" | "scene-delta" })` требуют зарегистрированный `VideoCodecAdapter` (`registerVideoCodecAdapter`) для демуксинга и декодирования сжатых кадров (или `fallbackToKeyframe: true` в `trimVideo` для отката к обрезке по ключевым кадрам GOP).
- **Предсказуемая обработка ошибок:** Проверяйте `err instanceof MediaError` и ветвите логику по `err.code` (`MD1001`..`MD4005`) и `err.recoverable`.

---

## 4. Runnable Examples

Готовые к запуску проекты находятся в [`examples/`](https://github.com/zealakit/media/blob/main/examples):

- [`examples/nextjs`](https://github.com/zealakit/media/blob/main/examples/nextjs) — тестер Next.js App Router SSR + CSR (`pnpm dev:nextjs`)
- [`examples/node-ai`](https://github.com/zealakit/media/blob/main/examples/node-ai) — демо ИИ-конвейеров и `/tools` для Node.js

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

Невыпущенные изменения смотрите в [`CHANGELOG.md`](https://github.com/zealakit/media/blob/main/CHANGELOG.md).

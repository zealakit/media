# @zealakit/media

[English](https://github.com/zealakit/media/blob/main/docs/overview/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/overview/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/overview/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/overview/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/overview/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/overview/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/overview/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/overview/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/overview/overview.de-DE.md)

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

Kit de herramientas **Rust + WebAssembly** rápido y sin dependencias para procesar **imágenes, vídeo y audio** directamente en el navegador, Node.js, Edge/Workers, herramientas de agentes de IA o Rust nativo.

Estado: **`1.0.0-beta.3` — prelanzamiento beta; las API pueden cambiar hasta `1.0.0`.** Entorno: Node `>=20`, navegadores modernos, Web Workers, Rust nativo. Licencia: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> Sin binario `ffmpeg` que instalar, sin compilación nativa C++ (`node-gyp`), sin subidas de red requeridas, y el mismo núcleo Rust determinista funciona en navegadores, servidores y binarios nativos.

---

## 1. Which Package Should I Install?

Elige **solo** el dominio que necesites. Cada paquete core es independiente con cero dependencias npm en tiempo de ejecución (`"dependencies": {}`).

| Qué quieres hacer | Instalación | Destacados | Documentación |
| --- | --- | --- | --- |
| Procesar imágenes (redimensionar, recortar, optimización IA, redacción PII, paleta de color, SVG) | `npm install @zealakit/media-image` | JPEG, PNG, WebP, AVIF, sidecar SVG, `runImagePipeline`, `/tools` | [Image Docs](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) |
| Editar/inspeccionar vídeo (recortar, empalmar, extraer fotogramas, hojas de contacto, subtítulos, GIF/WebP) | `npm install @zealakit/media-video` | Sondeo MP4/MOV/WebM, corte sin recodificación, extracción de fotogramas, SRT/VTT, `/tools` | [Video Docs](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md) |
| Procesar audio y preparar voz para STT/Whisper (normalizar, mejorar, dividir en fragmentos) | `npm install @zealakit/media-audio` | WAV/MP3/OGG/FLAC/M4A, sonoridad EBU R128, mejora de voz, división STT, `/tools` | [Audio Docs](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) |
| CLI / backend nativo en Rust | `cargo add zealakit-media` | Crate fachada único en Rust (`image`, `video`, `audio`, `avif`, `svg`) | [Rust Crate Docs](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) |

---

## 2. 5-Minute Quick Starts

Cada función de procesamiento acepta un `Uint8Array`, `ArrayBuffer`, `Blob` o `File` del navegador como entrada.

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

Cada paquete core exporta una subruta aislada `/tools` (`@zealakit/media-image/tools`, `@zealakit/media-video/tools`, `@zealakit/media-audio/tools`) con definiciones de esquema y adaptadores para cada SDK de LLM principal. Los archivos permanecen en tu almacenamiento mediante `fileRef` — el modelo nunca manipula búferes binarios sin procesar directamente.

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

Hay **24 herramientas de IA integradas** en la suite: **7 Image** + **9 Video** + **8 Audio**. Consulta el resumen de cada paquete para ver la lista completa.

### 2E. Native Rust (`zealakit-media`)

```toml
[dependencies]
zealakit-media = "1.0.0-beta.3"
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

¿Necesitas tiempos de compilación más cortos? Instala solo lo que necesites (`zealakit-media-image`, `zealakit-media-video`, `zealakit-media-audio`, `zealakit-media-image-avif`, `zealakit-media-image-svg` o `zealakit-media-common`). Consulta [crates/zealakit-media/README.md](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) para ver cómo encaja cada crate.

---

## 3. Common Beginner Gotchas & Tips

- **¿Recibes `MD2002_VECTOR_SVG_NOT_ALLOWED` en un archivo `.svg`?** `probeImage` y `transformImage` rechazan SVG sin procesar intencionadamente para que XML no confiable no entre en flujos ráster. Llama primero a `rasterizeVector(svgBytes, { format: "png" })` para validar y rasterizar SVG 1.1 estático de forma segura.
- **¿El proceso se queda colgado o hay errores de worker en Node/tests?** En navegadores, `worker: "auto"` delega los trabajos a un pool de Web Workers automáticamente. En herramientas CLI de Node o empaquetadores sin module workers, pasa `{ worker: false }` por llamada o configúralo globalmente:

  ```ts
  import { configureImageRuntime, disposeImageWorkers } from "@zealakit/media-image";
  configureImageRuntime({ worker: false });
  // Or if using workers, call disposeImageWorkers() before exiting
  ```

- **¿Necesitas barras de progreso, cancelación o límites de memoria?** Cada llamada asíncrona core acepta `{ signal, timeoutMs, onProgress, limits }`:

  ```ts
  const ac = new AbortController();
  const res = await transformImage(bytes, {
    resize: { width: 800 },
    signal: ac.signal,
    timeoutMs: 10_000,
    onProgress: (ev) => console.log(`${ev.stage}: ${Math.round(ev.progress * 100)}%`),
  });
  ```

- **¿CDN personalizado o CSP estricto para archivos `.wasm`?** Llama a `initImageWasm(coreSource, avifSource?)` / `initImageSvgWasm(svgSource)` / `initVideoWasm(urlOrModule)` / `initAudioWasm(urlOrModule)` una vez al inicio. Los pools de workers de imagen reenvían los `WasmSource` configurados a los workers creados automáticamente, y `initImageWasm` valida `avifSource` de inmediato cuando se proporciona.
- **¿Recorte de vídeo preciso o extracción de fotogramas no clave?** `trimVideo({ mode: "accurate" })` y `extractVideoFrames({ strategy: "uniform" | "interval" | "scene-delta" })` requieren un `VideoCodecAdapter` registrado (`registerVideoCodecAdapter`) para demultiplexar y decodificar fotogramas de vídeo comprimidos (o `fallbackToKeyframe: true` en `trimVideo` para volver al recorte por fotogramas clave GOP).
- **Manejo predecible de fallos:** Comprueba `err instanceof MediaError` y ramifica según `err.code` (`MD1001`..`MD4005`) y `err.recoverable`.

---

## 4. Runnable Examples

Los proyectos listos para ejecutar están en [`examples/`](https://github.com/zealakit/media/blob/main/examples):

- [`examples/nextjs`](https://github.com/zealakit/media/blob/main/examples/nextjs) — Probador SSR + CSR en Next.js App Router (`pnpm dev:nextjs`)
- [`examples/node-ai`](https://github.com/zealakit/media/blob/main/examples/node-ai) — Demos de pipeline de IA y `/tools` en Node.js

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

Consulta [`CHANGELOG.md`](https://github.com/zealakit/media/blob/main/CHANGELOG.md) para ver los cambios no publicados.

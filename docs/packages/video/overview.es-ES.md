# @zealakit/media-video

[English](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md)

Núcleo en Rust + WebAssembly sin dependencias para inspección de vídeo, recorte por fotograma clave o preciso, empalme multisegmento, extracción de fotogramas, hojas de contacto, subtítulos y exportación a GIF/WebP animado.

Estado: **`1.0.0-beta.3` — prelanzamiento beta; las API pueden cambiar hasta `1.0.0`.** Contenedores: MP4, MOV, WebM, MKV (sondeo); edición sin pérdidas en contenedores MP4/MOV; exportación GIF89a y WebP animado. Entorno Node: `>=20` (`"dependencies": {}`). Licencia: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> En navegadores, `@zealakit/media-video` usa WebCodecs automáticamente cuando está disponible (`getVideoCapabilities()`) para recorte `accurate` y fotogramas `uniform`/`interval`/`scene-delta`. En Node o entornos headless sin WebCodecs, usa `mode: "keyframe"` / `strategy: "keyframes"`, pasa `fallbackToKeyframe: true` o conecta un decodificador personalizado mediante `registerVideoCodecAdapter()`.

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

| Función | Descripción |
| --- | --- |
| `probeVideo(input, options?)` | Analiza cabeceras MP4/MOV/WebM/MKV, pistas, indicadores HDR, rotación, capítulos y fotogramas clave |
| `probeVideoStream(stream, options?)` | Sondea metadatos progresivamente desde un `ReadableStream<Uint8Array>` |
| `extractVideoFrames(input, options)` | Extrae fotogramas mediante `timestamps`, `uniform`, `interval`, `keyframes` o `scene-delta` |
| `evaluateFrameQuality(rgba, width, height, filter?)` | Puntúa brillo y nitidez del fotograma para filtrar fotogramas negros o borrosos |
| `buildVideoContactSheet(input, options?)` | Organiza fotogramas extraídos en una sola hoja de contacto WebP con marcas de tiempo opcionales |
| `getVideoCapabilities()` | Comprueba la disponibilidad de WebCodecs y adaptadores de códec registrados |

### Editing, Audio Muxing & Export

| Función | Descripción |
| --- | --- |
| `trimVideo(input, options)` | Recorta entre `startMs` y `endMs` (`mode: "keyframe"` sin pérdidas o `"accurate"` recodificado) |
| `spliceVideo(input, options)` | Corte/unión multisegmento mediante `keepSegments` o `removeSegments` |
| `demuxAudioTrack(input, options?)` | Extrae una pista de audio incrustada en bytes AAC/Opus/WAV independientes |
| `assignAudioToVideo(videoInput, audioInput, options?)` | Reemplaza o añade una pista de audio con ajuste `trim-audio`, `loop-audio`, `shortest` o `keep-all` |
| `exportVideoAnimation(input, options?)` | Exporta un `webp` o `gif` animado bajo un presupuesto `maxBytes` |

### Subtitles, Pipelines, Batch & Runtime

| Función | Descripción |
| --- | --- |
| `parseSubtitles(text)` | Autodetecta y analiza subtítulos `.srt` o `.vtt` en cues tipados |
| `validateSubtitles(cues, options?)` | Detecta solapamientos, marcas invertidas y cues fuera de rango (autocorrección opcional) |
| `remapSubtitles(cues, keptSegments)` | Recalcula tiempos de subtítulos tras recortar o empalmar segmentos de vídeo |
| `formatSubtitles(cues, format)` | Serializa cues de vuelta a texto `"srt"` o `"vtt"` |
| `burnSubtitlesOnFrame(rgba, width, height, cues, timestampMs, options?)` | Renderiza texto de subtítulo activo sobre un búfer RGBA sin procesar |
| `runVideoPipeline(input, steps, options?)` | Encadena pasos `trim`, `splice`, `assignAudio` y `muxSubtitles` con progreso y `AbortSignal` |
| `runVideoBatch(inputs, fn, options?)` | Ejecución por lotes concurrente con contrapresión y aislamiento de fallos |
| `initVideoWasm(source?)` / `configureVideoRuntime(config)` / `disposeVideoWorkers()` | Inicialización Wasm personalizada y controles del pool de workers |
| `registerVideoCodecAdapter(adapter)` | Registra un decodificador/codificador de fotogramas por software o hardware |

---

## AI Agent Tools (`@zealakit/media-video/tools`)

Proporciona **9 herramientas JSON-schema** más `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` y `toMcpTools`:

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

| Código | Significado |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Carga vacía o la entrada supera `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Operación cancelada o tiempo agotado |
| `MD3001_INVALID_CONTAINER` | Contenedor MP4/MOV/WebM dañado o no soportado |
| `MD3002_ENCRYPTED_MEDIA` | Flujo de vídeo cifrado/DRM detectado (no soportado) |
| `MD3003_CODEC_UNSUPPORTED` | Códec de audio/vídeo en el contenedor no soportado sin adaptador |
| `MD3004_WEBCODECS_UNAVAILABLE` | Se requiere decodificación de píxeles, pero WebCodecs y el adaptador de códec no están disponibles |
| `MD3005_INVALID_TRIM_RANGE` | `startMs >= endMs` o rango negativo/fuera de límites |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | Sintaxis SRT/VTT inválida o cues de subtítulo inválidos |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | El GIF/WebP animado no cupo bajo `maxBytes` |
| `MD3009_AUDIO_ASSIGN_INVALID` | Pista de audio incompatible u opciones de asignación de audio inválidas |

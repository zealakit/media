# @zealakit/media-video

[English](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md)

Abhängigkeitsfreier Rust + WebAssembly-Kern für Video-Inspektion, Keyframe-/bildgenaues Trimmen, Mehrsegment-Spleißen, Frame-Extraktion, Kontaktbögen, Untertitel und GIF/Animated-WebP-Export.

Status: **`1.0.0-beta.3` — Beta-Vorabversion; APIs können sich bis `1.0.0` ändern.** Container: MP4, MOV, WebM, MKV (Probe); verlustfreie MP4/MOV-Container-Bearbeitung; GIF89a- & Animated-WebP-Export. Node-Laufzeit: `>=20` (`"dependencies": {}`). Lizenz: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> In Browsern nutzt `@zealakit/media-video` automatisch WebCodecs, sofern verfügbar (`getVideoCapabilities()`), für `accurate`-Trimmen und `uniform`/`interval`/`scene-delta`-Frames. In Node oder Headless-Umgebungen ohne WebCodecs verwenden Sie `mode: "keyframe"` / `strategy: "keyframes"`, übergeben `fallbackToKeyframe: true` oder binden einen eigenen Decoder über `registerVideoCodecAdapter()` ein.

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

| Funktion | Beschreibung |
| --- | --- |
| `probeVideo(input, options?)` | Parst MP4/MOV/WebM/MKV-Header, Spuren, HDR-Flags, Rotation, Kapitel und Keyframes |
| `probeVideoStream(stream, options?)` | Prüft Metadaten schrittweise aus einem `ReadableStream<Uint8Array>` |
| `extractVideoFrames(input, options)` | Extrahiert Frames über `timestamps`, `uniform`, `interval`, `keyframes` oder `scene-delta` |
| `evaluateFrameQuality(rgba, width, height, filter?)` | Bewertet Frame-Helligkeit/Schärfe zum Filtern schwarzer oder unscharfer Frames |
| `buildVideoContactSheet(input, options?)` | Kachelt extrahierte Frames zu einem einzelnen WebP-Kontaktbogen mit optionalen Zeitstempeln |
| `getVideoCapabilities()` | Prüft Verfügbarkeit von WebCodecs und registrierten Codec-Adaptern |

### Editing, Audio Muxing & Export

| Funktion | Beschreibung |
| --- | --- |
| `trimVideo(input, options)` | Trimmt zwischen `startMs` und `endMs` (`mode: "keyframe"` verlustfrei oder `"accurate"` neu codiert) |
| `spliceVideo(input, options)` | Mehrsegment-Schnitt/-Verbindung über `keepSegments` oder `removeSegments` |
| `demuxAudioTrack(input, options?)` | Extrahiert eine eingebettete Audiospur in eigenständige AAC/Opus/WAV-Bytes |
| `assignAudioToVideo(videoInput, audioInput, options?)` | Ersetzt oder fügt eine Audiospur mit `trim-audio`, `loop-audio`, `shortest` oder `keep-all` hinzu |
| `exportVideoAnimation(input, options?)` | Exportiert ein animiertes `webp` oder `gif` unter einem `maxBytes`-Budget |

### Subtitles, Pipelines, Batch & Runtime

| Funktion | Beschreibung |
| --- | --- |
| `parseSubtitles(text)` | Erkennt und parst `.srt`- oder `.vtt`-Untertitel automatisch in typisierte Cues |
| `validateSubtitles(cues, options?)` | Erkennt Überlappungen, umgekehrte Zeitstempel und Cues außerhalb des Bereichs (optionale Auto-Korrektur) |
| `remapSubtitles(cues, keptSegments)` | Berechnet Untertitel-Zeitstempel nach Trimmen oder Spleißen von Videosegmenten neu |
| `formatSubtitles(cues, format)` | Serialisiert Cues zurück in `"srt"`- oder `"vtt"`-Text |
| `burnSubtitlesOnFrame(rgba, width, height, cues, timestampMs, options?)` | Rendert aktiven Untertiteltext auf einen rohen RGBA-Frame-Puffer |
| `runVideoPipeline(input, steps, options?)` | Verkettet `trim`-, `splice`-, `assignAudio`- und `muxSubtitles`-Schritte mit Fortschritt & `AbortSignal` |
| `runVideoBatch(inputs, fn, options?)` | Nebenläufige Batch-Ausführung mit Backpressure und Fehlerisolation |
| `initVideoWasm(source?)` / `configureVideoRuntime(config)` / `disposeVideoWorkers()` | Benutzerdefinierte Wasm-Initialisierung und Worker-Pool-Steuerung |
| `registerVideoCodecAdapter(adapter)` | Registriert einen eigenen Software-/Hardware-Frame-Decoder/-Encoder |

---

## AI Agent Tools (`@zealakit/media-video/tools`)

Bietet **9 JSON-Schema-Tools** sowie `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` und `toMcpTools`:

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

| Code | Bedeutung |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Leere Nutzlast oder Eingabe überschreitet `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Vorgang abgebrochen oder Zeitlimit überschritten |
| `MD3001_INVALID_CONTAINER` | Beschädigter oder nicht unterstützter MP4/MOV/WebM-Container |
| `MD3002_ENCRYPTED_MEDIA` | DRM-/verschlüsselter Videostream erkannt (nicht unterstützt) |
| `MD3003_CODEC_UNSUPPORTED` | Audio-/Video-Codec im Container ohne Adapter nicht unterstützt |
| `MD3004_WEBCODECS_UNAVAILABLE` | Pixel-Decodierung erforderlich, aber WebCodecs und eigener Codec-Adapter sind nicht verfügbar |
| `MD3005_INVALID_TRIM_RANGE` | `startMs >= endMs` oder negativer/ungültiger Bereich |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | Ungültige SRT/VTT-Syntax oder ungültige Untertitel-Cues |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | Animiertes GIF/WebP passte nicht unter `maxBytes` |
| `MD3009_AUDIO_ASSIGN_INVALID` | Inkompatible Audiospur oder ungültige Audio-Zuweisungsoptionen |

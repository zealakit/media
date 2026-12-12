# @zealakit/media-video

[English](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md)

Cœur Rust + WebAssembly sans dépendance pour l'inspection vidéo, le découpage par image clé ou précis, l'assemblage multi-segments, l'extraction d'images, les planches contact, les sous-titres et l'export GIF/WebP animé.

Statut : **`1.0.0-beta.4` — pré-version bêta ; les API peuvent évoluer jusqu'à `1.0.0`.** Conteneurs : MP4, MOV, WebM, MKV (inspection) ; édition sans perte des conteneurs MP4/MOV ; export GIF89a et WebP animé. Environnement Node : `>=20` (`"dependencies": {}`). Licence : MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> Dans les navigateurs, `@zealakit/media-video` utilise automatiquement WebCodecs lorsqu'il est disponible (`getVideoCapabilities()`) pour le découpage `accurate` et les images `uniform`/`interval`/`scene-delta`. Sous Node ou dans des environnements headless sans WebCodecs, utilisez `mode: "keyframe"` / `strategy: "keyframes"`, passez `fallbackToKeyframe: true` ou branchez un décodeur personnalisé via `registerVideoCodecAdapter()`.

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

| Fonction | Description |
| --- | --- |
| `probeVideo(input, options?)` | Analyse les en-têtes MP4/MOV/WebM/MKV, pistes, indicateurs HDR, rotation, chapitres et images clés |
| `probeVideoStream(stream, options?)` | Inspecte les métadonnées progressivement depuis un `ReadableStream<Uint8Array>` |
| `extractVideoFrames(input, options)` | Extrait des images selon `timestamps`, `uniform`, `interval`, `keyframes` ou `scene-delta` |
| `evaluateFrameQuality(rgba, width, height, filter?)` | Évalue la luminosité et la netteté d'une image pour filtrer les images noires ou floues |
| `buildVideoContactSheet(input, options?)` | Assemble les images extraites en une planche contact WebP unique avec horodatage optionnel |
| `getVideoCapabilities()` | Vérifie la disponibilité de WebCodecs et des adaptateurs de codec enregistrés |

### Editing, Audio Muxing & Export

| Fonction | Description |
| --- | --- |
| `trimVideo(input, options)` | Découpe entre `startMs` et `endMs` (`mode: "keyframe"` sans perte ou `"accurate"` réencodé) |
| `spliceVideo(input, options)` | Découpe/assemblage multi-segments via `keepSegments` ou `removeSegments` |
| `demuxAudioTrack(input, options?)` | Extrait une piste audio intégrée en octets AAC/Opus/WAV autonomes |
| `assignAudioToVideo(videoInput, audioInput, options?)` | Remplace ou ajoute une piste audio avec ajustement `trim-audio`, `loop-audio`, `shortest` ou `keep-all` |
| `exportVideoAnimation(input, options?)` | Exporte un `webp` ou `gif` animé sous un budget `maxBytes` |

### Subtitles, Pipelines, Batch & Runtime

| Fonction | Description |
| --- | --- |
| `parseSubtitles(text)` | Détecte et analyse automatiquement les sous-titres `.srt` ou `.vtt` en cues typés |
| `validateSubtitles(cues, options?)` | Détecte les chevauchements, horodatages inversés et cues hors limites (correction auto optionnelle) |
| `remapSubtitles(cues, keptSegments)` | Recale les sous-titres après découpage ou assemblage de segments vidéo |
| `formatSubtitles(cues, format)` | Sérialise les cues en texte `"srt"` ou `"vtt"` |
| `burnSubtitlesOnFrame(rgba, width, height, cues, timestampMs, options?)` | Incruste le texte de sous-titre actif sur un tampon d'image RGBA brut |
| `runVideoPipeline(input, steps, options?)` | Enchaîne les étapes `trim`, `splice`, `assignAudio` et `muxSubtitles` avec progression et `AbortSignal` |
| `runVideoBatch(inputs, fn, options?)` | Exécution par lots concurrente avec contre-pression et isolation des pannes |
| `initVideoWasm(source?)` / `configureVideoRuntime(config)` / `disposeVideoWorkers()` | Initialisation Wasm personnalisée et contrôles du pool de workers |
| `registerVideoCodecAdapter(adapter)` | Enregistre un décodeur/encodeur d'images logiciel ou matériel personnalisé |

---

## AI Agent Tools (`@zealakit/media-video/tools`)

Fournit **9 outils JSON-schema** plus `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` et `toMcpTools` :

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

| Code | Signification |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Charge utile vide ou entrée dépassant `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Opération annulée ou délai dépassé |
| `MD3001_INVALID_CONTAINER` | Conteneur MP4/MOV/WebM corrompu ou non pris en charge |
| `MD3002_ENCRYPTED_MEDIA` | Flux vidéo chiffré/DRM détecté (non pris en charge) |
| `MD3003_CODEC_UNSUPPORTED` | Codec audio/vidéo dans le conteneur non pris en charge sans adaptateur |
| `MD3004_WEBCODECS_UNAVAILABLE` | Décodage de pixels requis, mais WebCodecs et l'adaptateur de codec sont indisponibles |
| `MD3005_INVALID_TRIM_RANGE` | `startMs >= endMs` ou plage négative/hors limites |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | Syntaxe SRT/VTT invalide ou cues de sous-titres invalides |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | Le GIF/WebP animé n'a pas pu tenir sous `maxBytes` |
| `MD3009_AUDIO_ASSIGN_INVALID` | Piste audio incompatible ou options d'assignation audio invalides |

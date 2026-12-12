# @zealakit/media

[English](https://github.com/zealakit/media/blob/main/docs/overview/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/overview/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/overview/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/overview/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/overview/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/overview/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/overview/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/overview/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/overview/overview.de-DE.md)

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

Boîte à outils **Rust + WebAssembly** rapide et sans dépendance pour traiter **images, vidéos et audio** directement dans le navigateur, Node.js, Edge/Workers, les chaînes d'outils d'agents IA ou en Rust natif.

Statut : **`1.0.0-beta.4` — pré-version bêta ; les API peuvent évoluer jusqu'à `1.0.0`.** Environnement : Node `>=20`, navigateurs modernes, Web Workers, Rust natif. Licence : MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> Aucun binaire `ffmpeg` à installer, aucune compilation C++ native (`node-gyp`), aucun envoi réseau requis, et le même cœur Rust déterministe s'exécute dans les navigateurs, les serveurs et les binaires natifs.

---

## 1. Which Package Should I Install?

Choisissez **uniquement** le domaine dont vous avez besoin. Chaque paquet cœur est autonome sans aucune dépendance npm d'exécution (`"dependencies": {}`).

| Ce que vous voulez faire | Installation | Points forts | Documentation |
| --- | --- | --- | --- |
| Traiter des images (redimensionner, recadrer, optimisation IA, masquage PII, palette de couleurs, SVG) | `npm install @zealakit/media-image` | JPEG, PNG, WebP, AVIF, sidecar SVG, `runImagePipeline`, `/tools` | [Image Docs](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) |
| Éditer/inspecter des vidéos (couper, assembler, extraire des images, planches contact, sous-titres, GIF/WebP) | `npm install @zealakit/media-video` | Analyse MP4/MOV/WebM, découpe sans réencodage, extraction d'images, SRT/VTT, `/tools` | [Video Docs](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md) |
| Traiter l'audio et préparer la parole pour STT/Whisper (normaliser, améliorer, découper en segments) | `npm install @zealakit/media-audio` | WAV/MP3/OGG/FLAC/M4A, sonie EBU R128, amélioration vocale, découpage STT, `/tools` | [Audio Docs](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) |
| CLI / backend Rust natif | `cargo add zealakit-media` | Crate façade Rust unique (`image`, `video`, `audio`, `avif`, `svg`) | [Rust Crate Docs](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) |

---

## 2. 5-Minute Quick Starts

Chaque fonction de traitement accepte un `Uint8Array`, `ArrayBuffer`, `Blob` ou `File` du navigateur en entrée.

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

Chaque paquet cœur exporte un sous-chemin isolé `/tools` (`@zealakit/media-image/tools`, `@zealakit/media-video/tools`, `@zealakit/media-audio/tools`) avec des définitions de schémas et des adaptateurs pour chaque grand SDK LLM. Les fichiers restent sur votre stockage hôte via `fileRef` — le modèle ne manipule jamais directement les tampons binaires bruts.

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

La suite comprend **24 outils IA intégrés** : **7 Image** + **9 Video** + **8 Audio**. Consultez l'aperçu de chaque paquet pour la liste complète.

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

Besoin de temps de compilation plus courts ? N'installez que ce dont vous avez besoin (`zealakit-media-image`, `zealakit-media-video`, `zealakit-media-audio`, `zealakit-media-image-avif`, `zealakit-media-image-svg` ou `zealakit-media-common`). Consultez [crates/zealakit-media/README.md](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) pour voir comment chaque crate s'articule.

---

## 3. Common Beginner Gotchas & Tips

- **Erreur `MD2002_VECTOR_SVG_NOT_ALLOWED` sur un fichier `.svg` ?** `probeImage` et `transformImage` rejettent intentionnellement le SVG brut afin qu'un XML non fiable ne s'infiltre pas dans les pipelines raster. Appelez d'abord `rasterizeVector(svgBytes, { format: "png" })` pour valider et rastériser un SVG 1.1 statique en toute sécurité.
- **Processus bloqué ou erreurs de worker sous Node/tests ?** Dans les navigateurs, `worker: "auto"` décharge automatiquement les tâches sur un pool de Web Workers. Dans les outils CLI Node ou les bundlers sans module workers, passez `{ worker: false }` par appel ou configurez globalement :

  ```ts
  import { configureImageRuntime, disposeImageWorkers } from "@zealakit/media-image";
  configureImageRuntime({ worker: false });
  // Or if using workers, call disposeImageWorkers() before exiting
  ```

- **Besoin de barres de progression, d'annulation ou de limites mémoire ?** Chaque appel asynchrone cœur accepte `{ signal, timeoutMs, onProgress, limits }` :

  ```ts
  const ac = new AbortController();
  const res = await transformImage(bytes, {
    resize: { width: 800 },
    signal: ac.signal,
    timeoutMs: 10_000,
    onProgress: (ev) => console.log(`${ev.stage}: ${Math.round(ev.progress * 100)}%`),
  });
  ```

- **CDN personnalisé ou CSP strict pour les fichiers `.wasm` ?** Appelez `initImageWasm(coreSource, avifSource?)` / `initImageSvgWasm(svgSource)` / `initVideoWasm(urlOrModule)` / `initAudioWasm(urlOrModule)` une fois au démarrage. Les pools de workers image transmettent automatiquement les `WasmSource` configurés aux workers créés, et `initImageWasm` valide immédiatement `avifSource` lorsqu'il est fourni.
- **Découpe vidéo précise ou extraction d'images non-clés ?** `trimVideo({ mode: "accurate" })` et `extractVideoFrames({ strategy: "uniform" | "interval" | "scene-delta" })` nécessitent un `VideoCodecAdapter` enregistré (`registerVideoCodecAdapter`) pour démuxer et décoder les images vidéo compressées (ou `fallbackToKeyframe: true` sur `trimVideo` pour revenir à une découpe par image clé GOP).
- **Gestion prévisible des erreurs :** Vérifiez `err instanceof MediaError` et aiguillez selon `err.code` (`MD1001`..`MD4005`) et `err.recoverable`.

---

## 4. Runnable Examples

Des projets prêts à exécuter se trouvent dans [`examples/`](https://github.com/zealakit/media/blob/main/examples) :

- [`examples/nextjs`](https://github.com/zealakit/media/blob/main/examples/nextjs) — Testeur Next.js App Router SSR + CSR (`pnpm dev:nextjs`)
- [`examples/node-ai`](https://github.com/zealakit/media/blob/main/examples/node-ai) — Démos de pipeline IA et `/tools` sous Node.js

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

Consultez [`CHANGELOG.md`](https://github.com/zealakit/media/blob/main/CHANGELOG.md) pour les changements non publiés.

# @zealakit/media-image

[English](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md)

Cœur de traitement d'images Rust + WebAssembly sans dépendance pour navigateurs, Node.js, Workers et agents IA.

Statut : **`1.0.0-beta.3` — pré-version bêta ; les API peuvent évoluer jusqu'à `1.0.0`.** Formats : JPEG, PNG, WebP (lecture/écriture), AVIF (encodage via sidecar différé), SVG (rastérisation statique SVG 1.1 sûre via sidecar différé), plus codecs personnalisés via `registerImageCodecAdapter`. Environnement Node : `>=20` (`"dependencies": {}`). Licence : MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-image` est livré avec `"dependencies": {}` et `"peerDependencies": {}`. Le SVG brut est intentionnellement rejeté par `probeImage` et `transformImage` (`MD2002_VECTOR_SVG_NOT_ALLOWED`) ; appelez `rasterizeVector()` pour valider et rastériser un SVG 1.1 statique en toute sécurité.

---

## Install

```bash
npm install @zealakit/media-image
```

---

## Quick Start

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeImage,
  optimizeImageForAi,
  probeImage,
  rasterizeVector,
  redactImageRegions,
  runImagePipeline,
} from "@zealakit/media-image";

const input = new Uint8Array(await readFile("photo.jpg"));

// 1. Inspect image metadata without full decode
const meta = await probeImage(input);
console.log(meta.width, meta.height, meta.format, meta.hasExif);

// 2. Run a deterministic pipeline: orient -> resize -> keep copyright, strip GPS -> encode WebP
const out = await runImagePipeline(input, {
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
await writeFile("photo.webp", out.data);
console.log(out.verification); // outputWidth, compressionRatio, gpsStripped, etc.

// 3. Optimize under a Vision-AI byte/resolution budget
const aiImg = await optimizeImageForAi(input, { preset: "vision-high" });

// 4. Redact sensitive regions (rect, ellipse, or polygon) + strip all metadata
const redacted = await redactImageRegions(
  input,
  [{ x: 0.1, y: 0.1, width: 0.3, height: 0.15, unit: "normalized", mode: "blur" }],
  { format: "webp" },
);

// 5. Extract colors, ThumbHash/LQIP placeholder, and dhash64/phash64 fingerprints
const analysis = await analyzeImage(input, {
  paletteMaxColors: 5,
  placeholderKind: "thumbhash",
  fingerprints: true,
});

// 6. Safely convert SVG XML into PNG/WebP
const svg = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#111"/></svg>',
);
const raster = await rasterizeVector(svg, { format: "png", width: 256 });
```

---

## API Overview

### Inspection & Analysis

| Fonction | Description |
| --- | --- |
| `probeImage(input, options?)` | Lit les dimensions, le format, l'espace colorimétrique, l'orientation EXIF et les indicateurs de métadonnées |
| `probeImageStream(stream, options?)` | Inspecte les en-têtes incrémentalement depuis un `ReadableStream<Uint8Array>` |
| `analyzeImage(input, options?)` | Extrait la palette de couleurs dominantes, l'espace réservé ThumbHash/LQIP et les empreintes `dhash64` / `phash64` |
| `compareImageFingerprints(a, b)` | Calcule la distance de Hamming et le score de similarité `0..1` entre deux empreintes d'image |
| `decodeImageToRgba(input, options?)` | Décode une image raster en pixels RGBA bruts `Uint8ClampedArray` |
| `getImageCapabilities()` | Interroge les formats pris en charge, la disponibilité du sidecar SVG et les adaptateurs de codec |

### Transform, Redaction & Encoding

| Fonction | Description |
| --- | --- |
| `transformImage(input, options)` | Transformation unifiée : orient, crop, resize, rotate, flip, adjust, watermark, redact, politique de métadonnées, encode |
| `resizeImage(input, resize, options?)` | Raccourci de redimensionnement (`cover`, `contain`, `inside`, `exact`) |
| `cropImage(input, rect, options?)` | Raccourci de recadrage par pixels ou région normalisée |
| `rotateImage(input, degrees, options?)` | Pivote selon un angle |
| `flipImage(input, horizontal, vertical, options?)` | Retourne horizontalement et/ou verticalement |
| `convertImage(input, format, options?)` | Convertit vers `webp`, `jpeg`, `png` ou `avif` |
| `compressImage(input, options?)` | Encode avec options de qualité et de métadonnées |
| `stripImageMetadata(input, options?)` | Réencode avec suppression des métadonnées (ou politique sélective) |
| `compositeWatermark(input, watermark, options?)` | Incruste un filigrane avec ancrage, opacité et échelle |
| `compositeImageGrid(inputs, options?)` | Construit une grille d'inspection multi-images (planche contact) |
| `redactImageRegions(input, regions, options?)` | Floute, pixellise ou remplit définitivement des zones rect/ellipse/polygone et supprime les métadonnées |
| `optimizeImageForAi(input, options?)` | Atteint `vision-low`, `vision-high`, `ocr-document` ou des budgets personnalisés d'octets/dimensions |
| `rasterizeVector(svgInput, options?)` | Valide le XML SVG 1.1 statique et rastérise vers `webp`, `png`, `jpeg` ou `raw-rgba` |

### Pipelines, Batch, Runtime & Codecs

| Fonction | Description |
| --- | --- |
| `runImagePipeline(input, { steps, ... })` | Exécute des opérations d'image ordonnées (`orient`, `crop`, `resize`, `adjust`, `redact`, `watermark`, `metadata`, `encode`, `optimizeForAi`) |
| `runImageBatch(inputs, fn, options?)` | Traite plusieurs fichiers avec `concurrency` bornée, `failFast`, `backpressureStrategy` et callbacks de progression |
| `initImageWasm(source?)` / `initImageSvgWasm(source?)` | Précharge le Wasm principal ou SVG depuis une URL personnalisée, un `BufferSource` ou un `WebAssembly.Module` |
| `configureImageRuntime(config)` | Configure `worker` (`true` \| `false` \| `"auto"`), `maxWorkers`, `maxConcurrency`, `maxQueuedJobs`, `maxMemoryBytes`, `defaultTimeoutMs` |
| `disposeImageWorkers()` | Termine proprement les worker threads/Web Workers actifs |
| `registerImageCodecAdapter(adapter)` | Branche des codecs externes (ex. décodeurs/encodeurs personnalisés) |

---

## Metadata Policy & AI Verification

Au lieu de tout supprimer aveuglément, passez `metadata` dans `transformImage` ou `runImagePipeline` :

```ts
const result = await transformImage(input, {
  metadata: {
    stripSensitive: true, // removes GPS, camera serial/device tags, IFD1 thumbnail
    retainFields: ["copyright", "orientation"],
  },
  format: "jpeg",
});

console.log(result.metadataReport); // gpsStripped, deviceTagsStripped, retainedFields
console.log(result.verification);   // compressionRatio, redactionVerified, outputWidth/Height
```

---

## AI Agent Tools (`@zealakit/media-image/tools`)

Fournit **7 outils JSON-schema** plus des adaptateurs de format pour **OpenAI**, **Gemini**, **Anthropic** et **MCP** :

- `media_image_inspect`
- `media_image_transform`
- `media_image_optimize_for_ai`
- `media_image_redact`
- `media_image_composite_grid`
- `media_image_analyze`
- `media_image_rasterize_svg`

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toAnthropicTools,
  toGeminiTools,
  toMcpTools,
  toOpenAiTools,
} from "@zealakit/media-image/tools";

const executor = createMediaToolExecutor({
  getBytes: async (ref) => loadFromStorage(ref),
  putBytes: async (bytes, meta) => saveToStorage(bytes, meta.mimeType),
});

// Register with your LLM client:
const openai = toOpenAiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
const gemini = toGeminiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
const anthropic = toAnthropicTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
const mcp = toMcpTools(MEDIA_IMAGE_TOOL_DEFINITIONS);

// Execute a tool call:
const res = await executor.execute("media_image_analyze", { fileRef: "img_1", fingerprints: true });
```

---

## Common Error Codes (`MediaError`)

| Code | Signification et action |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | Le tampon d'entrée est vide ou tronqué |
| `MD1002_UNSUPPORTED_FORMAT` | Format d'image inconnu ou non pris en charge |
| `MD1003_INPUT_TOO_LARGE` | La taille du fichier dépasse `limits.maxInputBytes` |
| `MD1005_ABORTED` | Annulé via `AbortSignal` |
| `MD1008_CONCURRENCY_LIMIT_EXCEEDED` | File pleine sous la stratégie de contre-pression `"reject"` |
| `MD1009_OPERATION_TIMEOUT` | La tâche a dépassé `timeoutMs` ou `defaultTimeoutMs` |
| `MD2001_DIMENSIONS_EXCEEDED` | La largeur/hauteur/nombre de pixels dépasse `limits` |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | L'entrée est un SVG ; appelez `rasterizeVector()` au lieu de `transformImage()` |
| `MD2005_INVALID_CROP_RECT` | Le rectangle de recadrage est hors limites ou de taille nulle |
| `MD2006_TARGET_SIZE_UNREACHABLE` | `optimizeImageForAi` n'a pas pu tenir sous `maxBytes` à `minQuality` |
| `MD2008_SVG_RASTERIZE_UNSAFE` | Le SVG contient des scripts interdits, des liens `<image>` externes ou un XML invalide |
| `MD2009_INVALID_MASK_POLYGON` | Le polygone de masquage comporte moins de 3 sommets valides |

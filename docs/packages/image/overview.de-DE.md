# @zealakit/media-image

[English](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md)

Abhängigkeitsfreier Rust + WebAssembly-Bildverarbeitungskern für Browser, Node.js, Workers und KI-Agenten.

Status: **`1.0.0-beta.3` — Beta-Vorabversion; APIs können sich bis `1.0.0` ändern.** Formate: JPEG, PNG, WebP (Lesen/Schreiben), AVIF (Codierung über Lazy-Sidecar), SVG (sichere statische SVG-1.1-Rasterung über Lazy-Sidecar) sowie benutzerdefinierte Codecs über `registerImageCodecAdapter`. Node-Laufzeit: `>=20` (`"dependencies": {}`). Lizenz: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-image` wird mit `"dependencies": {}` und `"peerDependencies": {}` ausgeliefert. Rohes SVG wird von `probeImage` und `transformImage` absichtlich abgelehnt (`MD2002_VECTOR_SVG_NOT_ALLOWED`); rufen Sie `rasterizeVector()` auf, um statisches SVG 1.1 sicher zu validieren und zu rastern.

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

| Funktion | Beschreibung |
| --- | --- |
| `probeImage(input, options?)` | Liest Abmessungen, Format, Farbraum, EXIF-Ausrichtung und Metadaten-Flags |
| `probeImageStream(stream, options?)` | Prüft Header inkrementell aus einem `ReadableStream<Uint8Array>` |
| `analyzeImage(input, options?)` | Extrahiert dominante Farbpalette, ThumbHash/LQIP-Platzhalter und `dhash64` / `phash64`-Hashes |
| `compareImageFingerprints(a, b)` | Berechnet Hamming-Distanz und `0..1`-Ähnlichkeitswert zwischen zwei Bild-Fingerabdrücken |
| `decodeImageToRgba(input, options?)` | Decodiert ein Rasterbild in rohe `Uint8ClampedArray`-RGBA-Pixel |
| `getImageCapabilities()` | Fragt unterstützte Formate, SVG-Sidecar-Verfügbarkeit und benutzerdefinierte Codec-Adapter ab |

### Transform, Redaction & Encoding

| Funktion | Beschreibung |
| --- | --- |
| `transformImage(input, options)` | Einheitliche Transformation: orient, crop, resize, rotate, flip, adjust, watermark, redact, Metadaten-Policy, encode |
| `resizeImage(input, resize, options?)` | Kurzform für Größenänderung (`cover`, `contain`, `inside`, `exact`) |
| `cropImage(input, rect, options?)` | Kurzform für Pixel- oder normalisierten Bereichszuschnitt |
| `rotateImage(input, degrees, options?)` | Dreht um Winkel |
| `flipImage(input, horizontal, vertical, options?)` | Spiegelt horizontal und/oder vertikal |
| `convertImage(input, format, options?)` | Konvertiert nach `webp`, `jpeg`, `png` oder `avif` |
| `compressImage(input, options?)` | Codiert mit Qualitäts- und Metadaten-Optionen |
| `stripImageMetadata(input, options?)` | Codiert ohne Metadaten (oder mit selektiver Policy) neu |
| `compositeWatermark(input, watermark, options?)` | Mischt ein Overlay-Wasserzeichen mit Anker, Deckkraft und Skalierung |
| `compositeImageGrid(inputs, options?)` | Erstellt ein Mehrbild-Prüfraster (Kontaktbogen) |
| `redactImageRegions(input, regions, options?)` | Macht Rechteck-/Ellipsen-/Polygonbereiche dauerhaft unscharf, verpixelt oder füllt sie und entfernt Metadaten |
| `optimizeImageForAi(input, options?)` | Erreicht `vision-low`, `vision-high`, `ocr-document` oder eigene Byte-/Kantenbudgets |
| `rasterizeVector(svgInput, options?)` | Validiert statisches SVG-1.1-XML und rastert nach `webp`, `png`, `jpeg` oder `raw-rgba` |

### Pipelines, Batch, Runtime & Codecs

| Funktion | Beschreibung |
| --- | --- |
| `runImagePipeline(input, { steps, ... })` | Führt geordnete Bildoperationen aus (`orient`, `crop`, `resize`, `adjust`, `redact`, `watermark`, `metadata`, `encode`, `optimizeForAi`) |
| `runImageBatch(inputs, fn, options?)` | Verarbeitet viele Dateien mit begrenzter `concurrency`, `failFast`, `backpressureStrategy` und Fortschritts-Callbacks |
| `initImageWasm(source?)` / `initImageSvgWasm(source?)` | Lädt Haupt- oder SVG-Wasm von eigener URL, `BufferSource` oder `WebAssembly.Module` vor |
| `configureImageRuntime(config)` | Konfiguriert `worker` (`true` \| `false` \| `"auto"`), `maxWorkers`, `maxConcurrency`, `maxQueuedJobs`, `maxMemoryBytes`, `defaultTimeoutMs` |
| `disposeImageWorkers()` | Beendet aktive Worker-Threads/Web Worker sauber |
| `registerImageCodecAdapter(adapter)` | Bindet externe Codecs ein (z. B. eigene Decoder/Encoder) |

---

## Metadata Policy & AI Verification

Statt alles blind zu entfernen, übergeben Sie `metadata` in `transformImage` oder `runImagePipeline`:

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

Bietet **7 JSON-Schema-Tools** sowie Format-Adapter für **OpenAI**, **Gemini**, **Anthropic** und **MCP**:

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

| Code | Bedeutung & Maßnahme |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | Eingabepuffer ist leer oder abgeschnitten |
| `MD1002_UNSUPPORTED_FORMAT` | Unbekanntes oder nicht unterstütztes Bildformat |
| `MD1003_INPUT_TOO_LARGE` | Dateigröße überschreitet `limits.maxInputBytes` |
| `MD1005_ABORTED` | Über `AbortSignal` abgebrochen |
| `MD1008_CONCURRENCY_LIMIT_EXCEEDED` | Warteschlange unter `"reject"`-Backpressure-Strategie voll |
| `MD1009_OPERATION_TIMEOUT` | Auftrag überschritt `timeoutMs` oder `defaultTimeoutMs` |
| `MD2001_DIMENSIONS_EXCEEDED` | Breite/Höhe/Pixelanzahl überschreitet `limits` |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | Eingabe ist SVG; rufen Sie `rasterizeVector()` statt `transformImage()` auf |
| `MD2005_INVALID_CROP_RECT` | Zuschnitt-Rechteck liegt außerhalb der Bildgrenzen oder hat Größe null |
| `MD2006_TARGET_SIZE_UNREACHABLE` | `optimizeImageForAi` erreichte `maxBytes` auch bei `minQuality` nicht |
| `MD2008_SVG_RASTERIZE_UNSAFE` | SVG enthält verbotene Skripte, externe `<image>`-Links oder ungültiges XML |
| `MD2009_INVALID_MASK_POLYGON` | Schwärzungspolygon hat weniger als 3 gültige Scheitelpunkte |

# @zealakit/media-image

[English](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md)

Zero-dependency Rust + WebAssembly image processing core for browsers, Node.js, Workers, and AI agents.

Status: **`1.0.0-beta.4` — beta pre-release; APIs may change until `1.0.0`.** Formats: JPEG, PNG, WebP (read/write), AVIF (encode via lazy sidecar), SVG (safe static 1.1 rasterization via lazy sidecar), plus custom codecs via `registerImageCodecAdapter`. Node runtime: `>=20` (`"dependencies": {}`). License: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-image` ships with `"dependencies": {}` and `"peerDependencies": {}`. Raw SVG is intentionally rejected by `probeImage` and `transformImage` (`MD2002_VECTOR_SVG_NOT_ALLOWED`); call `rasterizeVector()` to validate and rasterize static SVG 1.1 safely.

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

| Function | Description |
| --- | --- |
| `probeImage(input, options?)` | Read dimensions, format, color space, EXIF orientation, and metadata flags |
| `probeImageStream(stream, options?)` | Inspect headers incrementally from a `ReadableStream<Uint8Array>` |
| `analyzeImage(input, options?)` | Extract dominant color palette, ThumbHash/LQIP placeholder, and `dhash64` / `phash64` hashes |
| `compareImageFingerprints(a, b)` | Compute Hamming distance and `0..1` similarity score between two image fingerprints |
| `decodeImageToRgba(input, options?)` | Decode raster image into raw `Uint8ClampedArray` RGBA pixels |
| `getImageCapabilities()` | Query supported formats, SVG sidecar availability, and custom codec adapters |

### Transform, Redaction & Encoding

| Function | Description |
| --- | --- |
| `transformImage(input, options)` | Unified transform: orient, crop, resize, rotate, flip, adjust, watermark, redact, metadata policy, encode |
| `resizeImage(input, resize, options?)` | Shorthand for resizing (`cover`, `contain`, `inside`, `exact`) |
| `cropImage(input, rect, options?)` | Shorthand for pixel or normalized region crop |
| `rotateImage(input, degrees, options?)` | Rotate by angle |
| `flipImage(input, horizontal, vertical, options?)` | Mirror horizontally and/or vertically |
| `convertImage(input, format, options?)` | Convert to `webp`, `jpeg`, `png`, or `avif` |
| `compressImage(input, options?)` | Encode with quality and metadata options |
| `stripImageMetadata(input, options?)` | Re-encode with metadata stripped (or selective policy) |
| `compositeWatermark(input, watermark, options?)` | Blend an overlay watermark with anchor, opacity, and scale |
| `compositeImageGrid(inputs, options?)` | Build a multi-image inspection grid (contact sheet) |
| `redactImageRegions(input, regions, options?)` | Permanently blur, pixelate, or solid-fill rect/ellipse/polygon regions and strip metadata |
| `optimizeImageForAi(input, options?)` | Hit `vision-low`, `vision-high`, `ocr-document`, or custom byte/edge budgets |
| `rasterizeVector(svgInput, options?)` | Validate static SVG 1.1 XML and rasterize to `webp`, `png`, `jpeg`, or `raw-rgba` |

### Pipelines, Batch, Runtime & Codecs

| Function | Description |
| --- | --- |
| `runImagePipeline(input, { steps, ... })` | Execute ordered image operations (`orient`, `crop`, `resize`, `adjust`, `redact`, `watermark`, `metadata`, `encode`, `optimizeForAi`) |
| `runImageBatch(inputs, fn, options?)` | Process many files with bounded `concurrency`, `failFast`, `backpressureStrategy`, and progress callbacks |
| `initImageWasm(source?)` / `initImageSvgWasm(source?)` | Preload main or SVG Wasm from a custom URL, `BufferSource`, or `WebAssembly.Module` |
| `configureImageRuntime(config)` | Configure `worker` (`true` \| `false` \| `"auto"`), `maxWorkers`, `maxConcurrency`, `maxQueuedJobs`, `maxMemoryBytes`, `defaultTimeoutMs` |
| `disposeImageWorkers()` | Terminate active worker threads/Web Workers cleanly |
| `registerImageCodecAdapter(adapter)` | Plug in external codecs (e.g. custom decoders/encoders) |

---

## Metadata Policy & AI Verification

Instead of stripping everything blindly, pass `metadata` in `transformImage` or `runImagePipeline`:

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

Provides **7 JSON-schema tools** plus format adapters for **OpenAI**, **Gemini**, **Anthropic**, and **MCP**:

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

| Code | Meaning & What to Do |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | Input buffer is empty or cut off |
| `MD1002_UNSUPPORTED_FORMAT` | Unknown or unsupported image format |
| `MD1003_INPUT_TOO_LARGE` | File size exceeds `limits.maxInputBytes` |
| `MD1005_ABORTED` | Cancelled via `AbortSignal` |
| `MD1008_CONCURRENCY_LIMIT_EXCEEDED` | Queue full under `"reject"` backpressure strategy |
| `MD1009_OPERATION_TIMEOUT` | Job exceeded `timeoutMs` or `defaultTimeoutMs` |
| `MD2001_DIMENSIONS_EXCEEDED` | Width/height/pixel count exceeds `limits` |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | Input is SVG; call `rasterizeVector()` instead of `transformImage()` |
| `MD2005_INVALID_CROP_RECT` | Crop rectangle is outside image bounds or zero-sized |
| `MD2006_TARGET_SIZE_UNREACHABLE` | `optimizeImageForAi` could not fit under `maxBytes` at `minQuality` |
| `MD2008_SVG_RASTERIZE_UNSAFE` | SVG contains forbidden scripts, external `<image>` links, or invalid XML |
| `MD2009_INVALID_MASK_POLYGON` | Redaction polygon has fewer than 3 valid vertices |

# @zealakit/media-image

[English](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md)

Núcleo de procesamiento de imágenes en Rust + WebAssembly sin dependencias para navegadores, Node.js, Workers y agentes de IA.

Estado: **`1.0.0-beta.3` — prelanzamiento beta; las API pueden cambiar hasta `1.0.0`.** Formatos: JPEG, PNG, WebP (lectura/escritura), AVIF (codificación mediante sidecar diferido), SVG (rasterización segura de SVG 1.1 estático mediante sidecar diferido), además de códecs personalizados vía `registerImageCodecAdapter`. Entorno Node: `>=20` (`"dependencies": {}`). Licencia: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-image` incluye `"dependencies": {}` y `"peerDependencies": {}`. `probeImage` y `transformImage` rechazan SVG sin procesar intencionadamente (`MD2002_VECTOR_SVG_NOT_ALLOWED`); llama a `rasterizeVector()` para validar y rasterizar SVG 1.1 estático de forma segura.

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

| Función | Descripción |
| --- | --- |
| `probeImage(input, options?)` | Lee dimensiones, formato, espacio de color, orientación EXIF y banderas de metadatos |
| `probeImageStream(stream, options?)` | Inspecciona cabeceras incrementalmente desde un `ReadableStream<Uint8Array>` |
| `analyzeImage(input, options?)` | Extrae paleta de colores dominantes, marcador ThumbHash/LQIP y hashes `dhash64` / `phash64` |
| `compareImageFingerprints(a, b)` | Calcula la distancia de Hamming y puntuación de similitud `0..1` entre dos huellas de imagen |
| `decodeImageToRgba(input, options?)` | Decodifica una imagen ráster en píxeles RGBA sin procesar `Uint8ClampedArray` |
| `getImageCapabilities()` | Consulta formatos soportados, disponibilidad del sidecar SVG y adaptadores de códec |

### Transform, Redaction & Encoding

| Función | Descripción |
| --- | --- |
| `transformImage(input, options)` | Transformación unificada: orient, crop, resize, rotate, flip, adjust, watermark, redact, política de metadatos, encode |
| `resizeImage(input, resize, options?)` | Atajo para redimensionar (`cover`, `contain`, `inside`, `exact`) |
| `cropImage(input, rect, options?)` | Atajo para recorte por píxeles o región normalizada |
| `rotateImage(input, degrees, options?)` | Rota según ángulo |
| `flipImage(input, horizontal, vertical, options?)` | Voltea horizontal y/o verticalmente |
| `convertImage(input, format, options?)` | Convierte a `webp`, `jpeg`, `png` o `avif` |
| `compressImage(input, options?)` | Codifica con opciones de calidad y metadatos |
| `stripImageMetadata(input, options?)` | Recodifica eliminando metadatos (o aplicando política selectiva) |
| `compositeWatermark(input, watermark, options?)` | Mezcla una marca de agua superpuesta con anclaje, opacidad y escala |
| `compositeImageGrid(inputs, options?)` | Construye una cuadrícula de inspección multiimagen (hoja de contacto) |
| `redactImageRegions(input, regions, options?)` | Desenfoca, pixela o rellena permanentemente regiones rect/elipse/polígono y elimina metadatos |
| `optimizeImageForAi(input, options?)` | Alcanza `vision-low`, `vision-high`, `ocr-document` o presupuestos personalizados de bytes/borde |
| `rasterizeVector(svgInput, options?)` | Valida SVG 1.1 estático XML y rasteriza a `webp`, `png`, `jpeg` o `raw-rgba` |

### Pipelines, Batch, Runtime & Codecs

| Función | Descripción |
| --- | --- |
| `runImagePipeline(input, { steps, ... })` | Ejecuta operaciones de imagen ordenadas (`orient`, `crop`, `resize`, `adjust`, `redact`, `watermark`, `metadata`, `encode`, `optimizeForAi`) |
| `runImageBatch(inputs, fn, options?)` | Procesa múltiples archivos con `concurrency` acotada, `failFast`, `backpressureStrategy` y callbacks de progreso |
| `initImageWasm(source?)` / `initImageSvgWasm(source?)` | Precarga Wasm principal o SVG desde una URL personalizada, `BufferSource` o `WebAssembly.Module` |
| `configureImageRuntime(config)` | Configura `worker` (`true` \| `false` \| `"auto"`), `maxWorkers`, `maxConcurrency`, `maxQueuedJobs`, `maxMemoryBytes`, `defaultTimeoutMs` |
| `disposeImageWorkers()` | Finaliza limpiamente los worker threads/Web Workers activos |
| `registerImageCodecAdapter(adapter)` | Conecta códecs externos (p. ej. decodificadores/codificadores personalizados) |

---

## Metadata Policy & AI Verification

En lugar de eliminar todo a ciegas, pasa `metadata` en `transformImage` o `runImagePipeline`:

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

Proporciona **7 herramientas JSON-schema** más adaptadores de formato para **OpenAI**, **Gemini**, **Anthropic** y **MCP**:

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

| Código | Significado y qué hacer |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | El búfer de entrada está vacío o truncado |
| `MD1002_UNSUPPORTED_FORMAT` | Formato de imagen desconocido o no soportado |
| `MD1003_INPUT_TOO_LARGE` | El tamaño del archivo supera `limits.maxInputBytes` |
| `MD1005_ABORTED` | Cancelado mediante `AbortSignal` |
| `MD1008_CONCURRENCY_LIMIT_EXCEEDED` | Cola llena bajo la estrategia de contrapresión `"reject"` |
| `MD1009_OPERATION_TIMEOUT` | El trabajo superó `timeoutMs` o `defaultTimeoutMs` |
| `MD2001_DIMENSIONS_EXCEEDED` | El ancho/alto/recuento de píxeles supera `limits` |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | La entrada es SVG; llama a `rasterizeVector()` en lugar de `transformImage()` |
| `MD2005_INVALID_CROP_RECT` | El rectángulo de recorte está fuera de los límites o tiene tamaño cero |
| `MD2006_TARGET_SIZE_UNREACHABLE` | `optimizeImageForAi` no pudo ajustar bajo `maxBytes` con `minQuality` |
| `MD2008_SVG_RASTERIZE_UNSAFE` | El SVG contiene scripts prohibidos, enlaces `<image>` externos o XML inválido |
| `MD2009_INVALID_MASK_POLYGON` | El polígono de redacción tiene menos de 3 vértices válidos |

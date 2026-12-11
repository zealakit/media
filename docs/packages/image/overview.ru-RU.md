# @zealakit/media-image

[English](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md)

Ядро обработки изображений на Rust + WebAssembly без зависимостей для браузеров, Node.js, Workers и ИИ-агентов.

Статус: **`1.0.0-beta.3` — бета-предрелиз; API могут меняться до `1.0.0`.** Форматы: JPEG, PNG, WebP (чтение/запись), AVIF (кодирование через ленивый sidecar), SVG (безопасная растеризация статического SVG 1.1 через ленивый sidecar), плюс пользовательские кодеки через `registerImageCodecAdapter`. Среда Node: `>=20` (`"dependencies": {}`). Лицензия: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-image` поставляется с `"dependencies": {}` и `"peerDependencies": {}`. Сырой SVG намеренно отклоняется `probeImage` и `transformImage` (`MD2002_VECTOR_SVG_NOT_ALLOWED`); вызывайте `rasterizeVector()` для безопасной проверки и растеризации статического SVG 1.1.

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

| Функция | Описание |
| --- | --- |
| `probeImage(input, options?)` | Чтение размеров, формата, цветового пространства, ориентации EXIF и флагов метаданных |
| `probeImageStream(stream, options?)` | Инкрементальная инспекция заголовков из `ReadableStream<Uint8Array>` |
| `analyzeImage(input, options?)` | Извлечение палитры доминирующих цветов, плейсхолдера ThumbHash/LQIP и хэшей `dhash64` / `phash64` |
| `compareImageFingerprints(a, b)` | Вычисление расстояния Хэмминга и сходства `0..1` между двумя отпечатками изображений |
| `decodeImageToRgba(input, options?)` | Декодирование растрового изображения в сырой буфер пикселей RGBA `Uint8ClampedArray` |
| `getImageCapabilities()` | Запрос поддерживаемых форматов, доступности SVG sidecar и пользовательских адаптеров кодеков |

### Transform, Redaction & Encoding

| Функция | Описание |
| --- | --- |
| `transformImage(input, options)` | Единое преобразование: orient, crop, resize, rotate, flip, adjust, watermark, redact, политика метаданных, encode |
| `resizeImage(input, resize, options?)` | Сокращение для изменения размера (`cover`, `contain`, `inside`, `exact`) |
| `cropImage(input, rect, options?)` | Сокращение для обрезки по пикселям или нормализованным координатам |
| `rotateImage(input, degrees, options?)` | Поворот на заданный угол |
| `flipImage(input, horizontal, vertical, options?)` | Отражение по горизонтали и/или вертикали |
| `convertImage(input, format, options?)` | Конвертация в `webp`, `jpeg`, `png` или `avif` |
| `compressImage(input, options?)` | Кодирование с настройками качества и метаданных |
| `stripImageMetadata(input, options?)` | Перекодирование с удалением метаданных (или выборочной политикой) |
| `compositeWatermark(input, watermark, options?)` | Наложение водяного знака с якорем, прозрачностью и масштабом |
| `compositeImageGrid(inputs, options?)` | Построение сетки из нескольких изображений (контакт-лист) |
| `redactImageRegions(input, regions, options?)` | Необратимое размытие, пикселизация или заливка прямоугольных/эллиптических/многоугольных областей и удаление метаданных |
| `optimizeImageForAi(input, options?)` | Оптимизация под `vision-low`, `vision-high`, `ocr-document` или пользовательский бюджет байтов/сторон |
| `rasterizeVector(svgInput, options?)` | Валидация статического SVG 1.1 XML и растеризация в `webp`, `png`, `jpeg` или `raw-rgba` |

### Pipelines, Batch, Runtime & Codecs

| Функция | Описание |
| --- | --- |
| `runImagePipeline(input, { steps, ... })` | Выполнение упорядоченных операций (`orient`, `crop`, `resize`, `adjust`, `redact`, `watermark`, `metadata`, `encode`, `optimizeForAi`) |
| `runImageBatch(inputs, fn, options?)` | Пакетная обработка с ограничением `concurrency`, `failFast`, `backpressureStrategy` и колбэками прогресса |
| `initImageWasm(source?)` / `initImageSvgWasm(source?)` | Предзагрузка основного или SVG Wasm из URL, `BufferSource` или `WebAssembly.Module` |
| `configureImageRuntime(config)` | Настройка `worker` (`true` \| `false` \| `"auto"`), `maxWorkers`, `maxConcurrency`, `maxQueuedJobs`, `maxMemoryBytes`, `defaultTimeoutMs` |
| `disposeImageWorkers()` | Корректное завершение активных worker-потоков/Web Workers |
| `registerImageCodecAdapter(adapter)` | Подключение внешних кодеков (например, пользовательских декодеров/энкодеров) |

---

## Metadata Policy & AI Verification

Вместо слепого удаления всех метаданных передавайте `metadata` в `transformImage` или `runImagePipeline`:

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

Предоставляет **7 JSON-schema инструментов** и адаптеры форматов для **OpenAI**, **Gemini**, **Anthropic** и **MCP**:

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

| Код | Значение и действия |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | Входной буфер пуст или обрезан |
| `MD1002_UNSUPPORTED_FORMAT` | Неизвестный или неподдерживаемый формат изображения |
| `MD1003_INPUT_TOO_LARGE` | Размер файла превышает `limits.maxInputBytes` |
| `MD1005_ABORTED` | Отменено через `AbortSignal` |
| `MD1008_CONCURRENCY_LIMIT_EXCEEDED` | Очередь заполнена при стратегии backpressure `"reject"` |
| `MD1009_OPERATION_TIMEOUT` | Задача превысила `timeoutMs` или `defaultTimeoutMs` |
| `MD2001_DIMENSIONS_EXCEEDED` | Ширина/высота/число пикселей превышает `limits` |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | На входе SVG; вызовите `rasterizeVector()` вместо `transformImage()` |
| `MD2005_INVALID_CROP_RECT` | Прямоугольник обрезки выходит за границы изображения или имеет нулевой размер |
| `MD2006_TARGET_SIZE_UNREACHABLE` | `optimizeImageForAi` не смог уложиться в `maxBytes` при `minQuality` |
| `MD2008_SVG_RASTERIZE_UNSAFE` | SVG содержит запрещённые скрипты, внешние ссылки `<image>` или некорректный XML |
| `MD2009_INVALID_MASK_POLYGON` | Полигон редактирования содержит менее 3 корректных вершин |

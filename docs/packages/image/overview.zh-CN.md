# @zealakit/media-image

[English](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md)

零依赖的 Rust + WebAssembly 图像处理核心包，适用于浏览器、Node.js、Workers 与 AI Agent。

状态：**`1.0.0-beta.4` — beta 预发布版本；在 `1.0.0` 之前 API 可能调整。** 支持格式：JPEG、PNG、WebP（读写）、AVIF（通过按需加载 sidecar 编码）、SVG（通过按需加载 sidecar 安全栅格化静态 SVG 1.1），并可通过 `registerImageCodecAdapter` 扩展自定义编解码器。Node 运行时：`>=20`（`"dependencies": {}`）。协议：MIT (`nqhed - Huy Ed. Nguyen`)。

> **Note**
> `@zealakit/media-image` 保持 `"dependencies": {}` 和 `"peerDependencies": {}`。`probeImage` 与 `transformImage` 会主动拒绝原始 SVG（`MD2002_VECTOR_SVG_NOT_ALLOWED`）；请调用 `rasterizeVector()` 安全校验并栅格化静态 SVG 1.1。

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

| 函数 | 说明 |
| --- | --- |
| `probeImage(input, options?)` | 读取尺寸、格式、色彩空间、EXIF 方向与元数据标记 |
| `probeImageStream(stream, options?)` | 从 `ReadableStream<Uint8Array>` 增量探测文件头 |
| `analyzeImage(input, options?)` | 提取主色板、ThumbHash/LQIP 占位符与 `dhash64` / `phash64` 哈希 |
| `compareImageFingerprints(a, b)` | 计算两组图像指纹的汉明距离与 `0..1` 相似度分数 |
| `decodeImageToRgba(input, options?)` | 将光栅图像解码为原始 `Uint8ClampedArray` RGBA 像素 |
| `getImageCapabilities()` | 查询支持的格式、SVG sidecar 可用性与自定义编解码适配器 |

### Transform, Redaction & Encoding

| 函数 | 说明 |
| --- | --- |
| `transformImage(input, options)` | 统一变换：方向纠正、裁剪、缩放、旋转、翻转、调色、水印、脱敏、元数据策略与编码 |
| `resizeImage(input, resize, options?)` | 缩放快捷函数（`cover`、`contain`、`inside`、`exact`） |
| `cropImage(input, rect, options?)` | 按像素或归一化区域裁剪的快捷函数 |
| `rotateImage(input, degrees, options?)` | 按角度旋转 |
| `flipImage(input, horizontal, vertical, options?)` | 水平与/或垂直镜像翻转 |
| `convertImage(input, format, options?)` | 转换为 `webp`、`jpeg`、`png` 或 `avif` |
| `compressImage(input, options?)` | 带质量与元数据选项的编码 |
| `stripImageMetadata(input, options?)` | 剥离元数据后重新编码（或应用选择性策略） |
| `compositeWatermark(input, watermark, options?)` | 按锚点、不透明度与缩放比例叠加水印 |
| `compositeImageGrid(inputs, options?)` | 构建多图检查网格（缩略图联系表） |
| `redactImageRegions(input, regions, options?)` | 对矩形/椭圆/多边形区域进行永久模糊、马赛克或纯色遮盖并剥离元数据 |
| `optimizeImageForAi(input, options?)` | 满足 `vision-low`、`vision-high`、`ocr-document` 或自定义字节/边长预算 |
| `rasterizeVector(svgInput, options?)` | 校验静态 SVG 1.1 XML 并栅格化为 `webp`、`png`、`jpeg` 或 `raw-rgba` |

### Pipelines, Batch, Runtime & Codecs

| 函数 | 说明 |
| --- | --- |
| `runImagePipeline(input, { steps, ... })` | 按顺序执行图像操作（`orient`、`crop`、`resize`、`adjust`、`redact`、`watermark`、`metadata`、`encode`、`optimizeForAi`） |
| `runImageBatch(inputs, fn, options?)` | 带 `concurrency` 上限、`failFast`、`backpressureStrategy` 与进度回调的批量处理 |
| `initImageWasm(source?)` / `initImageSvgWasm(source?)` | 从自定义 URL、`BufferSource` 或 `WebAssembly.Module` 预加载主 Wasm 或 SVG Wasm |
| `configureImageRuntime(config)` | 配置 `worker`（`true` \| `false` \| `"auto"`）、`maxWorkers`、`maxConcurrency`、`maxQueuedJobs`、`maxMemoryBytes`、`defaultTimeoutMs` |
| `disposeImageWorkers()` | 干净地终止活动的 Worker 线程/Web Workers |
| `registerImageCodecAdapter(adapter)` | 接入外部编解码器（例如自定义解码器/编码器） |

---

## Metadata Policy & AI Verification

不要盲目清空所有元数据，可在 `transformImage` 或 `runImagePipeline` 中传入 `metadata`：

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

提供 **7 个 JSON-schema 工具** 以及面向 **OpenAI**、**Gemini**、**Anthropic** 和 **MCP** 的格式适配器：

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

| 错误码 | 含义与处理方式 |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | 输入缓冲区为空或被截断 |
| `MD1002_UNSUPPORTED_FORMAT` | 未知或不受支持的图像格式 |
| `MD1003_INPUT_TOO_LARGE` | 文件大小超出 `limits.maxInputBytes` |
| `MD1005_ABORTED` | 通过 `AbortSignal` 取消 |
| `MD1008_CONCURRENCY_LIMIT_EXCEEDED` | 在 `"reject"` 背压策略下队列已满 |
| `MD1009_OPERATION_TIMEOUT` | 任务超出 `timeoutMs` 或 `defaultTimeoutMs` |
| `MD2001_DIMENSIONS_EXCEEDED` | 宽/高/像素数超出 `limits` |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | 输入为 SVG；请调用 `rasterizeVector()` 而非 `transformImage()` |
| `MD2005_INVALID_CROP_RECT` | 裁剪矩形超出图像边界或尺寸为零 |
| `MD2006_TARGET_SIZE_UNREACHABLE` | `optimizeImageForAi` 在 `maxBytes` 预算和 `minQuality` 下无法达成目标体积 |
| `MD2008_SVG_RASTERIZE_UNSAFE` | SVG 包含禁用脚本、外部 `<image>` 链接或无效 XML |
| `MD2009_INVALID_MASK_POLYGON` | 脱敏多边形的有效顶点少于 3 个 |

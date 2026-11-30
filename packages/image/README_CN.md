# @zealakit/media-image

零依赖（`"dependencies": {}`）的 Rust + WebAssembly 图像处理核心包，支持浏览器、Node.js、Workers 与 AI Agent。

- **版本：** `1.0.0-beta.1`
- **支持格式：** JPEG、PNG、WebP（读写）、AVIF（按需加载 sidecar 编码）、SVG（按需加载安全静态栅格化 sidecar），并可通过 `registerImageCodecAdapter` 扩展编码器
- **Node 环境：** `>=20`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-image
```

---

## 快速开始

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

// 1. 免完整解码探测尺寸、格式与 EXIF 状态
const meta = await probeImage(input);

// 2. 流水线：自动纠正 EXIF 方向 -> 缩放 -> 保留版权/方向并剔除敏感 GPS -> 输出 WebP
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
console.log(out.verification); // 压缩率、GPS 剔除确认、输出尺寸

// 3. 按 Vision-AI 字节/分辨率预算优化
const aiImg = await optimizeImageForAi(input, { preset: "vision-high" });

// 4. 对矩形、椭圆或多边形敏感区域打码并彻底清理元数据
const redacted = await redactImageRegions(
  input,
  [{ x: 0.1, y: 0.1, width: 0.3, height: 0.15, unit: "normalized", mode: "blur" }],
  { format: "webp" },
);

// 5. 提取主色调、ThumbHash/LQIP 占位符与 dhash64/phash64 指纹
const analysis = await analyzeImage(input, {
  paletteMaxColors: 5,
  placeholderKind: "thumbhash",
  fingerprints: true,
});

// 6. 安全栅格化静态 SVG
const svg = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#111"/></svg>',
);
const raster = await rasterizeVector(svg, { format: "png", width: 256 });
```

---

## API 概览

### 探测与分析

- `probeImage(input, options?)` / `probeImageStream(stream, options?)`：读取图片尺寸、格式、色彩空间及 EXIF 信息。
- `analyzeImage(input, options?)`：提取主色板、ThumbHash/LQIP 占位图及 `dhash64` / `phash64` 感知指纹。
- `compareImageFingerprints(a, b)`：计算两组指纹的汉明距离与 `0..1` 相似度。
- `decodeImageToRgba(input, options?)` / `getImageCapabilities()`：解码 RGBA 像素与查询能力。

### 变换、脱敏与编码

- `transformImage(input, options)` / `runImagePipeline(input, { steps, ... })`：支持方向纠正、裁剪、缩放、旋转、翻转、色调调整、水印叠加、PII 脱敏、元数据策略与多格式编码。
- 便捷单步函数：`resizeImage`、`cropImage`、`rotateImage`、`flipImage`、`convertImage`、`compressImage`、`stripImageMetadata`、`compositeWatermark`。
- `compositeImageGrid(inputs, options?)`：拼接多图网格对比图。
- `redactImageRegions(input, regions, options?)`：模糊、马赛克或纯色遮盖敏感区域。
- `optimizeImageForAi(input, options?)`：面向 `"vision-low"`、`"vision-high"`、`"ocr-document"` 或自定义体积目标优化。
- `rasterizeVector(svgInput, options?)`：安全校验静态 SVG 1.1 并输出为 `webp`、`png`、`jpeg` 或 `raw-rgba`。

### 批处理、运行时与自定义编码器

- `runImageBatch(inputs, fn, options?)`：带并发上限、`failFast`、背压策略与进度回调的批量处理。
- `initImageWasm(source?)` / `initImageSvgWasm(source?)`：自定义 `.wasm` 加载源。
- `configureImageRuntime(config)` / `disposeImageWorkers()`：配置 Worker、并发数、内存上限与超时间隔，以及释放 Worker。
- `registerImageCodecAdapter(adapter)`：注册自定义编解码适配器。

---

## AI Agent 工具（`@zealakit/media-image/tools`）

包含 **7 个图像工具**：`media_image_inspect`、`media_image_transform`、`media_image_optimize_for_ai`、`media_image_redact`、`media_image_composite_grid`、`media_image_analyze`、`media_image_rasterize_svg`，以及 `toOpenAiTools`、`toGeminiTools`、`toAnthropicTools`、`toMcpTools`。

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toOpenAiTools,
} from "@zealakit/media-image/tools";

const execute = createMediaToolExecutor({
  getBytes: async (ref) => loadFromStorage(ref),
  putBytes: async (bytes, meta) => saveToStorage(bytes, meta.mimeType),
});

const tools = toOpenAiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
const res = await execute("media_image_analyze", { fileRef: "img_1", fingerprints: true });
```

---

## 常见错误码（`MediaError`）

| 错误码 | 含义 |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | 输入为空或数据截断 |
| `MD1002_UNSUPPORTED_FORMAT` | 不支持的图片格式 |
| `MD1003_INPUT_TOO_LARGE` / `MD2001_DIMENSIONS_EXCEEDED` | 超出 `limits` 体积或像素限制 |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | 通过 `AbortSignal` 取消或操作超时 |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | SVG 文件不可直接光栅处理，请改用 `rasterizeVector()` |
| `MD2006_TARGET_SIZE_UNREACHABLE` | 在最低质量约束下仍无法压到 `maxBytes` 以内 |
| `MD2008_SVG_RASTERIZE_UNSAFE` | SVG 含不安全标签/外链或 XML 无效 |

相关 UI 适配器：[React](../image-react/README_CN.md) · [Vue](../image-vue/README_CN.md) · [Svelte](../image-svelte/README_CN.md) · [Vanilla](../image-vanilla/README_CN.md)。

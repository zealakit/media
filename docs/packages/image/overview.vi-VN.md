# @zealakit/media-image

[English](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md)

Lõi xử lý ảnh Rust + WebAssembly không phụ thuộc thư viện ngoài dành cho trình duyệt, Node.js, Workers và AI agents.

Trạng thái: **`1.0.0-beta.3` — bản beta tiền phát hành; API có thể thay đổi cho đến `1.0.0`.** Định dạng: JPEG, PNG, WebP (đọc/ghi), AVIF (mã hóa qua sidecar tải lười), SVG (raster hóa SVG tĩnh 1.1 an toàn qua sidecar tải lười), cùng codec tùy chỉnh qua `registerImageCodecAdapter`. Node runtime: `>=20` (`"dependencies": {}`). Giấy phép: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-image` có `"dependencies": {}` và `"peerDependencies": {}`. SVG thô bị `probeImage` và `transformImage` từ chối có chủ đích (`MD2002_VECTOR_SVG_NOT_ALLOWED`); hãy gọi `rasterizeVector()` để kiểm tra và chuyển SVG tĩnh 1.1 sang raster an toàn.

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

| Hàm | Mô tả |
| --- | --- |
| `probeImage(input, options?)` | Đọc kích thước, định dạng, không gian màu, hướng EXIF và cờ metadata |
| `probeImageStream(stream, options?)` | Đọc header tăng dần từ `ReadableStream<Uint8Array>` |
| `analyzeImage(input, options?)` | Trích bảng màu chủ đạo, placeholder ThumbHash/LQIP và hash `dhash64` / `phash64` |
| `compareImageFingerprints(a, b)` | Tính khoảng cách Hamming và độ tương đồng `0..1` giữa hai dấu vân tay ảnh |
| `decodeImageToRgba(input, options?)` | Giải mã ảnh raster thành mảng pixel RGBA `Uint8ClampedArray` thô |
| `getImageCapabilities()` | Kiểm tra định dạng hỗ trợ, trạng thái SVG sidecar và codec adapter tùy chỉnh |

### Transform, Redaction & Encoding

| Hàm | Mô tả |
| --- | --- |
| `transformImage(input, options)` | Biến đổi hợp nhất: orient, crop, resize, rotate, flip, adjust, watermark, redact, chính sách metadata, encode |
| `resizeImage(input, resize, options?)` | Hàm tắt đổi kích thước (`cover`, `contain`, `inside`, `exact`) |
| `cropImage(input, rect, options?)` | Hàm tắt cắt vùng theo pixel hoặc tọa độ chuẩn hóa |
| `rotateImage(input, degrees, options?)` | Xoay theo góc |
| `flipImage(input, horizontal, vertical, options?)` | Lật ngang và/hoặc dọc |
| `convertImage(input, format, options?)` | Chuyển sang `webp`, `jpeg`, `png` hoặc `avif` |
| `compressImage(input, options?)` | Mã hóa kèm tùy chọn chất lượng và metadata |
| `stripImageMetadata(input, options?)` | Mã hóa lại sau khi xóa metadata (hoặc theo chính sách chọn lọc) |
| `compositeWatermark(input, watermark, options?)` | Trộn watermark phủ lên ảnh với điểm neo, độ mờ và tỷ lệ |
| `compositeImageGrid(inputs, options?)` | Ghép nhiều ảnh thành lưới kiểm tra (contact sheet) |
| `redactImageRegions(input, regions, options?)` | Làm mờ, ô vuông hoặc tô đặc vĩnh viễn vùng chữ nhật/elip/đa giác và xóa metadata |
| `optimizeImageForAi(input, options?)` | Nén theo mức `vision-low`, `vision-high`, `ocr-document` hoặc ngân sách byte/cạnh tùy chỉnh |
| `rasterizeVector(svgInput, options?)` | Kiểm tra bảo mật SVG 1.1 tĩnh và raster hóa sang `webp`, `png`, `jpeg` hoặc `raw-rgba` |

### Pipelines, Batch, Runtime & Codecs

| Hàm | Mô tả |
| --- | --- |
| `runImagePipeline(input, { steps, ... })` | Chạy chuỗi thao tác ảnh theo thứ tự (`orient`, `crop`, `resize`, `adjust`, `redact`, `watermark`, `metadata`, `encode`, `optimizeForAi`) |
| `runImageBatch(inputs, fn, options?)` | Xử lý hàng loạt với giới hạn `concurrency`, `failFast`, `backpressureStrategy` và callback tiến độ |
| `initImageWasm(source?)` / `initImageSvgWasm(source?)` | Tải trước Wasm chính hoặc SVG từ URL, `BufferSource` hoặc `WebAssembly.Module` tùy chỉnh |
| `configureImageRuntime(config)` | Cấu hình `worker` (`true` \| `false` \| `"auto"`), `maxWorkers`, `maxConcurrency`, `maxQueuedJobs`, `maxMemoryBytes`, `defaultTimeoutMs` |
| `disposeImageWorkers()` | Kết thúc gọn gàng các worker thread/Web Worker đang hoạt động |
| `registerImageCodecAdapter(adapter)` | Gắn thêm codec ngoài (ví dụ bộ giải mã/mã hóa tùy chỉnh) |

---

## Metadata Policy & AI Verification

Thay vì xóa mù quáng toàn bộ, hãy truyền `metadata` vào `transformImage` hoặc `runImagePipeline`:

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

Cung cấp **7 công cụ JSON-schema** cùng các adapter định dạng cho **OpenAI**, **Gemini**, **Anthropic** và **MCP**:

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

| Mã lỗi | Ý nghĩa & Cách xử lý |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | Buffer đầu vào rỗng hoặc bị cắt cụt |
| `MD1002_UNSUPPORTED_FORMAT` | Định dạng ảnh không xác định hoặc không được hỗ trợ |
| `MD1003_INPUT_TOO_LARGE` | Kích thước tệp vượt quá `limits.maxInputBytes` |
| `MD1005_ABORTED` | Đã hủy qua `AbortSignal` |
| `MD1008_CONCURRENCY_LIMIT_EXCEEDED` | Hàng đợi đầy theo chiến lược backpressure `"reject"` |
| `MD1009_OPERATION_TIMEOUT` | Tác vụ vượt quá `timeoutMs` hoặc `defaultTimeoutMs` |
| `MD2001_DIMENSIONS_EXCEEDED` | Chiều rộng/cao/số điểm ảnh vượt quá `limits` |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | Đầu vào là SVG; hãy gọi `rasterizeVector()` thay cho `transformImage()` |
| `MD2005_INVALID_CROP_RECT` | Vùng cắt nằm ngoài biên ảnh hoặc có kích thước bằng 0 |
| `MD2006_TARGET_SIZE_UNREACHABLE` | `optimizeImageForAi` không thể nén dưới `maxBytes` ở mức `minQuality` |
| `MD2008_SVG_RASTERIZE_UNSAFE` | SVG chứa script bị cấm, liên kết `<image>` ngoài hoặc XML lỗi |
| `MD2009_INVALID_MASK_POLYGON` | Đa giác che mờ có ít hơn 3 đỉnh hợp lệ |

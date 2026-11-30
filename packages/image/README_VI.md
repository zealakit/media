# @zealakit/media-image

Lõi xử lý ảnh Rust + WebAssembly không phụ thuộc thư viện ngoài (`"dependencies": {}`), chạy trên trình duyệt, Node.js, Workers và AI agents.

- **Phiên bản:** `1.0.0-beta.1`
- **Định dạng:** JPEG, PNG, WebP (đọc/ghi), AVIF (mã hóa qua sidecar tải lười), SVG (chuyển sang ảnh bitmap an toàn qua sidecar), hỗ trợ mở rộng codec qua `registerImageCodecAdapter`
- **Node runtime:** `>=20`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-image
```

---

## Bắt đầu nhanh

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

// 1. Đọc kích thước, định dạng, EXIF mà không cần giải mã toàn bộ ảnh
const meta = await probeImage(input);

// 2. Chạy pipeline tuần tự: xoay theo EXIF -> thu nhỏ -> giữ bản quyền, xóa GPS -> lưu WebP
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
console.log(out.verification); // tỷ lệ nén, xác nhận đã xóa GPS, kích thước đầu ra

// 3. Tối ưu theo giới hạn byte/độ phân giải cho Vision AI
const aiImg = await optimizeImageForAi(input, { preset: "vision-high" });

// 4. Che vùng nhạy cảm (hình chữ nhật, elip hoặc đa giác) và xóa toàn bộ metadata
const redacted = await redactImageRegions(
  input,
  [{ x: 0.1, y: 0.1, width: 0.3, height: 0.15, unit: "normalized", mode: "blur" }],
  { format: "webp" },
);

// 5. Trích xuất bảng màu chủ đạo, ThumbHash/LQIP và hash tìm ảnh giống nhau (dhash64/phash64)
const analysis = await analyzeImage(input, {
  paletteMaxColors: 5,
  placeholderKind: "thumbhash",
  fingerprints: true,
});

// 6. Chuyển đổi SVG tĩnh an toàn sang PNG/WebP
const svg = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#111"/></svg>',
);
const raster = await rasterizeVector(svg, { format: "png", width: 256 });
```

---

## Tổng quan API

### Kiểm tra & Phân tích

- `probeImage(input, options?)` / `probeImageStream(stream, options?)`: Đọc thông số cơ bản (từ buffer hoặc stream).
- `analyzeImage(input, options?)`: Trích bảng màu chủ đạo, chuỗi ThumbHash/LQIP và `dhash64` / `phash64`.
- `compareImageFingerprints(a, b)`: So sánh khoảng cách Hamming và độ tương đồng (`0..1`) giữa hai ảnh.
- `decodeImageToRgba(input, options?)`: Giải mã ra mảng điểm ảnh RGBA.
- `getImageCapabilities()`: Kiểm tra định dạng hỗ trợ và trạng thái SVG sidecar.

### Biến đổi, Che mờ & Mã hóa

- `transformImage(input, options)` / `runImagePipeline(input, { steps, ... })`: Thực hiện trọn chuỗi xoay, cắt, resize, chỉnh màu, đóng dấu bản quyền, che mờ PII, xử lý metadata và xuất tệp.
- Các hàm tắt tiện lợi: `resizeImage`, `cropImage`, `rotateImage`, `flipImage`, `convertImage`, `compressImage`, `stripImageMetadata`, `compositeWatermark`.
- `compositeImageGrid(inputs, options?)`: Ghép nhiều ảnh thành bảng lưới so sánh cho AI.
- `redactImageRegions(input, regions, options?)`: Làm mờ, ô vuông hoặc tô đặc các vùng nhạy cảm.
- `optimizeImageForAi(input, options?)`: Nén theo preset `"vision-low"`, `"vision-high"`, `"ocr-document"` hoặc `"custom"`.
- `rasterizeVector(svgInput, options?)`: Kiểm tra bảo mật SVG 1.1 tĩnh và render ra `webp`, `png`, `jpeg` hoặc `raw-rgba`.

### Batch, Runtime & Custom Codec

- `runImageBatch(inputs, fn, options?)`: Xử lý hàng loạt với `concurrency`, `failFast`, `backpressureStrategy` và tiến độ.
- `initImageWasm(source?)` / `initImageSvgWasm(source?)`: Tải sẵn module Wasm từ URL/buffer tùy chỉnh.
- `configureImageRuntime(config)` / `disposeImageWorkers()`: Bật tắt worker (`worker: false` cho CLI/test), giới hạn bộ nhớ và hàng đợi.
- `registerImageCodecAdapter(adapter)`: Gắn thêm codec tùy chỉnh.

---

## AI Agent `/tools` (`@zealakit/media-image/tools`)

Xuất khẩu **7 công cụ**: `media_image_inspect`, `media_image_transform`, `media_image_optimize_for_ai`, `media_image_redact`, `media_image_composite_grid`, `media_image_analyze`, `media_image_rasterize_svg`, cùng các hàm chuyển đổi `toOpenAiTools`, `toGeminiTools`, `toAnthropicTools`, `toMcpTools`.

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

## Mã lỗi thường gặp (`MediaError`)

| Mã lỗi | Ý nghĩa |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | Dữ liệu rỗng hoặc bị cắt cụt |
| `MD1002_UNSUPPORTED_FORMAT` | Định dạng ảnh không được hỗ trợ |
| `MD1003_INPUT_TOO_LARGE` / `MD2001_DIMENSIONS_EXCEEDED` | Vượt quá giới hạn dung lượng hoặc kích thước `limits` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Bị hủy qua `AbortSignal` hoặc quá thời gian |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | Đầu vào là SVG — hãy dùng `rasterizeVector()` |
| `MD2006_TARGET_SIZE_UNREACHABLE` | Không thể nén nhỏ hơn `maxBytes` với `minQuality` hiện tại |
| `MD2008_SVG_RASTERIZE_UNSAFE` | SVG chứa thẻ/script bị cấm hoặc XML lỗi |

Xem gói UI: [React](../image-react/README_VI.md) · [Vue](../image-vue/README_VI.md) · [Svelte](../image-svelte/README_VI.md) · [Vanilla](../image-vanilla/README_VI.md).

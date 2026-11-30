# @zealakit/media

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

Bộ công cụ **Rust + WebAssembly** tốc độ cao, không phụ thuộc thư viện ngoài để xử lý **ảnh, video và âm thanh** trực tiếp trên trình duyệt, Node.js, Edge/Workers, chuỗi công cụ AI agent hoặc Rust thuần.

> **Tại sao chọn `@zealakit/media`?** Không cần cài `ffmpeg`, không cần biên dịch C++ (`node-gyp`), không cần tải tệp lên server, và cùng một lõi Rust ổn định chạy trên mọi môi trường.

- **Phiên bản:** `1.0.0-beta.1`
- **Môi trường:** Node `>=20`, trình duyệt hiện đại, Web Workers, Rust native
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## 1. Nên cài đặt gói nào?

Chỉ cài đúng miền bạn cần. Mỗi gói core hoàn toàn độc lập với `"dependencies": {}`.

| Nhu cầu của bạn | Lệnh cài đặt | Tính năng nổi bật | Tài liệu |
| --- | --- | --- | --- |
| Xử lý ảnh (resize, crop, tối ưu AI, che mờ PII, bảng màu, SVG) | `npm install @zealakit/media-image` | JPEG, PNG, WebP, AVIF, SVG sidecar, `runImagePipeline`, `/tools` | [Image Docs](./packages/image/README_VI.md) |
| Cắt/kiểm tra video (trim, splice, trích xuất khung hình, phụ đề, GIF/WebP) | `npm install @zealakit/media-video` | Đọc MP4/MOV/WebM, cắt keyframe nhanh, trích khung hình, SRT/VTT, `/tools` | [Video Docs](./packages/video/README_VI.md) |
| Xử lý âm thanh & chuẩn hóa giọng nói cho STT/Whisper | `npm install @zealakit/media-audio` | WAV/MP3/OGG/FLAC/M4A, chuẩn hóa EBU R128, lọc thoại, chia đoạn STT, `/tools` | [Audio Docs](./packages/audio/README_VI.md) |
| Giao diện cắt/so sánh/che vùng ảnh | `@zealakit/media-image-{react,vue,svelte,vanilla}` | Headless primitives dùng `data-slot` & `asChild` | [React](./packages/image-react/README_VI.md) · [Vue](./packages/image-vue/README_VI.md) · [Svelte](./packages/image-svelte/README_VI.md) · [Vanilla](./packages/image-vanilla/README_VI.md) |
| Giao diện timeline / cắt video | `@zealakit/media-video-{react,vue,svelte,vanilla}` | Scrubber, chapter markers, segment track, tay kéo cắt | [React](./packages/video-react/README_VI.md) · [Vue](./packages/video-vue/README_VI.md) · [Svelte](./packages/video-svelte/README_VI.md) · [Vanilla](./packages/video-vanilla/README_VI.md) |
| Giao diện sóng âm / cắt audio | `@zealakit/media-audio-{react,vue,svelte,vanilla}` | Sóng âm canvas, thước thời gian, kim chạy, điều hướng người nói | [React](./packages/audio-react/README_VI.md) · [Vue](./packages/audio-vue/README_VI.md) · [Svelte](./packages/audio-svelte/README_VI.md) · [Vanilla](./packages/audio-vanilla/README_VI.md) |
| Ứng dụng Rust native / CLI | `cargo add zealakit-media` | Crate tổng hợp (`image`, `video`, `audio`, `avif`, `svg`) | [Rust Crate Docs](./crates/zealakit-media/README.md) |

---

## 2. Bắt đầu nhanh trong 5 phút

Mọi hàm xử lý đều nhận đầu vào dạng `Uint8Array`, `ArrayBuffer`, `Blob` hoặc `File`.

### 2A. Xử lý ảnh (`@zealakit/media-image`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeImage,
  optimizeImageForAi,
  rasterizeVector,
  runImagePipeline,
} from "@zealakit/media-image";

const input = new Uint8Array(await readFile("photo.jpg"));

// 1. Pipeline nhiều bước: xoay theo EXIF, thu nhỏ, giữ bản quyền, xóa GPS, xuất WebP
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

// 2. Nén ảnh gọn nhẹ đúng ngân sách byte/token cho Vision AI
const aiReady = await optimizeImageForAi(input, { preset: "vision-high" });

// 3. Lấy bảng màu chủ đạo, chuỗi ThumbHash xem trước và hash tìm ảnh trùng lặp
const analysis = await analyzeImage(input, {
  paletteMaxColors: 5,
  placeholderKind: "thumbhash",
  fingerprints: true,
});

// 4. Chuyển SVG tĩnh sang PNG/WebP an toàn qua sidecar Wasm
const svgBytes = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="64" cy="64" r="48" fill="#2563eb"/></svg>',
);
const png = await rasterizeVector(svgBytes, { format: "png", width: 512 });
```

### 2B. Xử lý video (`@zealakit/media-video`)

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

// 1. Đọc thông số container, FPS, HDR và danh sách keyframe
const info = await probeVideo(mp4);
console.log(`${info.width}x${info.height} @ ${info.fps}fps (${info.durationMs}ms)`);

// 2. Cắt video theo keyframe không cần encode lại (giây 5 đến giây 15)
const trimmed = await trimVideo(mp4, {
  startMs: 5_000,
  endMs: 15_000,
  mode: "keyframe",
});
await writeFile("clip-trimmed.mp4", trimmed.data);

// 3. Dịch chuyển mốc thời gian phụ đề khớp với đoạn video được giữ lại
const cues = parseSubtitles("1\n00:00:06,000 --> 00:00:08,500\nXin chao!\n");
const shifted = remapSubtitles(cues, [{ startMs: 5_000, endMs: 15_000 }]);
const vttText = formatSubtitles(shifted, "vtt");

// 4. Trích xuất 4 khung hình keyframe dạng WebP
const frames = await extractVideoFrames(mp4, {
  strategy: "keyframes",
  count: 4,
  format: "webp",
  maxDimension: 640,
});
```

### 2C. Âm thanh & Chuẩn bị Speech-to-Text (`@zealakit/media-audio`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeAudioSegments,
  enhanceSpeech,
  probeAudio,
  splitAudioForStt,
} from "@zealakit/media-audio";

const wav = new Uint8Array(await readFile("podcast.wav"));

// 1. Kiểm tra định dạng, codec, tần số lấy mẫu, độ dài
const info = await probeAudio(wav);

// 2. Cân bằng âm lượng giọng nói (-16 LUFS), giảm nhiễu nền và giới hạn đỉnh âm
const enhanced = await enhanceSpeech(wav, { targetLufs: -16, format: "wav" });

// 3. Cắt file dài tại các khoảng lặng thành từng đoạn 30 giây cho Whisper/STT
const stt = await splitAudioForStt(enhanced.data, {
  format: "wav",
  sampleRate: 16_000,
  channels: 1,
  maxChunkDurationMs: 30_000,
});
for (const chunk of stt.chunks) {
  await writeFile(`chunk-${chunk.index}.wav`, chunk.data);
}

// 4. Phân tích các đoạn nói / khoảng lặng và gợi ý đổi người nói
const analysis = await analyzeAudioSegments(wav);
```

### 2D. UI Headless (Ví dụ React)

Các gói UI chỉ lo trạng thái, kéo thả, điều hướng bàn phím, ARIA và `data-slot` / biến CSS — bạn tự do tạo kiểu theo design system riêng.

```bash
npm install @zealakit/media-image @zealakit/media-image-react @zealakit/ui-engine
```

```tsx
import {
  ImageCropBox,
  ImageCropHandle,
  ImageRoot,
} from "@zealakit/media-image-react";

export function AvatarCropper({ src }: { src: string }) {
  return (
    <ImageRoot aspectRatio={1} className="relative overflow-hidden select-none">
      <img src={src} alt="Xem trước" className="block w-full" />
      <ImageCropBox className="absolute border-2 border-white">
        <ImageCropHandle handle="nw" />
        <ImageCropHandle handle="ne" />
        <ImageCropHandle handle="sw" />
        <ImageCropHandle handle="se" />
      </ImageCropBox>
    </ImageRoot>
  );
}
```

Xem thêm hướng dẫn cho [Vue 3](./packages/image-vue/README_VI.md), [Svelte 5](./packages/image-svelte/README_VI.md), và [Vanilla JS](./packages/image-vanilla/README_VI.md).

### 2E. Công cụ AI `/tools` (Gemini, OpenAI, Anthropic, MCP)

Mỗi gói core xuất khẩu sub-path `/tools` bảo mật qua cơ chế `fileRef`: AI chỉ thao tác qua ID tham chiếu tệp, không tiếp xúc trực tiếp buffer nhị phân.

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toOpenAiTools,
} from "@zealakit/media-image/tools";

const store = new Map<string, Uint8Array>();

const executeTool = createMediaToolExecutor({
  getBytes: async (ref) => {
    const bytes = store.get(ref);
    if (!bytes) throw new Error(`Không tìm thấy fileRef: ${ref}`);
    return bytes;
  },
  putBytes: async (bytes) => {
    const ref = `mem_${store.size + 1}`;
    store.set(ref, bytes);
    return ref;
  },
});

const openAiTools = toOpenAiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
const result = await executeTool("media_image_optimize_for_ai", {
  fileRef: "mem_1",
  preset: "vision-high",
});
```

Tổng cộng có **24 AI tools**: **7 Ảnh** + **9 Video** + **8 Âm thanh**.

### 2F. Rust Native (`zealakit-media`)

```toml
[dependencies]
zealakit-media = "1.0.0-beta.1"
```

Xem chi tiết các feature flag và crate thành phần tại [crates/zealakit-media/README.md](./crates/zealakit-media/README.md).

---

## 3. Lưu ý hay gặp cho người mới

- **Gặp lỗi `MD2002_VECTOR_SVG_NOT_ALLOWED` khi đưa file `.svg` vào `probeImage`/`transformImage`?**
  Đây là cơ chế bảo vệ chống chèn mã SVG vào luồng xử lý ảnh bitmap. Hãy gọi `rasterizeVector(svgBytes, { format: "png" })` trước để chuyển SVG sang PNG/WebP an toàn.
- **Script Node không tự thoát hoặc lỗi Worker?**
  Trên trình duyệt, `worker: "auto"` tự đẩy tác vụ sang Web Worker. Khi chạy script Node.js hoặc gặp bundler không hỗ trợ module worker, hãy truyền `{ worker: false }` hoặc gọi `configureImageRuntime({ worker: false })`. Nếu có bật worker pool, nhớ gọi `dispose*Workers()` trước khi thoát.
- **Theo dõi tiến độ, hủy ngang (`AbortSignal`) và giới hạn bộ nhớ:**
  Mỗi hàm bất đồng bộ đều hỗ trợ `{ signal, timeoutMs, onProgress, limits }` để cập nhật thanh tiến trình hoặc hủy tác vụ ngay lập tức.
- **Tải file `.wasm` từ CDN riêng hoặc môi trường CSP chặt:**
  Gọi `initImageWasm(url)` / `initVideoWasm(url)` / `initAudioWasm(url)` (và `initImageSvgWasm(url)` nếu dùng `rasterizeVector`) một lần khi khởi động ứng dụng.
- **Xử lý lỗi chuẩn hóa:**
  Kiểm tra `err instanceof MediaError`, phân loại theo `err.code` (`MD1001`..`MD5002`) và `err.recoverable`.

---

## 4. Ví dụ chạy thử (`examples/`)

- [`examples/vanilla`](./examples/vanilla) — HTML/TypeScript thuần
- [`examples/react`](./examples/react) — Vite + React 19
- [`examples/vue`](./examples/vue) — Vite + Vue 3
- [`examples/svelte`](./examples/svelte) — Vite + Svelte 5
- [`examples/nextjs`](./examples/nextjs) — Next.js App Router
- [`examples/node-ai`](./examples/node-ai) — Node.js AI pipeline & `/tools`

---

## 5. Phát triển nội bộ (Monorepo)

```bash
pnpm install
pnpm build
pnpm test
pnpm typecheck
pnpm cargo:test
pnpm format:check && pnpm lint
```

Xem lịch sử thay đổi tại [`CHANGELOG.md`](./CHANGELOG.md).

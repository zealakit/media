# @zealakit/media-video

[English](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md)

Gói Rust + WebAssembly không phụ thuộc thư viện ngoài để kiểm tra video, cắt keyframe/chính xác theo khung hình, ghép nối nhiều đoạn, trích xuất khung hình, tạo contact sheet, xử lý phụ đề và xuất GIF/Animated WebP.

Trạng thái: **`1.0.0-beta.3` — bản beta tiền phát hành; API có thể thay đổi cho đến `1.0.0`.** Container: MP4, MOV, WebM, MKV (đọc thông số); chỉnh sửa container MP4/MOV không mất dữ liệu; xuất GIF89a & Animated WebP. Node runtime: `>=20` (`"dependencies": {}`). Giấy phép: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> Trên trình duyệt, `@zealakit/media-video` tự động dùng WebCodecs khi khả dụng (`getVideoCapabilities()`) cho chế độ cắt `accurate` và trích khung hình `uniform`/`interval`/`scene-delta`. Trong Node hoặc môi trường không có WebCodecs, hãy dùng `mode: "keyframe"` / `strategy: "keyframes"`, truyền `fallbackToKeyframe: true`, hoặc gắn bộ giải mã tùy chỉnh qua `registerVideoCodecAdapter()`.

---

## Install

```bash
npm install @zealakit/media-video
```

---

## Quick Start

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  assignAudioToVideo,
  buildVideoContactSheet,
  extractVideoFrames,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  spliceVideo,
  trimVideo,
  validateSubtitles,
} from "@zealakit/media-video";

const mp4 = new Uint8Array(await readFile("demo.mp4"));

// 1. Probe container, tracks, effective FPS, HDR metadata, and keyframe positions
const info = await probeVideo(mp4);
console.log(info.container, `${info.width}x${info.height}`, info.durationMs, info.chapters);

// 2. Fast zero-reencode keyframe trim (5s -> 15s)
const trimmed = await trimVideo(mp4, {
  startMs: 5_000,
  endMs: 15_000,
  mode: "keyframe",
});
await writeFile("trimmed.mp4", trimmed.data);

// 3. Remove a middle section or keep multiple highlight clips
const spliced = await spliceVideo(mp4, {
  keepSegments: [
    { startMs: 0, endMs: 4_000 },
    { startMs: 10_000, endMs: 18_000 },
  ],
});

// 4. Parse, validate overlaps, remap to kept segments, and export VTT
const rawSrt = "1\n00:00:01,000 --> 00:00:03,500\nIntro scene\n";
const cues = parseSubtitles(rawSrt);
const checked = validateSubtitles(cues, { durationMs: info.durationMs, autoResolveOverlaps: true });
const shifted = remapSubtitles(checked.normalizedCues, [{ startMs: 10_000, endMs: 18_000 }]);
const vtt = formatSubtitles(shifted, "vtt");

// 5. Extract representative keyframes (or uniform/scene-delta frames via WebCodecs or adapter)
const frames = await extractVideoFrames(mp4, {
  strategy: "keyframes",
  count: 4,
  format: "webp",
  maxDimension: 640,
});

// 6. Generate a single timestamped Vision-AI contact sheet WebP
const sheet = await buildVideoContactSheet(mp4, {
  strategy: "keyframes",
  count: 6,
  columns: 3,
  showTimestamps: true,
});
await writeFile("contact-sheet.webp", sheet.data);
```

---

## API Overview

### Inspection & Frame Extraction

| Hàm | Mô tả |
| --- | --- |
| `probeVideo(input, options?)` | Đọc header MP4/MOV/WebM/MKV, track, cờ HDR, góc xoay, chapter và keyframe |
| `probeVideoStream(stream, options?)` | Đọc metadata tăng dần từ `ReadableStream<Uint8Array>` |
| `extractVideoFrames(input, options)` | Trích xuất khung hình theo `timestamps`, `uniform`, `interval`, `keyframes` hoặc `scene-delta` |
| `evaluateFrameQuality(rgba, width, height, filter?)` | Chấm điểm độ sáng/độ nét khung hình để lọc khung đen hoặc mờ |
| `buildVideoContactSheet(input, options?)` | Ghép các khung hình đã trích thành một contact sheet WebP kèm mốc thời gian tùy chọn |
| `getVideoCapabilities()` | Kiểm tra khả năng WebCodecs và codec adapter đã đăng ký |

### Editing, Audio Muxing & Export

| Hàm | Mô tả |
| --- | --- |
| `trimVideo(input, options)` | Cắt giữa `startMs` và `endMs` (`mode: "keyframe"` không mất dữ liệu hoặc `"accurate"` encode lại) |
| `spliceVideo(input, options)` | Cắt/ghép nhiều đoạn qua `keepSegments` hoặc `removeSegments` |
| `demuxAudioTrack(input, options?)` | Tách một track âm thanh nhúng thành byte AAC/Opus/WAV độc lập |
| `assignAudioToVideo(videoInput, audioInput, options?)` | Thay thế hoặc thêm track âm thanh với kiểu khớp `trim-audio`, `loop-audio`, `shortest` hoặc `keep-all` |
| `exportVideoAnimation(input, options?)` | Xuất ảnh động `webp` hoặc `gif` trong giới hạn `maxBytes` |

### Subtitles, Pipelines, Batch & Runtime

| Hàm | Mô tả |
| --- | --- |
| `parseSubtitles(text)` | Tự nhận diện và phân tích phụ đề `.srt` hoặc `.vtt` thành các cue định kiểu |
| `validateSubtitles(cues, options?)` | Phát hiện chồng lấn, mốc thời gian đảo ngược và cue vượt biên (hỗ trợ tự sửa) |
| `remapSubtitles(cues, keptSegments)` | Tính lại mốc thời gian phụ đề sau khi cắt hoặc ghép đoạn video |
| `formatSubtitles(cues, format)` | Xuất các cue ngược lại thành chuỗi `"srt"` hoặc `"vtt"` |
| `burnSubtitlesOnFrame(rgba, width, height, cues, timestampMs, options?)` | Vẽ chữ phụ đề đang hoạt động lên buffer khung hình RGBA thô |
| `runVideoPipeline(input, steps, options?)` | Chuỗi các bước `trim`, `splice`, `assignAudio` và `muxSubtitles` kèm tiến độ & `AbortSignal` |
| `runVideoBatch(inputs, fn, options?)` | Thực thi hàng loạt đồng thời với backpressure và cô lập lỗi |
| `initVideoWasm(source?)` / `configureVideoRuntime(config)` / `disposeVideoWorkers()` | Khởi tạo Wasm tùy chỉnh và điều khiển worker pool |
| `registerVideoCodecAdapter(adapter)` | Đăng ký bộ giải mã/mã hóa khung hình phần mềm hoặc phần cứng tùy chỉnh |

---

## AI Agent Tools (`@zealakit/media-video/tools`)

Cung cấp **9 công cụ JSON-schema** cùng `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` và `toMcpTools`:

- `media_video_inspect`
- `media_video_trim`
- `media_video_extract_frames`
- `media_video_demux_audio`
- `media_video_splice`
- `media_video_export_animation`
- `media_video_assign_audio`
- `media_video_subtitles`
- `media_video_contact_sheet`

```ts
import {
  VIDEO_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toGeminiTools,
} from "@zealakit/media-video/tools";

const execute = createMediaToolExecutor({
  getBytes: async (ref) => loadFromStorage(ref),
  putBytes: async (bytes, mimeType) => saveToStorage(bytes, mimeType),
});

const geminiTools = toGeminiTools(VIDEO_TOOL_DEFINITIONS);
const result = await execute("media_video_inspect", { fileRef: "clip_1" });
```

---

## Common Error Codes (`MediaError`)

| Mã lỗi | Ý nghĩa |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Dữ liệu rỗng hoặc đầu vào vượt quá `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Thao tác bị hủy hoặc quá thời gian |
| `MD3001_INVALID_CONTAINER` | Container MP4/MOV/WebM lỗi hoặc không được hỗ trợ |
| `MD3002_ENCRYPTED_MEDIA` | Phát hiện luồng video mã hóa DRM (không hỗ trợ) |
| `MD3003_CODEC_UNSUPPORTED` | Codec âm thanh/video trong container không được hỗ trợ nếu thiếu adapter |
| `MD3004_WEBCODECS_UNAVAILABLE` | Cần giải mã pixel nhưng không có WebCodecs và codec adapter tùy chỉnh |
| `MD3005_INVALID_TRIM_RANGE` | `startMs >= endMs` hoặc khoảng âm/vượt quá biên |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | Cú pháp SRT/VTT sai hoặc các cue phụ đề không hợp lệ |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | GIF/WebP động không thể nén dưới `maxBytes` |
| `MD3009_AUDIO_ASSIGN_INVALID` | Track âm thanh không khớp hoặc tùy chọn gán âm thanh không hợp lệ |

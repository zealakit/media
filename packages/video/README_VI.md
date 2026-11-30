# @zealakit/media-video

Gói Rust + WebAssembly xử lý video không phụ thuộc thư viện ngoài (`"dependencies": {}`): đọc thông số MP4/MOV/WebM, cắt keyframe/frame-accurate, ghép nối đoạn (`splice`), trích xuất khung hình, tạo lưới ảnh contact sheet, phụ đề `.srt`/`.vtt` và xuất GIF/Animated WebP.

- **Phiên bản:** `1.0.0-beta.1`
- **Node runtime:** `>=20`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-video
```

---

## Bắt đầu nhanh

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  buildVideoContactSheet,
  extractVideoFrames,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  spliceVideo,
  trimVideo,
} from "@zealakit/media-video";

const mp4 = new Uint8Array(await readFile("demo.mp4"));

// 1. Đọc thông số container, tracks, FPS thực tế, HDR và danh sách keyframe
const info = await probeVideo(mp4);

// 2. Cắt video theo keyframe không cần encode lại (giây 5 -> giây 15)
const trimmed = await trimVideo(mp4, { startMs: 5_000, endMs: 15_000, mode: "keyframe" });
await writeFile("trimmed.mp4", trimmed.data);

// 3. Cắt bỏ đoạn thừa hoặc chỉ giữ các đoạn highlight
const spliced = await spliceVideo(mp4, {
  keepSegments: [
    { startMs: 0, endMs: 4_000 },
    { startMs: 10_000, endMs: 18_000 },
  ],
});

// 4. Đọc và dịch chuyển mốc phụ đề theo các đoạn được giữ
const cues = parseSubtitles("1\n00:00:01,000 --> 00:00:03,500\nGioi thieu\n");
const shifted = remapSubtitles(cues, [{ startMs: 10_000, endMs: 18_000 }]);
const vtt = formatSubtitles(shifted, "vtt");

// 5. Tạo lưới ảnh xem trước kèm mốc thời gian cho Vision AI
const sheet = await buildVideoContactSheet(mp4, {
  strategy: "keyframes",
  count: 6,
  columns: 3,
  showTimestamps: true,
});
await writeFile("contact-sheet.webp", sheet.data);
```

> **Lưu ý giải mã khung hình:** Trên trình duyệt, thư viện tự dùng WebCodecs khi cần chế độ `accurate` hoặc `uniform`/`scene-delta`. Trong Node hoặc môi trường không có WebCodecs, hãy dùng `mode: "keyframe"` / `strategy: "keyframes"`, truyền `fallbackToKeyframe: true`, hoặc đăng ký codec qua `registerVideoCodecAdapter()`.

---

## Tổng quan API

- **Kiểm tra & Trích xuất khung hình:** `probeVideo`, `probeVideoStream`, `extractVideoFrames`, `evaluateFrameQuality`, `buildVideoContactSheet`, `getVideoCapabilities`.
- **Chỉnh sửa & Âm thanh:** `trimVideo`, `spliceVideo`, `demuxAudioTrack`, `assignAudioToVideo`, `exportVideoAnimation`.
- **Phụ đề:** `parseSubtitles`, `validateSubtitles`, `remapSubtitles`, `formatSubtitles`, `burnSubtitlesOnFrame`.
- **Pipeline, Batch & Runtime:** `runVideoPipeline`, `runVideoBatch`, `initVideoWasm`, `configureVideoRuntime`, `disposeVideoWorkers`, `registerVideoCodecAdapter`.

---

## AI Agent `/tools` (`@zealakit/media-video/tools`)

Xuất khẩu **9 công cụ**: `media_video_inspect`, `media_video_trim`, `media_video_extract_frames`, `media_video_demux_audio`, `media_video_splice`, `media_video_export_animation`, `media_video_assign_audio`, `media_video_subtitles`, `media_video_contact_sheet` cùng `createMediaToolExecutor`, `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools`, `toMcpTools`.

---

## Mã lỗi thường gặp (`MediaError`)

| Mã lỗi | Ý nghĩa |
| --- | --- |
| `MD3001_INVALID_CONTAINER` | File MP4/MOV/WebM hỏng hoặc sai định dạng |
| `MD3002_ENCRYPTED_MEDIA` | Video được mã hóa DRM (không hỗ trợ) |
| `MD3003_CODEC_UNSUPPORTED` / `MD3004_WEBCODECS_UNAVAILABLE` | Codec không được hỗ trợ hoặc thiếu WebCodecs/adapter để giải mã khung hình |
| `MD3005_INVALID_TRIM_RANGE` | Khoảng cắt `startMs..endMs` không hợp lệ |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | Sai định dạng SRT/VTT hoặc mốc thời gian cue bị lỗi |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | Không thể xuất GIF/WebP nhỏ hơn giới hạn `maxBytes` |

Xem gói UI: [React](../video-react/README_VI.md) · [Vue](../video-vue/README_VI.md) · [Svelte](../video-svelte/README_VI.md) · [Vanilla](../video-vanilla/README_VI.md).

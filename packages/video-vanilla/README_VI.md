# @zealakit/media-video-vanilla

Bộ điều khiển DOM thuần (không cần framework) để cắt video, kéo thanh timeline và hiển thị track phân đoạn với `@zealakit/media-video`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-video`, `@zealakit/ui-engine`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-video @zealakit/media-video-vanilla @zealakit/ui-engine
```

---

## Bắt đầu nhanh

```ts
import {
  attachVideoScrubber,
  createVideoTrimmer,
} from "@zealakit/media-video-vanilla";

const root = document.getElementById("video-editor")!;
const trimmer = createVideoTrimmer(root, {
  source: videoBlob,
  durationMs: 12_000,
  trimStartMs: 1_000,
  trimEndMs: 8_000,
});

const scrubberEl = root.querySelector('[data-slot="video-scrubber"]') as HTMLElement;
const detachScrubber = attachVideoScrubber(scrubberEl, trimmer.controller, () =>
  root.getBoundingClientRect(),
);

const trimmed = await trimmer.exportTrim({ mode: "keyframe" });

detachScrubber();
trimmer.destroy();
```

Các hàm chính: `createVideoTrimmer`, `attachVideoSegmentTrack`, `attachVideoScrubber`.

Xem thêm: [`@zealakit/media-video`](../video/README_VI.md).

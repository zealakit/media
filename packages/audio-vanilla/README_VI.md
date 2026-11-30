# @zealakit/media-audio-vanilla

Bộ điều khiển DOM thuần (không cần framework) cho sóng âm canvas, tay kéo cắt audio, kim chạy playhead và phân đoạn người nói với `@zealakit/media-audio`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-audio`, `@zealakit/ui-engine`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-audio @zealakit/media-audio-vanilla @zealakit/ui-engine
```

---

## Bắt đầu nhanh

```ts
import {
  attachAudioPlayhead,
  createAudioTrimmer,
} from "@zealakit/media-audio-vanilla";

const root = document.getElementById("audio-editor")!;
const trimmer = createAudioTrimmer(root, {
  source: audioBlob,
  durationMs: 30_000,
  trimStartMs: 0,
  trimEndMs: 30_000,
});

const playheadEl = root.querySelector('[data-slot="audio-playhead"]') as HTMLElement;
const detachPlayhead = attachAudioPlayhead(playheadEl, trimmer.controller, () =>
  root.getBoundingClientRect(),
);

const chunks = await trimmer.exportSplit({ maxChunkDurationMs: 15_000 });

detachPlayhead();
trimmer.destroy();
```

Các hàm chính: `createAudioTrimmer`, `attachAudioSpeakerTurns`, `attachAudioPlayhead`.

Xem thêm: [`@zealakit/media-audio`](../audio/README_VI.md).

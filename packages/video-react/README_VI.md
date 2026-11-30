# @zealakit/media-video-react

Bộ component React headless (`"use client"`) không kèm CSS để xây dựng thanh cắt video, track phân đoạn, scrubber kéo thời gian, thước thời gian và mốc chương cho `@zealakit/media-video`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-video`, `@zealakit/ui-engine`, `react >=18 <20`, `react-dom >=18 <20`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-video @zealakit/media-video-react @zealakit/ui-engine
```

---

## Bắt đầu nhanh

```tsx
"use client";

import {
  VideoRoot,
  VideoScrubber,
  VideoTimelineRuler,
  VideoTrimHandle,
  VideoTrimmer,
  useVideoState,
} from "@zealakit/media-video-react";

function TrimReadout() {
  const state = useVideoState();
  return <p>{Math.round(state.trimStartMs)}ms - {Math.round(state.trimEndMs)}ms</p>;
}

export function ClipEditor({ durationMs }: { durationMs: number }) {
  return (
    <VideoRoot durationMs={durationMs} trimStartMs={0} trimEndMs={durationMs}>
      <VideoTimelineRuler stepMs={1000} />
      <VideoTrimmer className="relative h-12">
        <VideoScrubber />
        <VideoTrimHandle side="start" />
        <VideoTrimHandle side="end" />
      </VideoTrimmer>
      <TrimReadout />
    </VideoRoot>
  );
}
```

Hỗ trợ `asChild` để gắn trực tiếp `data-slot`, ARIA và tương tác lên phần tử riêng của bạn.

---

## Thành phần xuất khẩu & CSS Slots

- **Components & Hooks:** `VideoRoot`, `VideoTrimmer`, `VideoTrimHandle`, `VideoSegmentTrack`, `VideoTimelineRuler`, `VideoScrubber`, `VideoChapterMarkers`, `useVideoState()`, `useVideoContext()`
- **Selectors & biến CSS:** `[data-slot="video-*"]`, `--media-playhead`, `--media-trim-start`, `--media-trim-end`, `--media-ruler-step`.

Xem thêm: [`@zealakit/media-video`](../video/README_VI.md).

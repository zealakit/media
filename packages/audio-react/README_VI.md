# @zealakit/media-audio-react

Bộ component React headless (`"use client"`) không kèm CSS để xây dựng trình hiển thị sóng âm, tay kéo cắt audio, thước thời gian, kim chạy (playhead) và điều hướng đoạn thoại cho `@zealakit/media-audio`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-audio`, `@zealakit/ui-engine`, `react >=18 <20`, `react-dom >=18 <20`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-audio @zealakit/media-audio-react @zealakit/ui-engine
```

---

## Bắt đầu nhanh

```tsx
"use client";

import {
  AudioPlayhead,
  AudioRoot,
  AudioTimeRuler,
  AudioTrimHandle,
  AudioWaveform,
  useAudioState,
} from "@zealakit/media-audio-react";

function AudioReadout() {
  const state = useAudioState();
  return <p>{Math.round(state.trimStartMs)}ms - {Math.round(state.trimEndMs)}ms</p>;
}

export function PodcastTrimmer({ durationMs }: { durationMs: number }) {
  return (
    <AudioRoot durationMs={durationMs} trimStartMs={0} trimEndMs={durationMs}>
      <AudioTimeRuler stepMs={1000} />
      <AudioWaveform durationMs={durationMs} className="relative h-16">
        <AudioPlayhead />
        <AudioTrimHandle side="start" />
        <AudioTrimHandle side="end" />
      </AudioWaveform>
      <AudioReadout />
    </AudioRoot>
  );
}
```

Hỗ trợ `asChild` để gắn trực tiếp `data-slot`, ARIA và sự kiện lên phần tử tùy chỉnh.

---

## Thành phần xuất khẩu & CSS Slots

- `AudioRoot`, `AudioWaveform`, `AudioTrimHandle`, `AudioTimeRuler`, `AudioPlayhead`, `AudioSegmentNav`, `useAudioState()`, `useAudioContext()`
- Selectors: `[data-slot="audio-*"]`, `--media-playhead`, `--media-trim-start`, `--media-trim-end`, `--media-ruler-step`.

Xem thêm: [`@zealakit/media-audio`](../audio/README_VI.md).

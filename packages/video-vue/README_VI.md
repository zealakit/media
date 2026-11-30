# @zealakit/media-video-vue

Bộ component Vue 3 thuần TypeScript (`defineComponent` + `h()`, không kèm CSS) để xây dựng timeline cắt video, scrubber, thước thời gian và mốc chương cho `@zealakit/media-video`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-video`, `@zealakit/ui-engine`, `vue >=3.4 <4`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-video @zealakit/media-video-vue @zealakit/ui-engine
```

---

## Bắt đầu nhanh

```vue
<script setup lang="ts">
import {
  VideoRoot,
  VideoScrubber,
  VideoTimelineRuler,
  VideoTrimHandle,
  VideoTrimmer,
} from "@zealakit/media-video-vue";

defineProps<{ durationMs: number }>();
</script>

<template>
  <VideoRoot :duration-ms="durationMs" :trim-start-ms="0" :trim-end-ms="durationMs">
    <VideoTimelineRuler :step-ms="1000" />
    <VideoTrimmer class="relative h-12">
      <VideoScrubber />
      <VideoTrimHandle side="start" />
      <VideoTrimHandle side="end" />
    </VideoTrimmer>
  </VideoRoot>
</template>
```

Truyền `:as-child="true"` với một node con duy nhất để gắn trực tiếp lên phần tử tùy chỉnh.

---

## Thành phần xuất khẩu & CSS Slots

- `VideoRoot`, `VideoTrimmer`, `VideoTrimHandle`, `VideoSegmentTrack`, `VideoTimelineRuler`, `VideoScrubber`, `VideoChapterMarkers`
- Selectors: `[data-slot="video-*"]`, `--media-playhead`, `--media-trim-start`, `--media-trim-end`, `--media-ruler-step`.

Xem thêm: [`@zealakit/media-video`](../video/README_VI.md).

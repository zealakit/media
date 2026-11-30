# @zealakit/media-audio-vue

Bộ component Vue 3 thuần TypeScript (`defineComponent` + `h()`, không kèm CSS) cho sóng âm, tay kéo cắt audio, thước thời gian, playhead và điều hướng phân đoạn của `@zealakit/media-audio`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-audio`, `@zealakit/ui-engine`, `vue >=3.4 <4`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-audio @zealakit/media-audio-vue @zealakit/ui-engine
```

---

## Bắt đầu nhanh

```vue
<script setup lang="ts">
import {
  AudioPlayhead,
  AudioRoot,
  AudioTimeRuler,
  AudioTrimHandle,
  AudioWaveform,
} from "@zealakit/media-audio-vue";

defineProps<{ durationMs: number }>();
</script>

<template>
  <AudioRoot :duration-ms="durationMs" :trim-start-ms="0" :trim-end-ms="durationMs">
    <AudioTimeRuler :step-ms="1000" />
    <AudioWaveform :duration-ms="durationMs" class="relative h-16">
      <AudioPlayhead />
      <AudioTrimHandle side="start" />
      <AudioTrimHandle side="end" />
    </AudioWaveform>
  </AudioRoot>
</template>
```

Truyền `:as-child="true"` với một node con duy nhất để gắn trực tiếp lên phần tử tùy chỉnh.

---

## Thành phần xuất khẩu & CSS Slots

- `AudioRoot`, `AudioWaveform`, `AudioTrimHandle`, `AudioTimeRuler`, `AudioPlayhead`, `AudioSegmentNav`
- Selectors: `[data-slot="audio-*"]`, `--media-playhead`, `--media-trim-start`, `--media-trim-end`, `--media-ruler-step`.

Xem thêm: [`@zealakit/media-audio`](../audio/README_VI.md).

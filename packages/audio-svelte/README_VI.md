# @zealakit/media-audio-svelte

Bộ component Svelte 5 (runes `$props()`, snippet `child`, không kèm CSS) cho sóng âm, tay kéo cắt audio, thước thời gian, playhead và điều hướng đoạn thoại của `@zealakit/media-audio`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-audio`, `@zealakit/ui-engine`, `svelte ^5.0.0`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-audio @zealakit/media-audio-svelte @zealakit/ui-engine
```

---

## Bắt đầu nhanh

```svelte
<script lang="ts">
  import {
    AudioPlayhead,
    AudioRoot,
    AudioTimeRuler,
    AudioTrimHandle,
    AudioWaveform,
  } from "@zealakit/media-audio-svelte";

  let { durationMs }: { durationMs: number } = $props();
</script>

<AudioRoot {durationMs} trimStartMs={0} trimEndMs={durationMs}>
  <AudioTimeRuler stepMs={1000} />
  <AudioWaveform {durationMs}>
    <AudioPlayhead />
    <AudioTrimHandle side="start" />
    <AudioTrimHandle side="end" />
  </AudioWaveform>
</AudioRoot>
```

Dùng `asChild` + `{#snippet child({ props })}` để gắn trực tiếp ARIA và tương tác lên thẻ tùy chỉnh.

---

## Thành phần xuất khẩu & CSS Slots

- `AudioRoot`, `AudioWaveform`, `AudioTrimHandle`, `AudioTimeRuler`, `AudioPlayhead`, `AudioSegmentNav`, `getAudioContext()`, `setAudioContext()`
- Selectors: `[data-slot="audio-*"]`, `--media-playhead`, `--media-trim-start`, `--media-trim-end`.

Xem thêm: [`@zealakit/media-audio`](../audio/README_VI.md).

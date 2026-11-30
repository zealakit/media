# @zealakit/media-video-svelte

Bộ component Svelte 5 (runes `$props()`, snippet `child`, không kèm CSS) cho trình cắt video, thanh phân đoạn, scrubber, thước thời gian và mốc chương của `@zealakit/media-video`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-video`, `@zealakit/ui-engine`, `svelte ^5.0.0`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-video @zealakit/media-video-svelte @zealakit/ui-engine
```

---

## Bắt đầu nhanh

```svelte
<script lang="ts">
  import {
    VideoRoot,
    VideoScrubber,
    VideoTimelineRuler,
    VideoTrimHandle,
    VideoTrimmer,
  } from "@zealakit/media-video-svelte";

  let { durationMs }: { durationMs: number } = $props();
</script>

<VideoRoot {durationMs} trimStartMs={0} trimEndMs={durationMs}>
  <VideoTimelineRuler stepMs={1000} />
  <VideoTrimmer>
    <VideoScrubber />
    <VideoTrimHandle side="start" />
    <VideoTrimHandle side="end" />
  </VideoTrimmer>
</VideoRoot>
```

Dùng `asChild` kèm `{#snippet child({ props })}` để giữ toàn bộ ARIA và kéo thả trên thẻ riêng của bạn.

---

## Thành phần xuất khẩu & CSS Slots

- `VideoRoot`, `VideoTrimmer`, `VideoTrimHandle`, `VideoSegmentTrack`, `VideoTimelineRuler`, `VideoScrubber`, `VideoChapterMarkers`, `getVideoContext()`, `setVideoContext()`
- Selectors: `[data-slot="video-*"]`, `--media-playhead`, `--media-trim-start`, `--media-trim-end`.

Xem thêm: [`@zealakit/media-video`](../video/README_VI.md).

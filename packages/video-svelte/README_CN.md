# @zealakit/media-video-svelte

基于 Svelte 5 Runes（`$props()` 与 `child` snippet）的零样式视频剪辑原语，配合 `@zealakit/media-video` 提供裁剪手柄、分段轨道、进度条拖动与标尺功能。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-video`、`@zealakit/ui-engine`、`svelte ^5.0.0`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-video @zealakit/media-video-svelte @zealakit/ui-engine
```

---

## 快速开始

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

使用 `asChild` + `{#snippet child({ props })}` 可保留完整 ARIA 与拖拽事件绑定到自定义元素。

---

## 导出组件与样式钩子

- `VideoRoot`、`VideoTrimmer`、`VideoTrimHandle`、`VideoSegmentTrack`、`VideoTimelineRuler`、`VideoScrubber`、`VideoChapterMarkers`、`getVideoContext()`、`setVideoContext()`
- 选择器：`[data-slot="video-*"]`、`--media-playhead`、`--media-trim-start`、`--media-trim-end`。

另见：[`@zealakit/media-video`](../video/README_CN.md)。

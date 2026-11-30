# @zealakit/media-video-vue

纯 TypeScript 编写的零样式 Vue 3 视频剪辑原语（`defineComponent` + `h()`），配合 `@zealakit/media-video` 提供裁剪手柄、分段轨道、进度条拖动、标尺与章节标记。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-video`、`@zealakit/ui-engine`、`vue >=3.4 <4`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-video @zealakit/media-video-vue @zealakit/ui-engine
```

---

## 快速开始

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

传入 `:as-child="true"` 并包含单个子节点即可合并至自定义标签。

---

## 导出组件与样式钩子

- `VideoRoot`、`VideoTrimmer`、`VideoTrimHandle`、`VideoSegmentTrack`、`VideoTimelineRuler`、`VideoScrubber`、`VideoChapterMarkers`
- 选择器与变量：`[data-slot="video-*"]`、`--media-playhead`、`--media-trim-start`、`--media-trim-end`、`--media-ruler-step`。

另见：[`@zealakit/media-video`](../video/README_CN.md)。

# @zealakit/media-audio-vue

纯 TypeScript 编写的零样式 Vue 3 音频编辑原语（`defineComponent` + `h()`），配合 `@zealakit/media-audio` 提供波形容器、裁剪手柄、标尺、播放头与分段导航。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-audio`、`@zealakit/ui-engine`、`vue >=3.4 <4`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-audio @zealakit/media-audio-vue @zealakit/ui-engine
```

---

## 快速开始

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

传入 `:as-child="true"` 并提供单个子节点，即可合并属性到自定义标签上。

---

## 导出组件与样式钩子

- `AudioRoot`、`AudioWaveform`、`AudioTrimHandle`、`AudioTimeRuler`、`AudioPlayhead`、`AudioSegmentNav`
- 选择器：`[data-slot="audio-*"]`、`--media-playhead`、`--media-trim-start`、`--media-trim-end`、`--media-ruler-step`。

另见：[`@zealakit/media-audio`](../audio/README_CN.md)。

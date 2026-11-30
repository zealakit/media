# @zealakit/media-audio-svelte

基于 Svelte 5 Runes（`$props()` 与 `child` snippet）的零样式音频编辑原语，配合 `@zealakit/media-audio` 实现波形容器、裁剪手柄、时间标尺、播放头与分段导航。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-audio`、`@zealakit/ui-engine`、`svelte ^5.0.0`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-audio @zealakit/media-audio-svelte @zealakit/ui-engine
```

---

## 快速开始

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

结合 `asChild` + `{#snippet child({ props })}` 可保留完整 ARIA 与拖拽绑定到自定义元素上。

---

## 导出组件与样式钩子

- `AudioRoot`、`AudioWaveform`、`AudioTrimHandle`、`AudioTimeRuler`、`AudioPlayhead`、`AudioSegmentNav`、`getAudioContext()`、`setAudioContext()`
- 选择器：`[data-slot="audio-*"]`、`--media-playhead`、`--media-trim-start`、`--media-trim-end`。

另见：[`@zealakit/media-audio`](../audio/README_CN.md)。

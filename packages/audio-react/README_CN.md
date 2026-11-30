# @zealakit/media-audio-react

零样式、无障碍的 React 音频编辑原语（`"use client"`），配合 `@zealakit/media-audio` 实现波形容器、裁剪手柄、时间标尺、播放头与语音分段导航。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-audio`、`@zealakit/ui-engine`、`react >=18 <20`、`react-dom >=18 <20`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-audio @zealakit/media-audio-react @zealakit/ui-engine
```

---

## 快速开始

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

支持 `asChild`，将 `data-slot`、ARIA 属性与交互事件直接绑定到自定义元素上。

---

## 导出组件与样式钩子

- `AudioRoot`、`AudioWaveform`、`AudioTrimHandle`、`AudioTimeRuler`、`AudioPlayhead`、`AudioSegmentNav`、`useAudioState()`、`useAudioContext()`
- 选择器：`[data-slot="audio-*"]`、`--media-playhead`、`--media-trim-start`、`--media-trim-end`、`--media-ruler-step`。

另见：[`@zealakit/media-audio`](../audio/README_CN.md)。

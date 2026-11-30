# @zealakit/media-video-react

零样式、无障碍的 React 视频剪辑原语（`"use client"`），配合 `@zealakit/media-video` 实现时间轴裁剪手柄、分段轨道、进度条拖动、标尺与章节标记。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-video`、`@zealakit/ui-engine`、`react >=18 <20`、`react-dom >=18 <20`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-video @zealakit/media-video-react @zealakit/ui-engine
```

---

## 快速开始

```tsx
"use client";

import {
  VideoRoot,
  VideoScrubber,
  VideoTimelineRuler,
  VideoTrimHandle,
  VideoTrimmer,
  useVideoState,
} from "@zealakit/media-video-react";

function TrimReadout() {
  const state = useVideoState();
  return <p>{Math.round(state.trimStartMs)}ms - {Math.round(state.trimEndMs)}ms</p>;
}

export function ClipEditor({ durationMs }: { durationMs: number }) {
  return (
    <VideoRoot durationMs={durationMs} trimStartMs={0} trimEndMs={durationMs}>
      <VideoTimelineRuler stepMs={1000} />
      <VideoTrimmer className="relative h-12">
        <VideoScrubber />
        <VideoTrimHandle side="start" />
        <VideoTrimHandle side="end" />
      </VideoTrimmer>
      <TrimReadout />
    </VideoRoot>
  );
}
```

全组件支持 `asChild`，可将 `data-slot`、ARIA 属性与交互事件绑定至自定义标签。

---

## 导出组件与样式钩子

- `VideoRoot`、`VideoTrimmer`、`VideoTrimHandle`、`VideoSegmentTrack`、`VideoTimelineRuler`、`VideoScrubber`、`VideoChapterMarkers`、`useVideoState()`、`useVideoContext()`
- 选择器与变量：`[data-slot="video-*"]`、`--media-playhead`、`--media-trim-start`、`--media-trim-end`、`--media-ruler-step`。

另见：[`@zealakit/media-video`](../video/README_CN.md)。

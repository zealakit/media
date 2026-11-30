# @zealakit/media-video-vanilla

面向原生 DOM（无框架依赖）的 `@zealakit/media-video` 视频裁剪器、片段轨道与进度条控制器。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-video`、`@zealakit/ui-engine`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-video @zealakit/media-video-vanilla @zealakit/ui-engine
```

---

## 快速开始

```ts
import {
  attachVideoScrubber,
  createVideoTrimmer,
} from "@zealakit/media-video-vanilla";

const root = document.getElementById("video-editor")!;
const trimmer = createVideoTrimmer(root, {
  source: videoBlob,
  durationMs: 12_000,
  trimStartMs: 1_000,
  trimEndMs: 8_000,
});

const scrubberEl = root.querySelector('[data-slot="video-scrubber"]') as HTMLElement;
const detachScrubber = attachVideoScrubber(scrubberEl, trimmer.controller, () =>
  root.getBoundingClientRect(),
);

const trimmed = await trimmer.exportTrim({ mode: "keyframe" });

detachScrubber();
trimmer.destroy();
```

主要导出：`createVideoTrimmer`、`attachVideoSegmentTrack`、`attachVideoScrubber`。

另见：[`@zealakit/media-video`](../video/README_CN.md)。

# @zealakit/media-audio-vanilla

面向原生 DOM（无框架依赖）的 `@zealakit/media-audio` 波形画布、裁剪手柄、说话人分段与播放头控制器。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-audio`、`@zealakit/ui-engine`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-audio @zealakit/media-audio-vanilla @zealakit/ui-engine
```

---

## 快速开始

```ts
import {
  attachAudioPlayhead,
  createAudioTrimmer,
} from "@zealakit/media-audio-vanilla";

const root = document.getElementById("audio-editor")!;
const trimmer = createAudioTrimmer(root, {
  source: audioBlob,
  durationMs: 30_000,
  trimStartMs: 0,
  trimEndMs: 30_000,
});

const playheadEl = root.querySelector('[data-slot="audio-playhead"]') as HTMLElement;
const detachPlayhead = attachAudioPlayhead(playheadEl, trimmer.controller, () =>
  root.getBoundingClientRect(),
);

const chunks = await trimmer.exportSplit({ maxChunkDurationMs: 15_000 });

detachPlayhead();
trimmer.destroy();
```

主要导出：`createAudioTrimmer`、`attachAudioSpeakerTurns`、`attachAudioPlayhead`。

另见：[`@zealakit/media-audio`](../audio/README_CN.md)。

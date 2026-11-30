# @zealakit/media-video

零依赖（`"dependencies": {}`）的 Rust + WebAssembly 视频处理核心包，支持容器探测、关键帧与逐帧精确裁剪、多段拼接、抽帧、时间轴缩略图网格、字幕处理与 GIF/动态 WebP 导出。

- **版本：** `1.0.0-beta.1`
- **Node 环境：** `>=20`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-video
```

---

## 快速开始

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  buildVideoContactSheet,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  spliceVideo,
  trimVideo,
} from "@zealakit/media-video";

const mp4 = new Uint8Array(await readFile("demo.mp4"));

// 1. 探测容器格式、音视频轨、帧率、HDR 与关键帧
const info = await probeVideo(mp4);

// 2. 无重编码关键帧裁剪（5s 至 15s）
const trimmed = await trimVideo(mp4, { startMs: 5_000, endMs: 15_000, mode: "keyframe" });
await writeFile("trimmed.mp4", trimmed.data);

// 3. 多片段保留拼接
const spliced = await spliceVideo(mp4, {
  keepSegments: [
    { startMs: 0, endMs: 4_000 },
    { startMs: 10_000, endMs: 18_000 },
  ],
});

// 4. 解析并重算字幕时间轴
const cues = parseSubtitles("1\n00:00:01,000 --> 00:00:03,500\n开场画面\n");
const shifted = remapSubtitles(cues, [{ startMs: 10_000, endMs: 18_000 }]);
const vtt = formatSubtitles(shifted, "vtt");

// 5. 生成带时间戳的 WebP 缩略图网格（供 Vision-AI 分析）
const sheet = await buildVideoContactSheet(mp4, {
  strategy: "keyframes",
  count: 6,
  columns: 3,
  showTimestamps: true,
});
await writeFile("contact-sheet.webp", sheet.data);
```

> **像素解码说明：** 在支持 WebCodecs 的浏览器中可使用逐帧 `accurate` 模式及 `uniform`/`scene-delta` 抽帧；在 Node 或无 WebCodecs 环境下请使用 `mode: "keyframe"` / `strategy: "keyframes"`、开启 `fallbackToKeyframe: true`，或通过 `registerVideoCodecAdapter()` 注册外部编解码器。

---

## API 概览

- **探测与抽帧：**`probeVideo`、`probeVideoStream`、`extractVideoFrames`、`evaluateFrameQuality`、`buildVideoContactSheet`、`getVideoCapabilities`。
- **剪辑、音轨合成与动图导出：**`trimVideo`、`spliceVideo`、`demuxAudioTrack`、`assignAudioToVideo`、`exportVideoAnimation`。
- **字幕工具：**`parseSubtitles`、`validateSubtitles`、`remapSubtitles`、`formatSubtitles`、`burnSubtitlesOnFrame`。
- **流水线、批处理与运行时：**`runVideoPipeline`、`runVideoBatch`、`initVideoWasm`、`configureVideoRuntime`、`disposeVideoWorkers`、`registerVideoCodecAdapter`。

---

## AI Agent 工具（`@zealakit/media-video/tools`）

包含 **9 个视频工具**：`media_video_inspect`、`media_video_trim`、`media_video_extract_frames`、`media_video_demux_audio`、`media_video_splice`、`media_video_export_animation`、`media_video_assign_audio`、`media_video_subtitles`、`media_video_contact_sheet`，以及 `createMediaToolExecutor`、`toGeminiTools`、`toOpenAiTools`、`toAnthropicTools`、`toMcpTools`。

---

## 常见错误码（`MediaError`）

| 错误码 | 含义 |
| --- | --- |
| `MD3001_INVALID_CONTAINER` | MP4/MOV/WebM 容器损坏或格式不受支持 |
| `MD3002_ENCRYPTED_MEDIA` | 检测到加密/DRM 流（不支持） |
| `MD3003_CODEC_UNSUPPORTED` / `MD3004_WEBCODECS_UNAVAILABLE` | 缺少 WebCodecs 或外部适配器，无法解码像素帧 |
| `MD3005_INVALID_TRIM_RANGE` | 裁剪起止区间无效 |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | SRT/VTT 语法或时间轴非法 |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | 导出的 GIF/WebP 超出 `maxBytes` 预算 |

相关 UI 适配器：[React](../video-react/README_CN.md) · [Vue](../video-vue/README_CN.md) · [Svelte](../video-svelte/README_CN.md) · [Vanilla](../video-vanilla/README_CN.md)。

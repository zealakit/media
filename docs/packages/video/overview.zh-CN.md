# @zealakit/media-video

[English](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md)

零依赖的 Rust + WebAssembly 视频处理核心包，支持容器探测、关键帧与逐帧精确裁剪、多段拼接、抽帧、时间轴缩略图网格、字幕处理与 GIF/动态 WebP 导出。

状态：**`1.0.0-beta.4` — beta 预发布版本；在 `1.0.0` 之前 API 可能调整。** 容器：MP4、MOV、WebM、MKV（探测）；MP4/MOV 无损容器编辑；GIF89a 与动态 WebP 导出。Node 运行时：`>=20`（`"dependencies": {}`）。协议：MIT (`nqhed - Huy Ed. Nguyen`)。

> **Note**
> 在支持 WebCodecs 的浏览器中，`@zealakit/media-video` 会自动使用 WebCodecs（`getVideoCapabilities()`）执行 `accurate` 裁剪及 `uniform`/`interval`/`scene-delta` 抽帧。在 Node 或无 WebCodecs 的无头环境中，请使用 `mode: "keyframe"` / `strategy: "keyframes"`、传入 `fallbackToKeyframe: true`，或通过 `registerVideoCodecAdapter()` 接入自定义解码器。

---

## Install

```bash
npm install @zealakit/media-video
```

---

## Quick Start

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  assignAudioToVideo,
  buildVideoContactSheet,
  extractVideoFrames,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  spliceVideo,
  trimVideo,
  validateSubtitles,
} from "@zealakit/media-video";

const mp4 = new Uint8Array(await readFile("demo.mp4"));

// 1. Probe container, tracks, effective FPS, HDR metadata, and keyframe positions
const info = await probeVideo(mp4);
console.log(info.container, `${info.width}x${info.height}`, info.durationMs, info.chapters);

// 2. Fast zero-reencode keyframe trim (5s -> 15s)
const trimmed = await trimVideo(mp4, {
  startMs: 5_000,
  endMs: 15_000,
  mode: "keyframe",
});
await writeFile("trimmed.mp4", trimmed.data);

// 3. Remove a middle section or keep multiple highlight clips
const spliced = await spliceVideo(mp4, {
  keepSegments: [
    { startMs: 0, endMs: 4_000 },
    { startMs: 10_000, endMs: 18_000 },
  ],
});

// 4. Parse, validate overlaps, remap to kept segments, and export VTT
const rawSrt = "1\n00:00:01,000 --> 00:00:03,500\nIntro scene\n";
const cues = parseSubtitles(rawSrt);
const checked = validateSubtitles(cues, { durationMs: info.durationMs, autoResolveOverlaps: true });
const shifted = remapSubtitles(checked.normalizedCues, [{ startMs: 10_000, endMs: 18_000 }]);
const vtt = formatSubtitles(shifted, "vtt");

// 5. Extract representative keyframes (or uniform/scene-delta frames via WebCodecs or adapter)
const frames = await extractVideoFrames(mp4, {
  strategy: "keyframes",
  count: 4,
  format: "webp",
  maxDimension: 640,
});

// 6. Generate a single timestamped Vision-AI contact sheet WebP
const sheet = await buildVideoContactSheet(mp4, {
  strategy: "keyframes",
  count: 6,
  columns: 3,
  showTimestamps: true,
});
await writeFile("contact-sheet.webp", sheet.data);
```

---

## API Overview

### Inspection & Frame Extraction

| 函数 | 说明 |
| --- | --- |
| `probeVideo(input, options?)` | 解析 MP4/MOV/WebM/MKV 文件头、音视频轨、HDR 标记、旋转角度、章节与关键帧 |
| `probeVideoStream(stream, options?)` | 从 `ReadableStream<Uint8Array>` 渐进式探测元数据 |
| `extractVideoFrames(input, options)` | 按 `timestamps`、`uniform`、`interval`、`keyframes` 或 `scene-delta` 抽取帧 |
| `evaluateFrameQuality(rgba, width, height, filter?)` | 评估帧亮度与清晰度，过滤黑帧或模糊帧 |
| `buildVideoContactSheet(input, options?)` | 将抽取的帧平铺为单张带可选时间戳的 WebP 联系表网格 |
| `getVideoCapabilities()` | 检查 WebCodecs 及已注册编解码适配器的可用性 |

### Editing, Audio Muxing & Export

| 函数 | 说明 |
| --- | --- |
| `trimVideo(input, options)` | 在 `startMs` 与 `endMs` 之间裁剪（`mode: "keyframe"` 无损或 `"accurate"` 重编码） |
| `spliceVideo(input, options)` | 通过 `keepSegments` 或 `removeSegments` 进行多段剪辑拼接 |
| `demuxAudioTrack(input, options?)` | 从容器中提取内嵌音轨为独立的 AAC/Opus/WAV 字节 |
| `assignAudioToVideo(videoInput, audioInput, options?)` | 使用 `trim-audio`、`loop-audio`、`shortest` 或 `keep-all` 策略替换或添加音轨 |
| `exportVideoAnimation(input, options?)` | 导出动态 `webp` 或 `gif`（体积不超过 `maxBytes` 预算） |

### Subtitles, Pipelines, Batch & Runtime

| 函数 | 说明 |
| --- | --- |
| `parseSubtitles(text)` | 自动识别并解析 `.srt` 或 `.vtt` 字幕为类型化提示条 |
| `validateSubtitles(cues, options?)` | 检测重叠、时间倒序与越界字幕（支持自动修复） |
| `remapSubtitles(cues, keptSegments)` | 在裁剪或拼接视频片段后重新计算字幕时间轴 |
| `formatSubtitles(cues, format)` | 将字幕提示条序列化回 `"srt"` 或 `"vtt"` 文本 |
| `burnSubtitlesOnFrame(rgba, width, height, cues, timestampMs, options?)` | 将当前有效字幕文本渲染到原始 RGBA 帧缓冲区 |
| `runVideoPipeline(input, steps, options?)` | 串联 `trim`、`splice`、`assignAudio` 与 `muxSubtitles` 步骤并支持进度与 `AbortSignal` |
| `runVideoBatch(inputs, fn, options?)` | 带背压与故障隔离的并发批处理 |
| `initVideoWasm(source?)` / `configureVideoRuntime(config)` / `disposeVideoWorkers()` | 自定义 Wasm 初始化与 Worker 池控制 |
| `registerVideoCodecAdapter(adapter)` | 注册自定义软/硬件帧编解码器 |

---

## AI Agent Tools (`@zealakit/media-video/tools`)

提供 **9 个 JSON-schema 工具** 以及 `toGeminiTools`、`toOpenAiTools`、`toAnthropicTools` 和 `toMcpTools`：

- `media_video_inspect`
- `media_video_trim`
- `media_video_extract_frames`
- `media_video_demux_audio`
- `media_video_splice`
- `media_video_export_animation`
- `media_video_assign_audio`
- `media_video_subtitles`
- `media_video_contact_sheet`

```ts
import {
  VIDEO_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toGeminiTools,
} from "@zealakit/media-video/tools";

const execute = createMediaToolExecutor({
  getBytes: async (ref) => loadFromStorage(ref),
  putBytes: async (bytes, mimeType) => saveToStorage(bytes, mimeType),
});

const geminiTools = toGeminiTools(VIDEO_TOOL_DEFINITIONS);
const result = await execute("media_video_inspect", { fileRef: "clip_1" });
```

---

## Common Error Codes (`MediaError`)

| 错误码 | 含义 |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | 输入载荷为空或超出 `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | 操作被取消或超时 |
| `MD3001_INVALID_CONTAINER` | MP4/MOV/WebM 容器损坏或不受支持 |
| `MD3002_ENCRYPTED_MEDIA` | 检测到加密/DRM 视频流（不支持） |
| `MD3003_CODEC_UNSUPPORTED` | 缺少适配器时容器内的音/视频编码不受支持 |
| `MD3004_WEBCODECS_UNAVAILABLE` | 需要像素解码，但 WebCodecs 与自定义编解码适配器均不可用 |
| `MD3005_INVALID_TRIM_RANGE` | `startMs >= endMs` 或区间为负/越界 |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | SRT/VTT 语法无效或字幕时间轴非法 |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | 动态 GIF/WebP 无法压缩到 `maxBytes` 以内 |
| `MD3009_AUDIO_ASSIGN_INVALID` | 音轨不匹配或音轨合成选项无效 |

# @zealakit/media

[English](https://github.com/zealakit/media/blob/main/docs/overview/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/overview/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/overview/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/overview/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/overview/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/overview/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/overview/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/overview/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/overview/overview.de-DE.md)

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

快速、零外部依赖的 **Rust + WebAssembly** 多媒体套件，支持直接在浏览器、Node.js、Edge/Workers、AI Agent 工具链及原生 Rust 中处理**图像、视频与音频**。

状态：**`1.0.0-beta.4` — beta 预发布版本；在 `1.0.0` 之前 API 可能调整。** 运行环境：Node `>=20`、现代浏览器、Web Workers、原生 Rust。协议：MIT (`nqhed - Huy Ed. Nguyen`)。

> **Note**
> 无需安装 `ffmpeg` 命令行工具，无需本地 C++ 编译（`node-gyp`），无需上传文件到后端，同一套确定性的 Rust 内核跨端通用。

---

## 1. Which Package Should I Install?

按需选择对应领域的包即可。每个核心包均为零运行时依赖（`"dependencies": {}`）。

| 使用场景 | 安装命令 | 核心能力 | 文档 |
| --- | --- | --- | --- |
| 图像处理（缩放、裁剪、AI 压缩、PII 脱敏、配色/哈希、SVG） | `npm install @zealakit/media-image` | JPEG/PNG/WebP/AVIF、SVG sidecar、`runImagePipeline`、`/tools` | [Image 文档](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) |
| 视频处理（探测、无重编码剪辑、拼接、抽帧、缩略图网格、字幕、GIF/WebP） | `npm install @zealakit/media-video` | MP4/MOV/WebM 解析、关键帧裁剪、SRT/VTT 校验与重映射、`/tools` | [Video 文档](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md) |
| 音频处理与 STT/Whisper 语音预处理 | `npm install @zealakit/media-audio` | WAV/MP3/OGG/FLAC/M4A、EBU R128 响度、人声增强、静音切片、`/tools` | [Audio 文档](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) |
| 原生 Rust 应用 / CLI | `cargo add zealakit-media` | 统一 Rust 门面 crate（`image`, `video`, `audio`, `avif`, `svg`） | [Rust Crate 文档](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) |

---

## 2. 5-Minute Quick Starts

所有处理函数均直接接收 `Uint8Array`、`ArrayBuffer`、`Blob` 或浏览器 `File`。

### 2A. Image Processing (`@zealakit/media-image`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeImage,
  optimizeImageForAi,
  rasterizeVector,
  runImagePipeline,
} from "@zealakit/media-image";

const input = new Uint8Array(await readFile("photo.jpg"));

// 1. Multi-step pipeline: fix EXIF orientation, resize, keep copyright, strip GPS, save as WebP
const clean = await runImagePipeline(input, {
  steps: [
    { op: "orient" },
    { op: "resize", options: { width: 1200, fit: "inside" } },
    {
      op: "metadata",
      policy: { stripSensitive: true, retainFields: ["copyright", "orientation"] },
    },
    { op: "encode", format: "webp", quality: 82 },
  ],
});
await writeFile("photo.webp", clean.data);
console.log("GPS stripped:", clean.metadataReport?.gpsStripped);

// 2. Shrink & clean an image under a strict Vision-AI token/byte budget
const aiReady = await optimizeImageForAi(input, { preset: "vision-high" });

// 3. Extract dominant colors, ThumbHash blur placeholder, and duplicate-detection hashes
const analysis = await analyzeImage(input, {
  paletteMaxColors: 5,
  placeholderKind: "thumbhash",
  fingerprints: true,
});

// 4. Safely convert a static SVG into PNG/WebP (loaded lazily in a sidecar Wasm module)
const svgBytes = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="64" cy="64" r="48" fill="#2563eb"/></svg>',
);
const png = await rasterizeVector(svgBytes, { format: "png", width: 512 });
```

### 2B. Video Processing (`@zealakit/media-video`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  extractVideoFrames,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  trimVideo,
} from "@zealakit/media-video";

const mp4 = new Uint8Array(await readFile("clip.mp4"));

// 1. Inspect container, tracks, FPS, HDR/color metadata, and keyframes without full decode
const info = await probeVideo(mp4);
console.log(`${info.width}x${info.height} @ ${info.fps}fps (${info.durationMs}ms)`);

// 2. Zero-reencode keyframe trim (5s to 15s)
const trimmed = await trimVideo(mp4, {
  startMs: 5_000,
  endMs: 15_000,
  mode: "keyframe",
});
await writeFile("clip-trimmed.mp4", trimmed.data);

// 3. Remap subtitles to match kept segments
const cues = parseSubtitles("1\n00:00:06,000 --> 00:00:08,500\nHello world!\n");
const shifted = remapSubtitles(cues, [{ startMs: 5_000, endMs: 15_000 }]);
const vttText = formatSubtitles(shifted, "vtt");

// 4. Grab 4 uniform WebP frames (in Node without WebCodecs, use strategy: "keyframes" or a codec adapter)
const frames = await extractVideoFrames(mp4, {
  strategy: "keyframes",
  count: 4,
  format: "webp",
  maxDimension: 640,
});
```

### 2C. Audio & Speech Preparation (`@zealakit/media-audio`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeAudioSegments,
  enhanceSpeech,
  probeAudio,
  splitAudioForStt,
} from "@zealakit/media-audio";

const wav = new Uint8Array(await readFile("podcast.wav"));

// 1. Inspect codec, sample rate, channels, duration
const info = await probeAudio(wav);
console.log(`${info.codec} ${info.sampleRate}Hz ${info.channels}ch ${info.durationMs}ms`);

// 2. Clean up voice recordings: balance segment loudness (-16 LUFS), reduce background floor, cap peaks
const enhanced = await enhanceSpeech(wav, { targetLufs: -16, format: "wav" });

// 3. Split long audio at natural silence valleys into Whisper/STT-safe 30s chunks
const stt = await splitAudioForStt(enhanced.data, {
  format: "wav",
  sampleRate: 16_000,
  channels: 1,
  maxChunkDurationMs: 30_000,
});
for (const chunk of stt.chunks) {
  await writeFile(`chunk-${chunk.index}.wav`, chunk.data);
}

// 4. Inspect speech vs silence segments + speaker-turn hints
const analysis = await analyzeAudioSegments(wav);
```

### 2D. AI Agent `/tools` (Gemini, OpenAI, Anthropic, MCP)

各核心包均导出沙箱化的 `/tools` 子路径（`@zealakit/media-image/tools`、`@zealakit/media-video/tools`、`@zealakit/media-audio/tools`），提供 JSON Schema 与主流模型适配器。媒体二进制始终留在你的宿主存储中，模型仅传递安全的 `fileRef`。

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toOpenAiTools,
} from "@zealakit/media-image/tools";

const store = new Map<string, Uint8Array>();

const executor = createMediaToolExecutor({
  getBytes: async (ref) => {
    const bytes = store.get(ref);
    if (!bytes) throw new Error(`Unknown fileRef: ${ref}`);
    return bytes;
  },
  putBytes: async (bytes) => {
    const ref = `mem_${store.size + 1}`;
    store.set(ref, bytes);
    return ref;
  },
});

// 1. Register tool schemas with OpenAI (or toGeminiTools / toAnthropicTools / toMcpTools)
const openAiTools = toOpenAiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);

// 2. When the model returns a tool call:
const result = await executor.execute("media_image_optimize_for_ai", {
  fileRef: "mem_1",
  preset: "vision-high",
});
console.log(result);
```

全套共内置 **24 个 AI 工具**：**7 个图像工具** + **9 个视频工具** + **8 个音频工具**。完整列表请参阅各包概览文档。

### 2E. Native Rust (`zealakit-media`)

```toml
[dependencies]
zealakit-media = "1.0.0-beta.4"
```

```rust
use zealakit_media::image::{probe_image, transform_image, LimitsOpts, ResizeOpts, TransformOpts};

let meta = probe_image(&bytes, &LimitsOpts::default())?;
let out = transform_image(
    &bytes,
    None,
    &TransformOpts {
        resize: Some(ResizeOpts { width: Some(512), height: None, ..Default::default() }),
        ..Default::default()
    },
)?;
```

需要更快的编译速度？可按需单独安装（`zealakit-media-image`、`zealakit-media-video`、`zealakit-media-audio`、`zealakit-media-image-avif`、`zealakit-media-image-svg` 或 `zealakit-media-common`）。各 crate 的协作方式请参阅 [crates/zealakit-media/README.md](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md)。

---

## 3. Common Beginner Gotchas & Tips

- **传入 `.svg` 到 `probeImage` / `transformImage` 报错 `MD2002_VECTOR_SVG_NOT_ALLOWED`？** 为防止不可信 XML 进入光栅管道，`probeImage` 和 `transformImage` 默认拒绝原始 SVG。请先调用 `rasterizeVector(svgBytes, { format: "png" })` 进行安全校验与静态 SVG 1.1 栅格化。
- **Node 脚本无法退出或打包器中 Worker 报错？** 浏览器默认通过 `worker: "auto"` 启用 Web Worker 池。在 Node CLI 工具或不支持模块 Worker 的打包环境下，请按次传入 `{ worker: false }` 或全局配置：

  ```ts
  import { configureImageRuntime, disposeImageWorkers } from "@zealakit/media-image";
  configureImageRuntime({ worker: false });
  // Or if using workers, call disposeImageWorkers() before exiting
  ```

- **需要进度条、取消任务或内存上限？** 所有核心异步方法均支持 `{ signal, timeoutMs, onProgress, limits }`：

  ```ts
  const ac = new AbortController();
  const res = await transformImage(bytes, {
    resize: { width: 800 },
    signal: ac.signal,
    timeoutMs: 10_000,
    onProgress: (ev) => console.log(`${ev.stage}: ${Math.round(ev.progress * 100)}%`),
  });
  ```

- **自定义 `.wasm` CDN 或严格 CSP 环境？** 在启动时调用一次 `initImageWasm(coreSource, avifSource?)` / `initImageSvgWasm(svgSource)` / `initVideoWasm(urlOrModule)` / `initAudioWasm(urlOrModule)`。图像 Worker 池会自动将配置的 `WasmSource` 转发给派生 Worker，且提供 `avifSource` 时 `initImageWasm` 会立即校验。
- **精确视频裁剪或非关键帧抽帧？** `trimVideo({ mode: "accurate" })` 与 `extractVideoFrames({ strategy: "uniform" | "interval" | "scene-delta" })` 需要注册 `VideoCodecAdapter`（`registerVideoCodecAdapter`）以解复用并解码压缩视频帧（或在 `trimVideo` 中传入 `fallbackToKeyframe: true` 回退到 GOP 关键帧裁剪）。
- **可预测的错误处理：** 检查 `err instanceof MediaError`，并根据 `err.code`（`MD1001`..`MD4005`）和 `err.recoverable` 分支处理。

---

## 4. Runnable Examples

可运行示例项目位于 [`examples/`](https://github.com/zealakit/media/blob/main/examples)：

- [`examples/nextjs`](https://github.com/zealakit/media/blob/main/examples/nextjs) — Next.js App Router SSR + CSR 测试示例（`pnpm dev:nextjs`）
- [`examples/node-ai`](https://github.com/zealakit/media/blob/main/examples/node-ai) — Node.js AI 流水线与 `/tools` 示例

---

## 5. Contributing & Monorepo Commands

```bash
pnpm install                  # Install JS workspace dependencies
pnpm build                    # Build all TypeScript packages (and bundle Wasm assets)
pnpm test                     # Run node:test suite across all packages
pnpm typecheck                # TypeScript verification
cargo test --workspace        # Run native Rust unit & integration tests
pnpm format:check && pnpm lint
```

未发布变更记录见 [`CHANGELOG.md`](https://github.com/zealakit/media/blob/main/CHANGELOG.md)。

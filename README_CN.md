# @zealakit/media

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

快速、零外部依赖的 **Rust + WebAssembly** 多媒体套件，支持直接在浏览器、Node.js、Edge/Workers、AI Agent 工具链及原生 Rust 中处理**图像、视频与音频**。

> **为什么选择 `@zealakit/media`？** 无需安装 `ffmpeg` 命令行工具，无需本地 C++ 编译（`node-gyp`），无需上传文件到后端，同一套确定性的 Rust 内核跨端通用。

- **版本：** `1.0.0-beta.1`
- **运行环境：** Node `>=20`、现代浏览器、Web Workers、原生 Rust
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 1. 我应该安装哪个包？

按需选择对应领域的包即可。每个核心包均为零运行时依赖（`"dependencies": {}`）。

| 使用场景 | 安装命令 | 核心能力 | 文档 |
| --- | --- | --- | --- |
| 图像处理（缩放、裁剪、AI 压缩、PII 脱敏、配色/哈希、SVG） | `npm install @zealakit/media-image` | JPEG/PNG/WebP/AVIF、SVG sidecar、`runImagePipeline`、`/tools` | [Image 文档](./packages/image/README_CN.md) |
| 视频处理（探测、无重编码剪辑、拼接、抽帧、缩略图网格、字幕、GIF/WebP） | `npm install @zealakit/media-video` | MP4/MOV/WebM 解析、关键帧裁剪、SRT/VTT 校验与重映射、`/tools` | [Video 文档](./packages/video/README_CN.md) |
| 音频处理与 STT/Whisper 语音预处理 | `npm install @zealakit/media-audio` | WAV/MP3/OGG/FLAC/M4A、EBU R128 响度、人声增强、静音切片、`/tools` | [Audio 文档](./packages/audio/README_CN.md) |
| 无样式图像裁剪 / 对比 / 遮罩 UI | `@zealakit/media-image-{react,vue,svelte,vanilla}` | 基于 `data-slot` 与 `asChild` 的无障碍组件原语 | [React](./packages/image-react/README_CN.md) · [Vue](./packages/image-vue/README_CN.md) · [Svelte](./packages/image-svelte/README_CN.md) · [Vanilla](./packages/image-vanilla/README_CN.md) |
| 无样式视频时间轴 / 裁剪 UI | `@zealakit/media-video-{react,vue,svelte,vanilla}` | 进度条拖动、章节标记、片段轨道、起止裁剪手柄 | [React](./packages/video-react/README_CN.md) · [Vue](./packages/video-vue/README_CN.md) · [Svelte](./packages/video-svelte/README_CN.md) · [Vanilla](./packages/video-vanilla/README_CN.md) |
| 无样式音频波形 / 裁剪 UI | `@zealakit/media-audio-{react,vue,svelte,vanilla}` | Canvas 波形、时间标尺、播放头、说话人片段导航 | [React](./packages/audio-react/README_CN.md) · [Vue](./packages/audio-vue/README_CN.md) · [Svelte](./packages/audio-svelte/README_CN.md) · [Vanilla](./packages/audio-vanilla/README_CN.md) |
| 原生 Rust 应用 / CLI | `cargo add zealakit-media` | 统一 Rust 门面 crate（`image`, `video`, `audio`, `avif`, `svg`） | [Rust Crate 文档](./crates/zealakit-media/README.md) |

---

## 2. 五分钟快速上手

所有处理函数均直接接收 `Uint8Array`、`ArrayBuffer`、`Blob` 或浏览器 `File`。

### 2A. 图像处理（`@zealakit/media-image`）

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeImage,
  optimizeImageForAi,
  rasterizeVector,
  runImagePipeline,
} from "@zealakit/media-image";

const input = new Uint8Array(await readFile("photo.jpg"));

// 1. 多步骤流水线：自动纠正 EXIF 方向、缩放、保留版权并剔除 GPS，输出 WebP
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

// 2. 按 Vision-AI 像素与体积预算一键压缩
const aiReady = await optimizeImageForAi(input, { preset: "vision-high" });

// 3. 提取主色调、ThumbHash 模糊占位符和感知去重指纹
const analysis = await analyzeImage(input, {
  paletteMaxColors: 5,
  placeholderKind: "thumbhash",
  fingerprints: true,
});

// 4. 安全栅格化静态 SVG（按需加载独立 SVG Wasm sidecar）
const svgBytes = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="64" cy="64" r="48" fill="#2563eb"/></svg>',
);
const png = await rasterizeVector(svgBytes, { format: "png", width: 512 });
```

### 2B. 视频处理（`@zealakit/media-video`）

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

// 1. 快速读取容器结构、分辨率、帧率、HDR 与关键帧信息
const info = await probeVideo(mp4);
console.log(`${info.width}x${info.height} @ ${info.fps}fps (${info.durationMs}ms)`);

// 2. 无重编码关键帧裁剪（5s 至 15s）
const trimmed = await trimVideo(mp4, {
  startMs: 5_000,
  endMs: 15_000,
  mode: "keyframe",
});
await writeFile("clip-trimmed.mp4", trimmed.data);

// 3. 根据保留片段重算 SRT/VTT 字幕时间戳
const cues = parseSubtitles("1\n00:00:06,000 --> 00:00:08,500\nHello world!\n");
const shifted = remapSubtitles(cues, [{ startMs: 5_000, endMs: 15_000 }]);
const vttText = formatSubtitles(shifted, "vtt");

// 4. 提取 4 张 WebP 关键帧截图
const frames = await extractVideoFrames(mp4, {
  strategy: "keyframes",
  count: 4,
  format: "webp",
  maxDimension: 640,
});
```

### 2C. 音频与 STT 语音预处理（`@zealakit/media-audio`）

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeAudioSegments,
  enhanceSpeech,
  probeAudio,
  splitAudioForStt,
} from "@zealakit/media-audio";

const wav = new Uint8Array(await readFile("podcast.wav"));

// 1. 探测音频编码、采样率、声道与时长
const info = await probeAudio(wav);

// 2. 人声分段响度均衡（-16 LUFS）、降噪门限与峰值限制
const enhanced = await enhanceSpeech(wav, { targetLufs: -16, format: "wav" });

// 3. 在自然静音谷处切分为适合 Whisper/STT 的 30 秒片段
const stt = await splitAudioForStt(enhanced.data, {
  format: "wav",
  sampleRate: 16_000,
  channels: 1,
  maxChunkDurationMs: 30_000,
});
for (const chunk of stt.chunks) {
  await writeFile(`chunk-${chunk.index}.wav`, chunk.data);
}

// 4. 获取语音/静音分段与说话人切换提示
const analysis = await analyzeAudioSegments(wav);
```

### 2D. 无样式 UI 原语（React 示例）

UI 适配器包负责指针拖拽、键盘操作、ARIA 无障碍与 `data-slot` / CSS 变量输出，视觉样式完全由你决定。

```bash
npm install @zealakit/media-image @zealakit/media-image-react @zealakit/ui-engine
```

```tsx
import {
  ImageCropBox,
  ImageCropHandle,
  ImageRoot,
} from "@zealakit/media-image-react";

export function AvatarCropper({ src }: { src: string }) {
  return (
    <ImageRoot aspectRatio={1} className="relative overflow-hidden select-none">
      <img src={src} alt="预览" className="block w-full" />
      <ImageCropBox className="absolute border-2 border-white">
        <ImageCropHandle handle="nw" />
        <ImageCropHandle handle="ne" />
        <ImageCropHandle handle="sw" />
        <ImageCropHandle handle="se" />
      </ImageCropBox>
    </ImageRoot>
  );
}
```

其他框架请查看 [Vue 3](./packages/image-vue/README_CN.md)、[Svelte 5](./packages/image-svelte/README_CN.md) 与 [Vanilla JS](./packages/image-vanilla/README_CN.md)。

### 2E. AI Agent `/tools`（Gemini、OpenAI、Anthropic、MCP）

各核心包均导出 `/tools` 子路径，提供 JSON Schema 与主流模型适配器。媒体二进制始终留在你的宿主存储中，模型仅传递安全的 `fileRef`。

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toOpenAiTools,
} from "@zealakit/media-image/tools";

const store = new Map<string, Uint8Array>();

const executeTool = createMediaToolExecutor({
  getBytes: async (ref) => {
    const bytes = store.get(ref);
    if (!bytes) throw new Error(`未知 fileRef: ${ref}`);
    return bytes;
  },
  putBytes: async (bytes) => {
    const ref = `mem_${store.size + 1}`;
    store.set(ref, bytes);
    return ref;
  },
});

const openAiTools = toOpenAiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
const result = await executeTool("media_image_optimize_for_ai", {
  fileRef: "mem_1",
  preset: "vision-high",
});
```

全套共包含 **24 个 AI 工具**：**7 个图像工具** + **9 个视频工具** + **8 个音频工具**。

### 2F. 原生 Rust（`zealakit-media`）

```toml
[dependencies]
zealakit-media = "1.0.0-beta.1"
```

查看各独立 crate 与 feature 开关说明：[crates/zealakit-media/README.md](./crates/zealakit-media/README.md)。

---

## 3. 新手常见疑问与运行时提示

- **传入 `.svg` 到 `probeImage`/`transformImage` 报错 `MD2002_VECTOR_SVG_NOT_ALLOWED`？**
  为防止不可信 XML 进入光栅管道，主图像管线默认拒绝 SVG。请先调用 `rasterizeVector(svgBytes, { format: "png" })` 进行安全校验与栅格化。
- **Node 脚本无法退出或打包器中 Worker 报错？**
  浏览器默认通过 `worker: "auto"` 启用 Web Worker。在 Node 脚本或部分不支持模块 Worker 的打包环境下，请传入 `{ worker: false }` 或调用 `configureImageRuntime({ worker: false })`；如使用了 Worker 池，退出前调用 `dispose*Workers()`。
- **进度回调、取消任务与内存限流：**
  所有异步方法均支持 `{ signal, timeoutMs, onProgress, limits }`。
- **自定义 `.wasm` 加载地址：**
  在严格 CSP 环境下，可在启动时调用一次 `initImageWasm(url)` / `initVideoWasm(url)` / `initAudioWasm(url)`（使用 `rasterizeVector` 时另加 `initImageSvgWasm(url)`）。
- **结构化错误处理：**
  捕获 `err instanceof MediaError`，依据 `err.code`（`MD1001`..`MD5002`）和 `err.recoverable` 进行处理。

---

## 4. 可运行示例（`examples/`）

- [`examples/vanilla`](./examples/vanilla) — 原生 HTML/TypeScript 示例
- [`examples/react`](./examples/react) — Vite + React 19 示例
- [`examples/vue`](./examples/vue) — Vite + Vue 3 示例
- [`examples/svelte`](./examples/svelte) — Vite + Svelte 5 示例
- [`examples/nextjs`](./examples/nextjs) — Next.js App Router 示例
- [`examples/node-ai`](./examples/node-ai) — Node.js AI 流水线与 `/tools` 示例

---

## 5. Monorepo 开发与测试

```bash
pnpm install
pnpm build
pnpm test
pnpm typecheck
pnpm cargo:test
pnpm format:check && pnpm lint
```

变更记录见 [`CHANGELOG.md`](./CHANGELOG.md)。

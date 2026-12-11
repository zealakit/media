# @zealakit/media

[English](https://github.com/zealakit/media/blob/main/docs/overview/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/overview/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/overview/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/overview/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/overview/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/overview/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/overview/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/overview/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/overview/overview.de-DE.md)

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

ブラウザ、Node.js、Edge/Workers、AIエージェントツールチェーン、ネイティブRust上で**画像・動画・音声**を直接処理するための高速・ゼロ依存な **Rust + WebAssembly** ツールキットです。

ステータス: **`1.0.0-beta.3` — ベータプレリリース版；`1.0.0` までAPIが変更される可能性があります。** ランタイム: Node `>=20`、モダンブラウザ、Web Workers、ネイティブRust。ライセンス: MIT (`nqhed - Huy Ed. Nguyen`)。

> **Note**
> `ffmpeg` バイナリのインストールやネイティブ C++ コンパイル (`node-gyp`)、ネットワークアップロードは不要で、同じ決定論的な Rust コアがブラウザ、サーバー、ネイティブバイナリで動作します。

---

## 1. Which Package Should I Install?

必要なドメイン**のみ**を選択してください。各コアパッケージはスタンドアロンで、ランタイムの npm 依存関係はありません（`"dependencies": {}`）。

| やりたいこと | インストール | 主な機能 | ドキュメント |
| --- | --- | --- | --- |
| 画像処理（リサイズ、クロップ、AI最適化、PIIマスキング、カラーパレット、SVG） | `npm install @zealakit/media-image` | JPEG, PNG, WebP, AVIF, SVG sidecar, `runImagePipeline`, `/tools` | [Image Docs](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) |
| 動画の編集・解析（トリム、スプライス、フレーム抽出、コンタクトシート、字幕、GIF/WebP） | `npm install @zealakit/media-video` | MP4/MOV/WebM 解析、無再エンコードカット、フレーム抽出、SRT/VTT, `/tools` | [Video Docs](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md) |
| 音声処理・STT/Whisper向け音声前処理（正規化、音声強調、チャンク分割） | `npm install @zealakit/media-audio` | WAV/MP3/OGG/FLAC/M4A、EBU R128 ラウドネス、音声強調、STT分割、`/tools` | [Audio Docs](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) |
| ネイティブ Rust CLI / バックエンド | `cargo add zealakit-media` | 単一 Rust ファサードクレート（`image`, `video`, `audio`, `avif`, `svg`） | [Rust Crate Docs](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) |

---

## 2. 5-Minute Quick Starts

すべての処理関数は入力として `Uint8Array`、`ArrayBuffer`、`Blob`、またはブラウザの `File` を受け取ります。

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

各コアパッケージは主要な LLM SDK 向けのスキーマ定義とアダプターを備えたサンドボックス化 `/tools` サブパス（`@zealakit/media-image/tools`、`@zealakit/media-video/tools`、`@zealakit/media-audio/tools`）をエクスポートします。ファイルは `fileRef` 経由でストレージホスト上に留まり、モデルが生のバイナリバッファを直接扱うことはありません。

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

スイート全体で **24個の組み込み AI ツール**（**Image 7個** + **Video 9個** + **Audio 8個**）があります。全一覧は各パッケージの概要をご覧ください。

### 2E. Native Rust (`zealakit-media`)

```toml
[dependencies]
zealakit-media = "1.0.0-beta.3"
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

コンパイル時間を短縮したい場合は必要なものだけをインストールしてください（`zealakit-media-image`、`zealakit-media-video`、`zealakit-media-audio`、`zealakit-media-image-avif`、`zealakit-media-image-svg`、または `zealakit-media-common`）。各クレートの連携方法は [crates/zealakit-media/README.md](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) を参照してください。

---

## 3. Common Beginner Gotchas & Tips

- **`.svg` ファイルで `MD2002_VECTOR_SVG_NOT_ALLOWED` が発生する場合:** `probeImage` と `transformImage` は信頼できない XML がラスターパイプラインに混入しないよう生の SVG を意図的に拒否します。先に `rasterizeVector(svgBytes, { format: "png" })` を呼び出して静的 SVG 1.1 を安全に検証・ラスタライズしてください。
- **Node やテストでプロセスが終了しない、またはワーカーエラーが出る場合:** ブラウザでは `worker: "auto"` が自動的に Web Worker プールにジョブをオフロードします。Node CLI ツールやモジュールワーカー非対応のバンドラーでは、呼び出しごとに `{ worker: false }` を渡すかグローバル設定してください:

  ```ts
  import { configureImageRuntime, disposeImageWorkers } from "@zealakit/media-image";
  configureImageRuntime({ worker: false });
  // Or if using workers, call disposeImageWorkers() before exiting
  ```

- **進捗バー、キャンセル、メモリ上限が必要な場合:** すべてのコア非同期呼び出しは `{ signal, timeoutMs, onProgress, limits }` を受け付けます:

  ```ts
  const ac = new AbortController();
  const res = await transformImage(bytes, {
    resize: { width: 800 },
    signal: ac.signal,
    timeoutMs: 10_000,
    onProgress: (ev) => console.log(`${ev.stage}: ${Math.round(ev.progress * 100)}%`),
  });
  ```

- **`.wasm` ファイル用のカスタム CDN や厳格な CSP 環境:** 起動時に一度 `initImageWasm(coreSource, avifSource?)` / `initImageSvgWasm(svgSource)` / `initVideoWasm(urlOrModule)` / `initAudioWasm(urlOrModule)` を呼び出してください。画像ワーカープールは設定された `WasmSource` を生成したワーカーへ自動転送し、`initImageWasm` は `avifSource` 指定時に即座に検証します。
- **正確な動画トリムまたは非キーフレーム抽出:** `trimVideo({ mode: "accurate" })` と `extractVideoFrames({ strategy: "uniform" | "interval" | "scene-delta" })` には圧縮動画フレームのデマックスとデコードを行う登録済み `VideoCodecAdapter` (`registerVideoCodecAdapter`) が必要です（または `trimVideo` で `fallbackToKeyframe: true` を指定して GOP キーフレームトリムにフォールバックします）。
- **予測可能なエラー処理:** `err instanceof MediaError` を確認し、`err.code`（`MD1001`..`MD4005`）と `err.recoverable` で分岐してください。

---

## 4. Runnable Examples

すぐ実行できるプロジェクトは [`examples/`](https://github.com/zealakit/media/blob/main/examples) にあります:

- [`examples/nextjs`](https://github.com/zealakit/media/blob/main/examples/nextjs) — Next.js App Router SSR + CSR テスター（`pnpm dev:nextjs`）
- [`examples/node-ai`](https://github.com/zealakit/media/blob/main/examples/node-ai) — Node.js AI パイプラインと `/tools` デモ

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

未リリースの変更は [`CHANGELOG.md`](https://github.com/zealakit/media/blob/main/CHANGELOG.md) をご覧ください。

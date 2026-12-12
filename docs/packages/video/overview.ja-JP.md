# @zealakit/media-video

[English](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md)

ゼロ依存の Rust + WebAssembly による動画解析、キーフレーム/フレーム単位のトリミング、複数セグメント結合、フレーム抽出、コンタクトシート、字幕処理、GIF/アニメーション WebP エクスポートパッケージです。

ステータス: **`1.0.0-beta.4` — ベータプレリリース版；`1.0.0` までAPIが変更される可能性があります。** コンテナ: MP4、MOV、WebM、MKV（解析）；MP4/MOV ロスレスコンテナ編集；GIF89a およびアニメーション WebP エクスポート。Node ランタイム: `>=20`（`"dependencies": {}`）。ライセンス: MIT (`nqhed - Huy Ed. Nguyen`)。

> **Note**
> ブラウザでは、利用可能な場合 `@zealakit/media-video` が自動的に WebCodecs（`getVideoCapabilities()`）を使用して `accurate` トリムや `uniform`/`interval`/`scene-delta` フレーム抽出を行います。WebCodecs のない Node やヘッドレス環境では、`mode: "keyframe"` / `strategy: "keyframes"` を使用するか、`fallbackToKeyframe: true` を渡すか、`registerVideoCodecAdapter()` でカスタムデコーダーを登録してください。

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

| 関数 | 説明 |
| --- | --- |
| `probeVideo(input, options?)` | MP4/MOV/WebM/MKV ヘッダー、トラック、HDR フラグ、回転、チャプター、キーフレームを解析します |
| `probeVideoStream(stream, options?)` | `ReadableStream<Uint8Array>` からメタデータを段階的に解析します |
| `extractVideoFrames(input, options)` | `timestamps`、`uniform`、`interval`、`keyframes`、または `scene-delta` でフレームを抽出します |
| `evaluateFrameQuality(rgba, width, height, filter?)` | フレームの輝度と鮮明度を評価し、黒画面やブレたフレームを除外します |
| `buildVideoContactSheet(input, options?)` | 抽出したフレームを任意のタイムスタンプ付き単一 WebP コンタクトシートにタイル配置します |
| `getVideoCapabilities()` | WebCodecs と登録済みコーデックアダプターの可用性を確認します |

### Editing, Audio Muxing & Export

| 関数 | 説明 |
| --- | --- |
| `trimVideo(input, options)` | `startMs` と `endMs` の間をトリムします（ロスレスの `mode: "keyframe"` または再エンコードの `"accurate"`） |
| `spliceVideo(input, options)` | `keepSegments` または `removeSegments` による複数セグメントのカット/結合 |
| `demuxAudioTrack(input, options?)` | 埋め込み音声トラックを独立した AAC/Opus/WAV バイト列として抽出します |
| `assignAudioToVideo(videoInput, audioInput, options?)` | `trim-audio`、`loop-audio`、`shortest`、または `keep-all` フィットで音声トラックを置換または追加します |
| `exportVideoAnimation(input, options?)` | アニメーション `webp` または `gif` を `maxBytes` 予算内でエクスポートします |

### Subtitles, Pipelines, Batch & Runtime

| 関数 | 説明 |
| --- | --- |
| `parseSubtitles(text)` | `.srt` または `.vtt` 字幕を自動判別し、型付きキュー配列へ解析します |
| `validateSubtitles(cues, options?)` | 重複、逆転タイムスタンプ、範囲外キューを検出します（自動修復オプションあり） |
| `remapSubtitles(cues, keptSegments)` | 動画セグメントのトリムまたはスプライス後に字幕タイムスタンプを再計算します |
| `formatSubtitles(cues, format)` | キューを `"srt"` または `"vtt"` テキストへシリアライズします |
| `burnSubtitlesOnFrame(rgba, width, height, cues, timestampMs, options?)` | アクティブな字幕テキストを生の RGBA フレームバッファに描画します |
| `runVideoPipeline(input, steps, options?)` | `trim`、`splice`、`assignAudio`、`muxSubtitles` ステップを連結し、進捗通知と `AbortSignal` に対応します |
| `runVideoBatch(inputs, fn, options?)` | バックプレッシャーと障害分離を備えた並列バッチ実行 |
| `initVideoWasm(source?)` / `configureVideoRuntime(config)` / `disposeVideoWorkers()` | カスタム Wasm 初期化とワーカープール制御 |
| `registerVideoCodecAdapter(adapter)` | カスタムのソフトウェア/ハードウェアフレームデコーダー/エンコーダーを登録します |

---

## AI Agent Tools (`@zealakit/media-video/tools`)

**9つの JSON-schema ツール**と `toGeminiTools`、`toOpenAiTools`、`toAnthropicTools`、`toMcpTools` を提供します:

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

| コード | 意味 |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | 空のペイロード、または入力が `limits.maxInputBytes` を超過 |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | 操作がキャンセルまたはタイムアウト |
| `MD3001_INVALID_CONTAINER` | 破損または未サポートの MP4/MOV/WebM コンテナ |
| `MD3002_ENCRYPTED_MEDIA` | DRM/暗号化動画ストリームを検出（未サポート） |
| `MD3003_CODEC_UNSUPPORTED` | アダプターなしでコンテナ内の音声/動画コーデックが未サポート |
| `MD3004_WEBCODECS_UNAVAILABLE` | ピクセルデコードが必要ですが、WebCodecs とカスタムコーデックアダプターが利用不可 |
| `MD3005_INVALID_TRIM_RANGE` | `startMs >= endMs` または負/範囲外の指定 |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | 不正な SRT/VTT 構文または無効な字幕キュー |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | アニメーション GIF/WebP が `maxBytes` 以下に収まりませんでした |
| `MD3009_AUDIO_ASSIGN_INVALID` | 音声トラック不一致または無効な音声割り当てオプション |

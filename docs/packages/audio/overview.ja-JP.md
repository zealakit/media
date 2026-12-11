# @zealakit/media-audio

[English](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md)

ゼロ依存の Rust + WebAssembly による音声解析、リサンプリング、EBU R128 ラウドネス正規化、音声強調、無音トリミング、話者交代ヒント、Whisper/STT チャンク分割パッケージです。

ステータス: **`1.0.0-beta.3` — ベータプレリリース版；`1.0.0` までAPIが変更される可能性があります。** フォーマット: WAV、MP3、OGG、FLAC、M4A/MP4、WebM デコード（追加フォーマットは `AudioContext`/アダプターへフォールバック）；WAV & OGG エンコード（`registerAudioEncoderAdapter` による MP3 も対応）。Node ランタイム: `>=20`（`"dependencies": {}`）。ライセンス: MIT (`nqhed - Huy Ed. Nguyen`)。

> **Note**
> `@zealakit/media-audio` は `"dependencies": {}` および `"peerDependencies": {}` で提供されます。組み込みエンコーダーは `wav` と `ogg` をサポートしており、`format: "mp3"` の出力には `registerAudioEncoderAdapter()` で外部エンコーダーを登録する必要があります。

---

## Install

```bash
npm install @zealakit/media-audio
```

---

## Quick Start

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeAudioSegments,
  computeWaveformPeaks,
  enhanceSpeech,
  normalizeAudio,
  probeAudio,
  runAudioPipeline,
  splitAudioForStt,
} from "@zealakit/media-audio";

const audio = new Uint8Array(await readFile("interview.wav"));

// 1. Inspect codec, duration, sample rate, and channels
const info = await probeAudio(audio);
console.log(info.codec, info.sampleRate, info.channels, info.durationMs);

// 2. Clean up voice before transcription: trim silences -> balance speech loudness -> resample to 16 kHz mono WAV
const cleaned = await runAudioPipeline(audio, [
  { op: "trimSilence", options: { mode: "edges" } },
  { op: "enhanceSpeech", options: { targetLufs: -16 } },
  { op: "convert", options: { format: "wav", sampleRate: 16_000, channels: 1 } },
]);

// 3. Split long speech cleanly at silence valleys for Whisper / STT APIs (<= 30s chunks)
const stt = await splitAudioForStt(cleaned.data, {
  format: "wav",
  sampleRate: 16_000,
  channels: 1,
  maxChunkDurationMs: 30_000,
});
for (const chunk of stt.chunks) {
  await writeFile(`stt-${chunk.index}.wav`, chunk.data);
}

// 4. Inspect speech vs silence segments, SNR, loudness, and speaker-turn hints
const segments = await analyzeAudioSegments(audio);

// 5. Generate 200 RMS/peak bars for waveform UI rendering
const peaks = await computeWaveformPeaks(audio, { buckets: 200 });
```

---

## API Overview

### Inspection, Loudness & Analysis

| 関数 | 説明 |
| --- | --- |
| `probeAudio(input, options?)` | フォーマット、コーデック、再生時間、サンプルレート、チャンネル数、ビット深度、ビットレートを読み取ります |
| `probeAudioStream(stream, options?)` | `ReadableStream<Uint8Array>` からメタデータを段階的に解析します |
| `measureLoudness(input, options?)` | 統合 LUFS、瞬間/短期ラウドネス、トゥルーピーク（dBTP）を測定します |
| `detectSilence(input, options?)` | 発話と無音のタイムスタンプ区間および合計を返します |
| `detectSpeakerHints(input, options?)` | 音響ピッチとエネルギー変化から話者交代を推定します |
| `analyzeAudioSegments(input, options?)` | 発話/無音区間、区間ごとのラウドネス、SNR、話者ヒントを統合して返します |
| `computeWaveformPeaks(input, options?)` | `<canvas>` や UI 波形表示向けに PCM を軽量な RMS/ピークバケットへダウンサンプリングします |
| `getAudioCapabilities()` | 組み込みデコーダー/エンコーダー、WebAudio フォールバック、カスタムアダプターを報告します |

### Processing, Enhancement & STT Splitting

| 関数 | 説明 |
| --- | --- |
| `convertAudio(input, options)` | 範囲切り出し（`startMs`..`endMs`）、リサンプリング、チャンネルミックス、`wav` / `ogg`（またはアダプター経由で `mp3`）エンコード |
| `normalizeAudio(input, options?)` | 任意のハイパス、ローパス、ノイズゲートフィルター付き EBU R128 ラウドネス正規化 |
| `enhanceSpeech(input, options?)` | 発話単位の音量均一化、ソフトニーコンプレッション、ノイズゲート、トゥルーピークリミッター |
| `trimSilence(input, options?)` | 先頭/末尾の無音を除去（`mode: "edges"`）または内部の無音区間を短縮（`"all"`） |
| `splitAudioForStt(input, options?)` | `maxChunkDurationMs` と `maxChunkBytes` を守りながら無音の谷間で分割します |
| `splitAudioStreamForStt(stream, options?)` | `ReadableStream<Uint8Array>` から STT チャンクを順次生成する非同期ジェネレーター |

### Pipelines, Batch, Runtime & Codecs

| 関数 | 説明 |
| --- | --- |
| `runAudioPipeline(input, steps, options?)` | `trimSilence`、`enhanceSpeech`、`normalize`、`convert` ステップを連結実行します |
| `runAudioBatch(inputs, fn, options?)` | バックプレッシャーと障害分離を備えた並列バッチ実行 |
| `initAudioWasm(source?)` / `configureAudioRuntime(config)` / `disposeAudioWorkers()` | カスタム Wasm 初期化とワーカープール制御 |
| `registerAudioEncoderAdapter(adapter)` | 外部エンコーダー（例: MP3）を登録します |
| `registerAudioContainerDecoder(decoder)` / `registerAudioCodecAdapter(adapter)` | 組み込みセット外のコンテナやコーデックをデコードします |

---

## AI Agent Tools (`@zealakit/media-audio/tools`)

**8つの JSON-schema ツール**と `toGeminiTools`、`toOpenAiTools`、`toAnthropicTools`、`toMcpTools` を提供します:

- `media_audio_inspect`
- `media_audio_convert`
- `media_audio_trim_silence`
- `media_audio_split_for_stt`
- `media_audio_normalize`
- `media_audio_speaker_hints`
- `media_audio_enhance_speech`
- `media_audio_analyze_segments`

```ts
import {
  AUDIO_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toAnthropicTools,
} from "@zealakit/media-audio/tools";

const execute = createMediaToolExecutor({
  getBytes: async (ref) => loadFromStorage(ref),
  putBytes: async (bytes, mimeType) => saveToStorage(bytes, mimeType),
});

const anthropicTools = toAnthropicTools(AUDIO_TOOL_DEFINITIONS);
const result = await execute("media_audio_enhance_speech", {
  fileRef: "voice_1",
  targetLufs: -16,
});
```

---

## Common Error Codes (`MediaError`)

| コード | 意味 |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | 空のペイロード、または入力が `limits.maxInputBytes` を超過 |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | `AbortSignal` によりキャンセル、またはタイムアウト |
| `MD4001_INVALID_AUDIO` | 破損または未サポートの音声ストリーム |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | サンプルレートが `[8000, 192000]` Hz の範囲外 |
| `MD4003_ENCODER_UNAVAILABLE` | 出力フォーマット（例: `mp3`）が要求されましたが `registerAudioEncoderAdapter()` が未登録です |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` が最小有効音声フレームサイズより小さい |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` が `[-40, -5]` LUFS の範囲外 |

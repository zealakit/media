# @zealakit/media-audio

[English](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md)

Zero-dependency Rust + WebAssembly audio inspection, resampling, EBU R128 loudness normalization, speech enhancement, silence trimming, speaker-turn hints, and Whisper/STT chunk splitting.

Status: **`1.0.0-beta.4` — beta pre-release; APIs may change until `1.0.0`.** Formats: WAV, MP3, OGG, FLAC, M4A/MP4, WebM decode (`AudioContext`/adapter fallback for extra formats); WAV & OGG encode (plus MP3 via `registerAudioEncoderAdapter`). Node runtime: `>=20` (`"dependencies": {}`). License: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-audio` ships with `"dependencies": {}` and `"peerDependencies": {}`. Built-in encoders cover `wav` and `ogg`; outputting `format: "mp3"` requires registering an external encoder via `registerAudioEncoderAdapter()`.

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

| Function | Description |
| --- | --- |
| `probeAudio(input, options?)` | Read format, codec, duration, sample rate, channels, bit depth, and bitrate |
| `probeAudioStream(stream, options?)` | Probe metadata progressively from a `ReadableStream<Uint8Array>` |
| `measureLoudness(input, options?)` | Measure integrated LUFS, momentary/short-term loudness, and true peak (dBTP) |
| `detectSilence(input, options?)` | Return speech vs silence timestamp segments and totals |
| `detectSpeakerHints(input, options?)` | Estimate speaker changes from acoustic pitch & energy shifts |
| `analyzeAudioSegments(input, options?)` | Combine speech/silence intervals, per-segment loudness, SNR, and speaker hints |
| `computeWaveformPeaks(input, options?)` | Downsample PCM into lightweight RMS/peak buckets for `<canvas>` or UI waveforms |
| `getAudioCapabilities()` | Report built-in decoders/encoders, WebAudio fallback, and custom adapters |

### Processing, Enhancement & STT Splitting

| Function | Description |
| --- | --- |
| `convertAudio(input, options)` | Slice range (`startMs`..`endMs`), resample, mix channels, and encode `wav` / `ogg` (or `mp3` via adapter) |
| `normalizeAudio(input, options?)` | EBU R128 loudness normalization with optional high-pass, low-pass, and noise-gate filters |
| `enhanceSpeech(input, options?)` | Per-utterance speech leveling, soft-knee compression, noise gating, and true-peak limiter |
| `trimSilence(input, options?)` | Strip leading/trailing silence (`mode: "edges"`) or clamp internal pauses (`"all"`) |
| `splitAudioForStt(input, options?)` | Split at silence valleys respecting `maxChunkDurationMs` and `maxChunkBytes` |
| `splitAudioStreamForStt(stream, options?)` | Async generator yielding STT chunks from a `ReadableStream<Uint8Array>` |

### Pipelines, Batch, Runtime & Codecs

| Function | Description |
| --- | --- |
| `runAudioPipeline(input, steps, options?)` | Chain `trimSilence`, `enhanceSpeech`, `normalize`, and `convert` steps |
| `runAudioBatch(inputs, fn, options?)` | Concurrent batch execution with backpressure and failure isolation |
| `initAudioWasm(source?)` / `configureAudioRuntime(config)` / `disposeAudioWorkers()` | Custom Wasm initialization and worker pool controls |
| `registerAudioEncoderAdapter(adapter)` | Supply an external encoder (e.g. MP3) |
| `registerAudioContainerDecoder(decoder)` / `registerAudioCodecAdapter(adapter)` | Decode extra containers or codecs outside the built-in set |

---

## AI Agent Tools (`@zealakit/media-audio/tools`)

Provides **8 JSON-schema tools** plus `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools`, and `toMcpTools`:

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

| Code | Meaning |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Empty payload or input exceeds `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Cancelled via `AbortSignal` or timed out |
| `MD4001_INVALID_AUDIO` | Corrupt or unsupported audio stream |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | Sample rate outside `[8000, 192000]` Hz |
| `MD4003_ENCODER_UNAVAILABLE` | Output format (e.g. `mp3`) requested without registering `registerAudioEncoderAdapter()` |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` is smaller than the minimum valid audio frame size |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` outside `[-40, -5]` LUFS |

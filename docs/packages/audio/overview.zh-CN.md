# @zealakit/media-audio

[English](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md)

零依赖的 Rust + WebAssembly 音频处理核心包，支持探测、重采样、EBU R128 响度归一化、人声增强、静音裁剪、说话人切换提示以及面向 Whisper/STT 的智能切片。

状态：**`1.0.0-beta.3` — beta 预发布版本；在 `1.0.0` 之前 API 可能调整。** 支持格式：WAV、MP3、OGG、FLAC、M4A/MP4、WebM 解码（额外格式可回退至 `AudioContext`/适配器）；WAV 与 OGG 编码（以及通过 `registerAudioEncoderAdapter` 扩展 MP3）。Node 运行时：`>=20`（`"dependencies": {}`）。协议：MIT (`nqhed - Huy Ed. Nguyen`)。

> **Note**
> `@zealakit/media-audio` 保持 `"dependencies": {}` 与 `"peerDependencies": {}`。内置编码器覆盖 `wav` 与 `ogg`；输出 `format: "mp3"` 需要通过 `registerAudioEncoderAdapter()` 注册外部编码器。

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

| 函数 | 说明 |
| --- | --- |
| `probeAudio(input, options?)` | 读取格式、编码、时长、采样率、声道数、位深与比特率 |
| `probeAudioStream(stream, options?)` | 从 `ReadableStream<Uint8Array>` 渐进式探测元数据 |
| `measureLoudness(input, options?)` | 测量积分 LUFS、瞬时/短时响度与真实峰值（dBTP） |
| `detectSilence(input, options?)` | 返回语音/静音时间戳分段与总计 |
| `detectSpeakerHints(input, options?)` | 根据声学音高与能量变化估算说话人切换 |
| `analyzeAudioSegments(input, options?)` | 综合语音/静音区间、分段响度、信噪比与说话人提示 |
| `computeWaveformPeaks(input, options?)` | 将 PCM 降采样为轻量的 RMS/峰值采样桶用于 `<canvas>` 或波形 UI |
| `getAudioCapabilities()` | 报告内置编解码器、WebAudio 回退与自定义适配器状态 |

### Processing, Enhancement & STT Splitting

| 函数 | 说明 |
| --- | --- |
| `convertAudio(input, options)` | 切片（`startMs`..`endMs`）、重采样、混音并编码为 `wav` / `ogg`（或通过适配器编码 `mp3`） |
| `normalizeAudio(input, options?)` | EBU R128 响度归一化，可选高通、低通与噪声门限滤波 |
| `enhanceSpeech(input, options?)` | 分句人声电平均衡、软拐点压缩、噪声门限与真实峰值限幅 |
| `trimSilence(input, options?)` | 去除首尾静音（`mode: "edges"`）或压缩句间停顿（`"all"`） |
| `splitAudioForStt(input, options?)` | 在静音谷处切分，同时满足 `maxChunkDurationMs` 与 `maxChunkBytes` |
| `splitAudioStreamForStt(stream, options?)` | 从 `ReadableStream<Uint8Array>` 持续产出 STT 片段的异步生成器 |

### Pipelines, Batch, Runtime & Codecs

| 函数 | 说明 |
| --- | --- |
| `runAudioPipeline(input, steps, options?)` | 串联 `trimSilence`、`enhanceSpeech`、`normalize` 与 `convert` 步骤 |
| `runAudioBatch(inputs, fn, options?)` | 带背压与故障隔离的并发批处理 |
| `initAudioWasm(source?)` / `configureAudioRuntime(config)` / `disposeAudioWorkers()` | 自定义 Wasm 初始化与 Worker 池控制 |
| `registerAudioEncoderAdapter(adapter)` | 提供外部编码器（如 MP3） |
| `registerAudioContainerDecoder(decoder)` / `registerAudioCodecAdapter(adapter)` | 解码内置集合之外的容器或编码格式 |

---

## AI Agent Tools (`@zealakit/media-audio/tools`)

提供 **8 个 JSON-schema 工具** 以及 `toGeminiTools`、`toOpenAiTools`、`toAnthropicTools` 和 `toMcpTools`：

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

| 错误码 | 含义 |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | 输入载荷为空或超出 `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | 通过 `AbortSignal` 取消或操作超时 |
| `MD4001_INVALID_AUDIO` | 音频流损坏或不受支持 |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | 采样率超出 `[8000, 192000]` Hz 范围 |
| `MD4003_ENCODER_UNAVAILABLE` | 请求的输出格式（如 `mp3`）未注册 `registerAudioEncoderAdapter()` |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` 小于最小合法音频帧体积 |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` 超出 `[-40, -5]` LUFS 范围 |

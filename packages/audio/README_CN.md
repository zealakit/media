# @zealakit/media-audio

零依赖（`"dependencies": {}`）的 Rust + WebAssembly 音频处理核心包，支持探测、重采样、EBU R128 响度归一化、人声增强、静音裁剪、说话人切换提示以及面向 Whisper/STT 的长音频智能切分。

- **版本：** `1.0.0-beta.1`
- **Node 环境：** `>=20`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-audio
```

---

## 快速开始

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeAudioSegments,
  computeWaveformPeaks,
  probeAudio,
  runAudioPipeline,
  splitAudioForStt,
} from "@zealakit/media-audio";

const audio = new Uint8Array(await readFile("interview.wav"));

// 1. 探测编码、采样率、声道数与时长
const info = await probeAudio(audio);

// 2. 语音预处理流水线：去除首尾静音 -> 人声分段均衡 (-16 LUFS) -> 转为 16kHz 单声道 WAV
const cleaned = await runAudioPipeline(audio, [
  { op: "trimSilence", options: { mode: "edges" } },
  { op: "enhanceSpeech", options: { targetLufs: -16 } },
  { op: "convert", options: { format: "wav", sampleRate: 16_000, channels: 1 } },
]);

// 3. 在自然静音谷处切分为 <= 30s 片段供 Whisper/STT 识别
const stt = await splitAudioForStt(cleaned.data, {
  format: "wav",
  sampleRate: 16_000,
  channels: 1,
  maxChunkDurationMs: 30_000,
});
for (const chunk of stt.chunks) {
  await writeFile(`stt-${chunk.index}.wav`, chunk.data);
}

// 4. 分析语音/静音段、信噪比与说话人切换提示
const segments = await analyzeAudioSegments(audio);

// 5. 生成用于波形渲染的 200 个 RMS/峰值采样桶
const peaks = await computeWaveformPeaks(audio, { buckets: 200 });
```

---

## API 概览

- **探测与分析：**`probeAudio`、`probeAudioStream`、`measureLoudness`、`detectSilence`、`detectSpeakerHints`、`analyzeAudioSegments`、`computeWaveformPeaks`、`getAudioCapabilities`。
- **转换、增强与 STT 切分：**`convertAudio`、`normalizeAudio`、`enhanceSpeech`、`trimSilence`、`splitAudioForStt`、`splitAudioStreamForStt`。
- **流水线、批处理与适配器：**`runAudioPipeline`、`runAudioBatch`、`initAudioWasm`、`configureAudioRuntime`、`disposeAudioWorkers`、`registerAudioEncoderAdapter`、`registerAudioContainerDecoder`、`registerAudioCodecAdapter`。

---

## AI Agent 工具（`@zealakit/media-audio/tools`）

包含 **8 个音频工具**：`media_audio_inspect`、`media_audio_convert`、`media_audio_trim_silence`、`media_audio_split_for_stt`、`media_audio_normalize`、`media_audio_speaker_hints`、`media_audio_enhance_speech`、`media_audio_analyze_segments`，以及 `createMediaToolExecutor`、`toGeminiTools`、`toOpenAiTools`、`toAnthropicTools`、`toMcpTools`。

---

## 常见错误码（`MediaError`）

| 错误码 | 含义 |
| --- | --- |
| `MD4001_INVALID_AUDIO` | 音频流损坏或不受支持 |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | 采样率不在 `[8000, 192000]` Hz 范围内 |
| `MD4003_ENCODER_UNAVAILABLE` | 请求的输出编码（如 `mp3`）未通过 `registerAudioEncoderAdapter()` 注册 |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` 小于最小合法音频帧体积 |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` 超出 `[-40, -5]` LUFS 范围 |

相关 UI 适配器：[React](../audio-react/README_CN.md) · [Vue](../audio-vue/README_CN.md) · [Svelte](../audio-svelte/README_CN.md) · [Vanilla](../audio-vanilla/README_CN.md)。

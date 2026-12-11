# @zealakit/media-audio

[English](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md)

Gói Rust + WebAssembly không phụ thuộc thư viện ngoài để kiểm tra âm thanh, đổi tần số lấy mẫu, chuẩn hóa âm lượng EBU R128, lọc rõ giọng nói, cắt khoảng lặng, gợi ý đổi người nói và chia đoạn cho Whisper/STT.

Trạng thái: **`1.0.0-beta.3` — bản beta tiền phát hành; API có thể thay đổi cho đến `1.0.0`.** Định dạng: giải mã WAV, MP3, OGG, FLAC, M4A/MP4, WebM (`AudioContext`/adapter dự phòng cho định dạng mở rộng); mã hóa WAV & OGG (kèm MP3 qua `registerAudioEncoderAdapter`). Node runtime: `>=20` (`"dependencies": {}`). Giấy phép: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-audio` có `"dependencies": {}` và `"peerDependencies": {}`. Bộ mã hóa tích hợp sẵn hỗ trợ `wav` và `ogg`; để xuất `format: "mp3"`, cần đăng ký bộ mã hóa ngoài qua `registerAudioEncoderAdapter()`.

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

| Hàm | Mô tả |
| --- | --- |
| `probeAudio(input, options?)` | Đọc định dạng, codec, thời lượng, tần số lấy mẫu, số kênh, độ sâu bit và bitrate |
| `probeAudioStream(stream, options?)` | Đọc metadata tăng dần từ `ReadableStream<Uint8Array>` |
| `measureLoudness(input, options?)` | Đo LUFS tích hợp, độ lớn tức thời/ngắn hạn và đỉnh thực (dBTP) |
| `detectSilence(input, options?)` | Trả về các đoạn thời gian nói/im lặng và tổng thời lượng |
| `detectSpeakerHints(input, options?)` | Ước lượng điểm đổi người nói từ sự thay đổi cao độ & năng lượng âm học |
| `analyzeAudioSegments(input, options?)` | Kết hợp khoảng nói/im lặng, độ lớn từng đoạn, SNR và gợi ý người nói |
| `computeWaveformPeaks(input, options?)` | Lấy mẫu giảm PCM thành các cột RMS/peak gọn nhẹ cho `<canvas>` hoặc UI sóng âm |
| `getAudioCapabilities()` | Báo cáo bộ giải mã/mã hóa tích hợp, WebAudio dự phòng và adapter tùy chỉnh |

### Processing, Enhancement & STT Splitting

| Hàm | Mô tả |
| --- | --- |
| `convertAudio(input, options)` | Cắt đoạn (`startMs`..`endMs`), đổi tần số, trộn kênh và mã hóa `wav` / `ogg` (hoặc `mp3` qua adapter) |
| `normalizeAudio(input, options?)` | Chuẩn hóa âm lượng EBU R128 kèm bộ lọc high-pass, low-pass và noise-gate tùy chọn |
| `enhanceSpeech(input, options?)` | Cân bằng âm lượng từng câu nói, nén soft-knee, lọc nhiễu nền và giới hạn đỉnh thực |
| `trimSilence(input, options?)` | Cắt khoảng lặng đầu/cuối (`mode: "edges"`) hoặc rút ngắn khoảng nghỉ giữa câu (`"all"`) |
| `splitAudioForStt(input, options?)` | Chia tại các khoảng lặng tự nhiên tuân theo `maxChunkDurationMs` và `maxChunkBytes` |
| `splitAudioStreamForStt(stream, options?)` | Async generator trả về từng đoạn STT từ `ReadableStream<Uint8Array>` |

### Pipelines, Batch, Runtime & Codecs

| Hàm | Mô tả |
| --- | --- |
| `runAudioPipeline(input, steps, options?)` | Chuỗi các bước `trimSilence`, `enhanceSpeech`, `normalize` và `convert` |
| `runAudioBatch(inputs, fn, options?)` | Thực thi hàng loạt đồng thời với backpressure và cô lập lỗi |
| `initAudioWasm(source?)` / `configureAudioRuntime(config)` / `disposeAudioWorkers()` | Khởi tạo Wasm tùy chỉnh và điều khiển worker pool |
| `registerAudioEncoderAdapter(adapter)` | Cung cấp bộ mã hóa ngoài (ví dụ MP3) |
| `registerAudioContainerDecoder(decoder)` / `registerAudioCodecAdapter(adapter)` | Giải mã thêm container hoặc codec ngoài bộ tích hợp sẵn |

---

## AI Agent Tools (`@zealakit/media-audio/tools`)

Cung cấp **8 công cụ JSON-schema** cùng `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` và `toMcpTools`:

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

| Mã lỗi | Ý nghĩa |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Dữ liệu rỗng hoặc đầu vào vượt quá `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Đã hủy qua `AbortSignal` hoặc quá thời gian |
| `MD4001_INVALID_AUDIO` | Luồng âm thanh hỏng hoặc không được hỗ trợ |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | Tần số lấy mẫu ngoài khoảng `[8000, 192000]` Hz |
| `MD4003_ENCODER_UNAVAILABLE` | Yêu cầu định dạng xuất (ví dụ `mp3`) nhưng chưa đăng ký `registerAudioEncoderAdapter()` |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` nhỏ hơn kích thước khung âm thanh hợp lệ tối thiểu |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` ngoài khoảng `[-40, -5]` LUFS |

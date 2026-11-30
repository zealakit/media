# @zealakit/media-audio

Gói Rust + WebAssembly xử lý âm thanh không phụ thuộc thư viện ngoài (`"dependencies": {}`): đọc thông số WAV/MP3/OGG/FLAC/M4A, đổi tần số lấy mẫu, chuẩn hóa âm lượng EBU R128, làm rõ giọng nói (`enhanceSpeech`), cắt khoảng lặng, gợi ý đổi người nói và cắt đoạn chuẩn STT/Whisper.

- **Phiên bản:** `1.0.0-beta.1`
- **Node runtime:** `>=20`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-audio
```

---

## Bắt đầu nhanh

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

// 1. Đọc codec, tần số lấy mẫu, số kênh và thời lượng
const info = await probeAudio(audio);

// 2. Chuỗi làm sạch giọng nói: cắt khoảng lặng đầu/cuối -> nâng âm lượng đều (-16 LUFS) -> xuất WAV 16kHz mono
const cleaned = await runAudioPipeline(audio, [
  { op: "trimSilence", options: { mode: "edges" } },
  { op: "enhanceSpeech", options: { targetLufs: -16 } },
  { op: "convert", options: { format: "wav", sampleRate: 16_000, channels: 1 } },
]);

// 3. Chia file dài tại các khoảng lặng tự nhiên thành đoạn <= 30s cho Whisper / STT
const stt = await splitAudioForStt(cleaned.data, {
  format: "wav",
  sampleRate: 16_000,
  channels: 1,
  maxChunkDurationMs: 30_000,
});
for (const chunk of stt.chunks) {
  await writeFile(`stt-${chunk.index}.wav`, chunk.data);
}

// 4. Phân tích vùng thoại / im lặng, SNR và gợi ý đổi người nói
const segments = await analyzeAudioSegments(audio);

// 5. Lấy 200 cột biên độ sóng âm để vẽ lên UI
const peaks = await computeWaveformPeaks(audio, { buckets: 200 });
```

---

## Tổng quan API

- **Kiểm tra & Phân tích:** `probeAudio`, `probeAudioStream`, `measureLoudness`, `detectSilence`, `detectSpeakerHints`, `analyzeAudioSegments`, `computeWaveformPeaks`, `getAudioCapabilities`.
- **Biến đổi & STT:** `convertAudio`, `normalizeAudio`, `enhanceSpeech`, `trimSilence`, `splitAudioForStt`, `splitAudioStreamForStt`.
- **Pipeline, Batch & Codec mở rộng:** `runAudioPipeline`, `runAudioBatch`, `initAudioWasm`, `configureAudioRuntime`, `disposeAudioWorkers`, `registerAudioEncoderAdapter`, `registerAudioContainerDecoder`, `registerAudioCodecAdapter`.

---

## AI Agent `/tools` (`@zealakit/media-audio/tools`)

Xuất khẩu **8 công cụ**: `media_audio_inspect`, `media_audio_convert`, `media_audio_trim_silence`, `media_audio_split_for_stt`, `media_audio_normalize`, `media_audio_speaker_hints`, `media_audio_enhance_speech`, `media_audio_analyze_segments` cùng `createMediaToolExecutor`, `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools`, `toMcpTools`.

---

## Mã lỗi thường gặp (`MediaError`)

| Mã lỗi | Ý nghĩa |
| --- | --- |
| `MD4001_INVALID_AUDIO` | Dữ liệu âm thanh hỏng hoặc không đọc được |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | Tần số lấy mẫu ngoài khoảng `[8000, 192000]` Hz |
| `MD4003_ENCODER_UNAVAILABLE` | Định dạng xuất (vd: `mp3`) cần gọi `registerAudioEncoderAdapter()` |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` nhỏ hơn kích thước một frame hợp lệ tối thiểu |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` ngoài khoảng `[-40, -5]` LUFS |

Xem gói UI: [React](../audio-react/README_VI.md) · [Vue](../audio-vue/README_VI.md) · [Svelte](../audio-svelte/README_VI.md) · [Vanilla](../audio-vanilla/README_VI.md).

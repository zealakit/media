# @zealakit/media-audio

[English](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md)

ແກນ Rust + WebAssembly ແບບບໍ່ມີການເພິ່ງພາພາຍນອກ ສຳລັບການກວດສອບສຽງ, ການປ່ຽນຄວາມຖີ່ຕົວຢ່າງ, ການປັບຄວາມດັງ EBU R128, ການເສີມສຽງເວົ້າ, ການຕັດຊ່ວງງຽບ, ຄຳແນະນຳການປ່ຽນຜູ້ເວົ້າ ແລະ ການແບ່ງສ່ວນສຳລັບ Whisper/STT.

ສະຖານະ: **`1.0.0-beta.4` — ລຸ້ນ beta ກ່ອນປ່ອຍຈິງ; API ອາດປ່ຽນແປງໄດ້ຈົນເຖິງ `1.0.0`.** ຮູບແບບ: ຖອດລະຫັດ WAV, MP3, OGG, FLAC, M4A/MP4, WebM (`AudioContext`/adapter ສຳຮອງສຳລັບຮູບແບບເພີ່ມເຕີມ); ເຂົ້າລະຫັດ WAV & OGG (ພ້ອມ MP3 ຜ່ານ `registerAudioEncoderAdapter`). ສະພາບແວດລ້ອມ Node: `>=20` (`"dependencies": {}`). ໃບອະນຸຍາດ: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-audio` ມາພ້ອມ `"dependencies": {}` ແລະ `"peerDependencies": {}`. ຕົວເຂົ້າລະຫັດໃນຕົວຮອງຮັບ `wav` ແລະ `ogg`; ການສົ່ງອອກ `format: "mp3"` ຕ້ອງການລົງທະບຽນຕົວເຂົ້າລະຫັດພາຍນອກຜ່ານ `registerAudioEncoderAdapter()`.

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

| ຟັງຊັນ | ຄຳອະທິບາຍ |
| --- | --- |
| `probeAudio(input, options?)` | ອ່ານຮູບແບບ, codec, ຄວາມຍາວ, ອັດຕາຕົວຢ່າງ, ຊ່ອງສຽງ, ຄວາມເລິກບິດ ແລະ bitrate |
| `probeAudioStream(stream, options?)` | ກວດສອບ metadata ເທື່ອລະຂັ້ນຈາກ `ReadableStream<Uint8Array>` |
| `measureLoudness(input, options?)` | ວັດແທກ LUFS ລວມ, ຄວາມດັງຊົ່ວຄາວ/ໄລຍະສັ້ນ ແລະ ຈຸດສູງສຸດແທ້ (dBTP) |
| `detectSilence(input, options?)` | ສົ່ງຄືນຊ່ວງເວລາສຽງເວົ້າທຽບກັບຊ່ວງງຽບ ແລະ ຜົນລວມ |
| `detectSpeakerHints(input, options?)` | ຄາດຄະເນການປ່ຽນຜູ້ເວົ້າຈາກການປ່ຽນແປງລະດັບສຽງ ແລະ ພະລັງງານສຽງ |
| `analyzeAudioSegments(input, options?)` | ລວມຊ່ວງສຽງເວົ້າ/ຊ່ວງງຽບ, ຄວາມດັງຕໍ່ຊ່ວງ, SNR ແລະ ຄຳແນະນຳຜູ້ເວົ້າ |
| `computeWaveformPeaks(input, options?)` | ຫຼຸດຄວາມລະອຽດ PCM ເປັນຖັງ RMS/peak ນ້ຳໜັກເບົາສຳລັບ `<canvas>` ຫຼື UI ຄື້ນສຽງ |
| `getAudioCapabilities()` | ລາຍງານຕົວຖອດ/ເຂົ້າລະຫັດໃນຕົວ, WebAudio ສຳຮອງ ແລະ adapter ກຳນົດເອງ |

### Processing, Enhancement & STT Splitting

| ຟັງຊັນ | ຄຳອະທິບາຍ |
| --- | --- |
| `convertAudio(input, options)` | ຕັດຊ່ວງ (`startMs`..`endMs`), ປ່ຽນຄວາມຖີ່, ປະສົມຊ່ອງ ແລະ ເຂົ້າລະຫັດ `wav` / `ogg` (ຫຼື `mp3` ຜ່ານ adapter) |
| `normalizeAudio(input, options?)` | ປັບຄວາມດັງ EBU R128 ພ້ອມຕົວກອງ high-pass, low-pass ແລະ noise-gate ທາງເລືອກ |
| `enhanceSpeech(input, options?)` | ປັບລະດັບສຽງເວົ້າຕາມປະໂຫຍກ, ບີບອັດ soft-knee, ຕັດສຽງລົບກວນ ແລະ ຈຳກັດຈຸດສູງສຸດແທ້ |
| `trimSilence(input, options?)` | ຕັດຊ່ວງງຽບຕອນຕົ້ນ/ທ້າຍ (`mode: "edges"`) ຫຼື ຫຼຸດຊ່ວງພັກພາຍໃນ (`"all"`) |
| `splitAudioForStt(input, options?)` | ແບ່ງທີ່ຈຸດງຽບໂດຍເຄົາລົບ `maxChunkDurationMs` ແລະ `maxChunkBytes` |
| `splitAudioStreamForStt(stream, options?)` | Async generator ທີ່ສົ່ງຄືນສ່ວນ STT ຈາກ `ReadableStream<Uint8Array>` |

### Pipelines, Batch, Runtime & Codecs

| ຟັງຊັນ | ຄຳອະທິບາຍ |
| --- | --- |
| `runAudioPipeline(input, steps, options?)` | ເຊື່ອມຕໍ່ຂັ້ນຕອນ `trimSilence`, `enhanceSpeech`, `normalize` ແລະ `convert` |
| `runAudioBatch(inputs, fn, options?)` | ປະມວນຜົນເປັນຊຸດພ້ອມກັນດ້ວຍ backpressure ແລະ ການແຍກຂໍ້ຜິດພາດ |
| `initAudioWasm(source?)` / `configureAudioRuntime(config)` / `disposeAudioWorkers()` | ການເລີ່ມຕົ້ນ Wasm ກຳນົດເອງ ແລະ ການຄວບຄຸມ worker pool |
| `registerAudioEncoderAdapter(adapter)` | ສະໜອງຕົວເຂົ້າລະຫັດພາຍນອກ (ເຊັ່ນ: MP3) |
| `registerAudioContainerDecoder(decoder)` / `registerAudioCodecAdapter(adapter)` | ຖອດລະຫັດ container ຫຼື codec ເພີ່ມເຕີມນອກເໜືອຈາກຊຸດໃນຕົວ |

---

## AI Agent Tools (`@zealakit/media-audio/tools`)

ສະໜອງ **8 ເຄື່ອງມື JSON-schema** ພ້ອມ `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` ແລະ `toMcpTools`:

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

| ລະຫັດ | ຄວາມໝາຍ |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | ຂໍ້ມູນຫວ່າງເປົ່າ ຫຼື ຂໍ້ມູນເຂົ້າເກີນ `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | ຖືກຍົກເລີກຜ່ານ `AbortSignal` ຫຼື ໝົດເວລາ |
| `MD4001_INVALID_AUDIO` | ກະແສສຽງເສຍຫາຍ ຫຼື ບໍ່ຮອງຮັບ |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | ອັດຕາຕົວຢ່າງຢູ່ນອກຂອບເຂດ `[8000, 192000]` Hz |
| `MD4003_ENCODER_UNAVAILABLE` | ຮ້ອງຂໍຮູບແບບສົ່ງອອກ (ເຊັ່ນ `mp3`) ໂດຍບໍ່ໄດ້ລົງທະບຽນ `registerAudioEncoderAdapter()` |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` ນ້ອຍກວ່າຂະໜາດເຟຣມສຽງທີ່ຖືກຕ້ອງຂັ້ນຕ່ຳ |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` ຢູ່ນອກຂອບເຂດ `[-40, -5]` LUFS |

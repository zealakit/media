# @zealakit/media-audio

[English](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md)

Ядро на Rust + WebAssembly без зависимостей для инспекции аудио, ресемплинга, нормализации громкости по EBU R128, улучшения речи, обрезки тишины, подсказок смены диктора и нарезки на чанки для Whisper/STT.

Статус: **`1.0.0-beta.3` — бета-предрелиз; API могут меняться до `1.0.0`.** Форматы: декодирование WAV, MP3, OGG, FLAC, M4A/MP4, WebM (`AudioContext`/адаптер для дополнительных форматов); кодирование WAV и OGG (плюс MP3 через `registerAudioEncoderAdapter`). Среда Node: `>=20` (`"dependencies": {}`). Лицензия: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-audio` поставляется с `"dependencies": {}` и `"peerDependencies": {}`. Встроенные энкодеры поддерживают `wav` и `ogg`; для вывода `format: "mp3"` требуется зарегистрировать внешний энкодер через `registerAudioEncoderAdapter()`.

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

| Функция | Описание |
| --- | --- |
| `probeAudio(input, options?)` | Чтение формата, кодека, длительности, частоты дискретизации, каналов, битности и битрейта |
| `probeAudioStream(stream, options?)` | Постепенная инспекция метаданных из `ReadableStream<Uint8Array>` |
| `measureLoudness(input, options?)` | Измерение интегральной LUFS, мгновенной/кратковременной громкости и истинного пика (dBTP) |
| `detectSilence(input, options?)` | Возврат временных сегментов речи/тишины и итоговых значений |
| `detectSpeakerHints(input, options?)` | Оценка смены диктора по сдвигам высоты тона и акустической энергии |
| `analyzeAudioSegments(input, options?)` | Объединение интервалов речи/тишины, громкости сегментов, SNR и подсказок дикторов |
| `computeWaveformPeaks(input, options?)` | Понижение дискретизации PCM в лёгкие RMS/пиковые сегменты для `<canvas>` или UI волны |
| `getAudioCapabilities()` | Отчёт о встроенных декодерах/энкодерах, откате к WebAudio и пользовательских адаптерах |

### Processing, Enhancement & STT Splitting

| Функция | Описание |
| --- | --- |
| `convertAudio(input, options)` | Нарезка диапазона (`startMs`..`endMs`), ресемплинг, микширование каналов и кодирование `wav` / `ogg` (или `mp3` через адаптер) |
| `normalizeAudio(input, options?)` | Нормализация громкости EBU R128 с опциональными фильтрами high-pass, low-pass и шумоподавлением |
| `enhanceSpeech(input, options?)` | Выравнивание громкости речи по фразам, мягкая компрессия, шумоподавление и лимитер истинных пиков |
| `trimSilence(input, options?)` | Удаление тишины в начале/конце (`mode: "edges"`) или сжатие внутренних пауз (`"all"`) |
| `splitAudioForStt(input, options?)` | Разбиение по паузам тишины с соблюдением `maxChunkDurationMs` и `maxChunkBytes` |
| `splitAudioStreamForStt(stream, options?)` | Асинхронный генератор, выдающий чанки STT из `ReadableStream<Uint8Array>` |

### Pipelines, Batch, Runtime & Codecs

| Функция | Описание |
| --- | --- |
| `runAudioPipeline(input, steps, options?)` | Цепочка шагов `trimSilence`, `enhanceSpeech`, `normalize` и `convert` |
| `runAudioBatch(inputs, fn, options?)` | Конкурентная пакетная обработка с обратным давлением и изоляцией ошибок |
| `initAudioWasm(source?)` / `configureAudioRuntime(config)` / `disposeAudioWorkers()` | Пользовательская инициализация Wasm и управление пулом воркеров |
| `registerAudioEncoderAdapter(adapter)` | Подключение внешнего энкодера (например, MP3) |
| `registerAudioContainerDecoder(decoder)` / `registerAudioCodecAdapter(adapter)` | Декодирование дополнительных контейнеров или кодеков вне встроенного набора |

---

## AI Agent Tools (`@zealakit/media-audio/tools`)

Предоставляет **8 JSON-schema инструментов**, а также `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` и `toMcpTools`:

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

| Код | Значение |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Пустой буфер или вход превышает `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Отменено через `AbortSignal` или превышен таймаут |
| `MD4001_INVALID_AUDIO` | Повреждённый или неподдерживаемый аудиопоток |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | Частота дискретизации вне диапазона `[8000, 192000]` Hz |
| `MD4003_ENCODER_UNAVAILABLE` | Запрошен формат вывода (например, `mp3`) без регистрации `registerAudioEncoderAdapter()` |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` меньше минимального допустимого размера аудиофрейма |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` вне диапазона `[-40, -5]` LUFS |

# @zealakit/media-audio

[English](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md)

Núcleo en Rust + WebAssembly sin dependencias para inspección de audio, remuestreo, normalización de sonoridad EBU R128, mejora de voz, recorte de silencio, pistas de cambio de hablante y división en fragmentos para Whisper/STT.

Estado: **`1.0.0-beta.3` — prelanzamiento beta; las API pueden cambiar hasta `1.0.0`.** Formatos: decodificación WAV, MP3, OGG, FLAC, M4A/MP4, WebM (`AudioContext`/adaptador alternativo para formatos adicionales); codificación WAV y OGG (además de MP3 mediante `registerAudioEncoderAdapter`). Entorno Node: `>=20` (`"dependencies": {}`). Licencia: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-audio` incluye `"dependencies": {}` y `"peerDependencies": {}`. Los codificadores integrados cubren `wav` y `ogg`; exportar `format: "mp3"` requiere registrar un codificador externo mediante `registerAudioEncoderAdapter()`.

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

| Función | Descripción |
| --- | --- |
| `probeAudio(input, options?)` | Lee formato, códec, duración, frecuencia de muestreo, canales, profundidad de bits y tasa de bits |
| `probeAudioStream(stream, options?)` | Sondea metadatos progresivamente desde un `ReadableStream<Uint8Array>` |
| `measureLoudness(input, options?)` | Mide LUFS integrado, sonoridad momentánea/a corto plazo y pico real (dBTP) |
| `detectSilence(input, options?)` | Devuelve segmentos temporales de voz frente a silencio y totales |
| `detectSpeakerHints(input, options?)` | Estima cambios de hablante a partir de variaciones de tono y energía acústica |
| `analyzeAudioSegments(input, options?)` | Combina intervalos de voz/silencio, sonoridad por segmento, SNR y pistas de hablante |
| `computeWaveformPeaks(input, options?)` | Submuestrea PCM en cubetas ligeras RMS/pico para `<canvas>` o UI de formas de onda |
| `getAudioCapabilities()` | Informa decodificadores/codificadores integrados, respaldo WebAudio y adaptadores personalizados |

### Processing, Enhancement & STT Splitting

| Función | Descripción |
| --- | --- |
| `convertAudio(input, options)` | Recorta rango (`startMs`..`endMs`), remuestrea, mezcla canales y codifica `wav` / `ogg` (o `mp3` vía adaptador) |
| `normalizeAudio(input, options?)` | Normalización de sonoridad EBU R128 con filtros opcionales paso alto, paso bajo y puerta de ruido |
| `enhanceSpeech(input, options?)` | Nivelación de voz por enunciado, compresión soft-knee, puerta de ruido y limitador de pico real |
| `trimSilence(input, options?)` | Elimina silencio inicial/final (`mode: "edges"`) o acorta pausas internas (`"all"`) |
| `splitAudioForStt(input, options?)` | Divide en valles de silencio respetando `maxChunkDurationMs` y `maxChunkBytes` |
| `splitAudioStreamForStt(stream, options?)` | Generador asíncrono que emite fragmentos STT desde un `ReadableStream<Uint8Array>` |

### Pipelines, Batch, Runtime & Codecs

| Función | Descripción |
| --- | --- |
| `runAudioPipeline(input, steps, options?)` | Encadena pasos `trimSilence`, `enhanceSpeech`, `normalize` y `convert` |
| `runAudioBatch(inputs, fn, options?)` | Ejecución por lotes concurrente con contrapresión y aislamiento de fallos |
| `initAudioWasm(source?)` / `configureAudioRuntime(config)` / `disposeAudioWorkers()` | Inicialización Wasm personalizada y controles del pool de workers |
| `registerAudioEncoderAdapter(adapter)` | Suministra un codificador externo (p. ej. MP3) |
| `registerAudioContainerDecoder(decoder)` / `registerAudioCodecAdapter(adapter)` | Decodifica contenedores o códecs adicionales fuera del conjunto integrado |

---

## AI Agent Tools (`@zealakit/media-audio/tools`)

Proporciona **8 herramientas JSON-schema** más `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` y `toMcpTools`:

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

| Código | Significado |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Carga vacía o la entrada supera `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Cancelado mediante `AbortSignal` o tiempo agotado |
| `MD4001_INVALID_AUDIO` | Flujo de audio dañado o no soportado |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | Frecuencia de muestreo fuera de `[8000, 192000]` Hz |
| `MD4003_ENCODER_UNAVAILABLE` | Formato de salida (p. ej. `mp3`) solicitado sin registrar `registerAudioEncoderAdapter()` |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` es menor que el tamaño mínimo válido de trama de audio |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` fuera de `[-40, -5]` LUFS |

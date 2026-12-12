# @zealakit/media-audio

[English](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md)

Abhängigkeitsfreier Rust + WebAssembly-Kern für Audio-Inspektion, Resampling, EBU-R128-Lautheitsnormalisierung, Sprachverbesserung, Stille-Trimming, Sprecherwechsel-Hinweise und Whisper/STT-Chunk-Splitting.

Status: **`1.0.0-beta.4` — Beta-Vorabversion; APIs können sich bis `1.0.0` ändern.** Formate: WAV-, MP3-, OGG-, FLAC-, M4A/MP4-, WebM-Decodierung (`AudioContext`/Adapter-Fallback für weitere Formate); WAV- & OGG-Encodierung (sowie MP3 über `registerAudioEncoderAdapter`). Node-Laufzeit: `>=20` (`"dependencies": {}`). Lizenz: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-audio` wird mit `"dependencies": {}` und `"peerDependencies": {}` ausgeliefert. Integrierte Encoder decken `wav` und `ogg` ab; die Ausgabe von `format: "mp3"` erfordert das Registrieren eines externen Encoders über `registerAudioEncoderAdapter()`.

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

| Funktion | Beschreibung |
| --- | --- |
| `probeAudio(input, options?)` | Liest Format, Codec, Dauer, Abtastrate, Kanäle, Bittiefe und Bitrate |
| `probeAudioStream(stream, options?)` | Prüft Metadaten schrittweise aus einem `ReadableStream<Uint8Array>` |
| `measureLoudness(input, options?)` | Misst integrierte LUFS, momentane/Kurzzeit-Lautheit und True Peak (dBTP) |
| `detectSilence(input, options?)` | Liefert Sprach- vs. Stille-Zeitsegmente und Gesamtsummen |
| `detectSpeakerHints(input, options?)` | Schätzt Sprecherwechsel anhand akustischer Tonhöhen- und Energieverschiebungen |
| `analyzeAudioSegments(input, options?)` | Kombiniert Sprach-/Stille-Intervalle, Segment-Lautheit, SNR und Sprecherhinweise |
| `computeWaveformPeaks(input, options?)` | Rechnet PCM in leichte RMS-/Peak-Buckets für `<canvas>` oder Wellenform-UIs herunter |
| `getAudioCapabilities()` | Meldet integrierte Decoder/Encoder, WebAudio-Fallback und eigene Adapter |

### Processing, Enhancement & STT Splitting

| Funktion | Beschreibung |
| --- | --- |
| `convertAudio(input, options)` | Schneidet Bereich (`startMs`..`endMs`), resampelt, mischt Kanäle und codiert `wav` / `ogg` (oder `mp3` über Adapter) |
| `normalizeAudio(input, options?)` | EBU-R128-Lautheitsnormalisierung mit optionalen Hochpass-, Tiefpass- und Noise-Gate-Filtern |
| `enhanceSpeech(input, options?)` | Sprachpegel-Ausgleich pro Äußerung, Soft-Knee-Kompression, Noise-Gate und True-Peak-Limiter |
| `trimSilence(input, options?)` | Entfernt Stille am Anfang/Ende (`mode: "edges"`) oder kürzt interne Pausen (`"all"`) |
| `splitAudioForStt(input, options?)` | Teilt an Stilletälern unter Einhaltung von `maxChunkDurationMs` und `maxChunkBytes` |
| `splitAudioStreamForStt(stream, options?)` | Asynchroner Generator für STT-Chunks aus einem `ReadableStream<Uint8Array>` |

### Pipelines, Batch, Runtime & Codecs

| Funktion | Beschreibung |
| --- | --- |
| `runAudioPipeline(input, steps, options?)` | Verkettet `trimSilence`-, `enhanceSpeech`-, `normalize`- und `convert`-Schritte |
| `runAudioBatch(inputs, fn, options?)` | Nebenläufige Batch-Ausführung mit Backpressure und Fehlerisolation |
| `initAudioWasm(source?)` / `configureAudioRuntime(config)` / `disposeAudioWorkers()` | Benutzerdefinierte Wasm-Initialisierung und Worker-Pool-Steuerung |
| `registerAudioEncoderAdapter(adapter)` | Stellt einen externen Encoder bereit (z. B. MP3) |
| `registerAudioContainerDecoder(decoder)` / `registerAudioCodecAdapter(adapter)` | Decodiert zusätzliche Container oder Codecs außerhalb des integrierten Satzes |

---

## AI Agent Tools (`@zealakit/media-audio/tools`)

Bietet **8 JSON-Schema-Tools** sowie `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` und `toMcpTools`:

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

| Code | Bedeutung |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Leere Nutzlast oder Eingabe überschreitet `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Über `AbortSignal` abgebrochen oder Zeitlimit überschritten |
| `MD4001_INVALID_AUDIO` | Beschädigter oder nicht unterstützter Audiostream |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | Abtastrate außerhalb von `[8000, 192000]` Hz |
| `MD4003_ENCODER_UNAVAILABLE` | Ausgabeformat (z. B. `mp3`) ohne registrierten `registerAudioEncoderAdapter()` angefordert |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` ist kleiner als die minimale gültige Audioframe-Größe |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` außerhalb von `[-40, -5]` LUFS |

# @zealakit/media-audio

[English](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md)

Cœur Rust + WebAssembly sans dépendance pour l'inspection audio, le rééchantillonnage, la normalisation de sonie EBU R128, l'amélioration vocale, la suppression des silences, les indices de changement de locuteur et le découpage pour Whisper/STT.

Statut : **`1.0.0-beta.4` — pré-version bêta ; les API peuvent évoluer jusqu'à `1.0.0`.** Formats : décodage WAV, MP3, OGG, FLAC, M4A/MP4, WebM (`AudioContext`/adaptateur de secours pour formats supplémentaires) ; encodage WAV & OGG (plus MP3 via `registerAudioEncoderAdapter`). Environnement Node : `>=20` (`"dependencies": {}`). Licence : MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-audio` est livré avec `"dependencies": {}` et `"peerDependencies": {}`. Les encodeurs intégrés couvrent `wav` et `ogg` ; exporter en `format: "mp3"` nécessite d'enregistrer un encodeur externe via `registerAudioEncoderAdapter()`.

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

| Fonction | Description |
| --- | --- |
| `probeAudio(input, options?)` | Lit le format, le codec, la durée, la fréquence d'échantillonnage, les canaux, la profondeur de bits et le débit |
| `probeAudioStream(stream, options?)` | Inspecte les métadonnées progressivement depuis un `ReadableStream<Uint8Array>` |
| `measureLoudness(input, options?)` | Mesure les LUFS intégrés, la sonie momentanée/à court terme et le vrai pic (dBTP) |
| `detectSilence(input, options?)` | Retourne les segments temporels parole vs silence et les totaux |
| `detectSpeakerHints(input, options?)` | Estime les changements de locuteur à partir des variations de hauteur et d'énergie acoustique |
| `analyzeAudioSegments(input, options?)` | Combine intervalles parole/silence, sonie par segment, SNR et indices de locuteur |
| `computeWaveformPeaks(input, options?)` | Sous-échantillonne le PCM en segments RMS/pic légers pour `<canvas>` ou UI de forme d'onde |
| `getAudioCapabilities()` | Signale les décodeurs/encodeurs intégrés, le repli WebAudio et les adaptateurs personnalisés |

### Processing, Enhancement & STT Splitting

| Fonction | Description |
| --- | --- |
| `convertAudio(input, options)` | Découpe (`startMs`..`endMs`), rééchantillonne, mixe les canaux et encode `wav` / `ogg` (ou `mp3` via adaptateur) |
| `normalizeAudio(input, options?)` | Normalisation de sonie EBU R128 avec filtres passe-haut, passe-bas et noise-gate optionnels |
| `enhanceSpeech(input, options?)` | Égalisation vocale par énoncé, compression soft-knee, noise-gate et limiteur de vrai pic |
| `trimSilence(input, options?)` | Supprime le silence de début/fin (`mode: "edges"`) ou raccourcit les pauses internes (`"all"`) |
| `splitAudioForStt(input, options?)` | Découpe aux creux de silence en respectant `maxChunkDurationMs` et `maxChunkBytes` |
| `splitAudioStreamForStt(stream, options?)` | Générateur asynchrone produisant des segments STT depuis un `ReadableStream<Uint8Array>` |

### Pipelines, Batch, Runtime & Codecs

| Fonction | Description |
| --- | --- |
| `runAudioPipeline(input, steps, options?)` | Enchaîne les étapes `trimSilence`, `enhanceSpeech`, `normalize` et `convert` |
| `runAudioBatch(inputs, fn, options?)` | Exécution par lots concurrente avec contre-pression et isolation des pannes |
| `initAudioWasm(source?)` / `configureAudioRuntime(config)` / `disposeAudioWorkers()` | Initialisation Wasm personnalisée et contrôles du pool de workers |
| `registerAudioEncoderAdapter(adapter)` | Fournit un encodeur externe (ex. MP3) |
| `registerAudioContainerDecoder(decoder)` / `registerAudioCodecAdapter(adapter)` | Décode des conteneurs ou codecs supplémentaires hors ensemble intégré |

---

## AI Agent Tools (`@zealakit/media-audio/tools`)

Fournit **8 outils JSON-schema** plus `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` et `toMcpTools` :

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

| Code | Signification |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Charge utile vide ou entrée dépassant `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Annulé via `AbortSignal` ou délai dépassé |
| `MD4001_INVALID_AUDIO` | Flux audio corrompu ou non pris en charge |
| `MD4002_UNSUPPORTED_SAMPLE_RATE` | Fréquence d'échantillonnage hors `[8000, 192000]` Hz |
| `MD4003_ENCODER_UNAVAILABLE` | Format de sortie (ex. `mp3`) demandé sans enregistrer `registerAudioEncoderAdapter()` |
| `MD4004_CHUNK_LIMIT_IMPOSSIBLE` | `maxChunkBytes` est inférieur à la taille minimale valide d'une trame audio |
| `MD4005_INVALID_LOUDNESS_TARGET` | `targetLufs` hors `[-40, -5]` LUFS |

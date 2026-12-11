# @zealakit/media-video

[English](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md)

Инструмент на Rust + WebAssembly без зависимостей для инспекции видео, обрезки по ключевым кадрам или с точностью до кадра, многосегментной склейки, извлечения кадров, контакт-листов, субтитров и экспорта GIF/Animated WebP.

Статус: **`1.0.0-beta.3` — бета-предрелиз; API могут меняться до `1.0.0`.** Контейнеры: MP4, MOV, WebM, MKV (инспекция); редактирование контейнеров MP4/MOV без перекодирования; экспорт GIF89a и Animated WebP. Среда Node: `>=20` (`"dependencies": {}`). Лицензия: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> В браузерах `@zealakit/media-video` автоматически использует WebCodecs при наличии (`getVideoCapabilities()`) для точной обрезки `accurate` и извлечения кадров `uniform`/`interval`/`scene-delta`. В Node или headless-средах без WebCodecs используйте `mode: "keyframe"` / `strategy: "keyframes"`, передавайте `fallbackToKeyframe: true` или подключайте пользовательский декодер через `registerVideoCodecAdapter()`.

---

## Install

```bash
npm install @zealakit/media-video
```

---

## Quick Start

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  assignAudioToVideo,
  buildVideoContactSheet,
  extractVideoFrames,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  spliceVideo,
  trimVideo,
  validateSubtitles,
} from "@zealakit/media-video";

const mp4 = new Uint8Array(await readFile("demo.mp4"));

// 1. Probe container, tracks, effective FPS, HDR metadata, and keyframe positions
const info = await probeVideo(mp4);
console.log(info.container, `${info.width}x${info.height}`, info.durationMs, info.chapters);

// 2. Fast zero-reencode keyframe trim (5s -> 15s)
const trimmed = await trimVideo(mp4, {
  startMs: 5_000,
  endMs: 15_000,
  mode: "keyframe",
});
await writeFile("trimmed.mp4", trimmed.data);

// 3. Remove a middle section or keep multiple highlight clips
const spliced = await spliceVideo(mp4, {
  keepSegments: [
    { startMs: 0, endMs: 4_000 },
    { startMs: 10_000, endMs: 18_000 },
  ],
});

// 4. Parse, validate overlaps, remap to kept segments, and export VTT
const rawSrt = "1\n00:00:01,000 --> 00:00:03,500\nIntro scene\n";
const cues = parseSubtitles(rawSrt);
const checked = validateSubtitles(cues, { durationMs: info.durationMs, autoResolveOverlaps: true });
const shifted = remapSubtitles(checked.normalizedCues, [{ startMs: 10_000, endMs: 18_000 }]);
const vtt = formatSubtitles(shifted, "vtt");

// 5. Extract representative keyframes (or uniform/scene-delta frames via WebCodecs or adapter)
const frames = await extractVideoFrames(mp4, {
  strategy: "keyframes",
  count: 4,
  format: "webp",
  maxDimension: 640,
});

// 6. Generate a single timestamped Vision-AI contact sheet WebP
const sheet = await buildVideoContactSheet(mp4, {
  strategy: "keyframes",
  count: 6,
  columns: 3,
  showTimestamps: true,
});
await writeFile("contact-sheet.webp", sheet.data);
```

---

## API Overview

### Inspection & Frame Extraction

| Функция | Описание |
| --- | --- |
| `probeVideo(input, options?)` | Разбор заголовков MP4/MOV/WebM/MKV, дорожек, флагов HDR, поворота, глав и ключевых кадров |
| `probeVideoStream(stream, options?)` | Постепенная инспекция метаданных из `ReadableStream<Uint8Array>` |
| `extractVideoFrames(input, options)` | Извлечение кадров по `timestamps`, `uniform`, `interval`, `keyframes` или `scene-delta` |
| `evaluateFrameQuality(rgba, width, height, filter?)` | Оценка яркости и резкости кадра для фильтрации чёрных или размытых кадров |
| `buildVideoContactSheet(input, options?)` | Объединение извлечённых кадров в один WebP контакт-лист с опциональными метками времени |
| `getVideoCapabilities()` | Проверка доступности WebCodecs и зарегистрированных адаптеров кодеков |

### Editing, Audio Muxing & Export

| Функция | Описание |
| --- | --- |
| `trimVideo(input, options)` | Обрезка между `startMs` и `endMs` (`mode: "keyframe"` без потерь или `"accurate"` с перекодированием) |
| `spliceVideo(input, options)` | Многосегментная вырезка/склейка через `keepSegments` или `removeSegments` |
| `demuxAudioTrack(input, options?)` | Извлечение встроенной аудиодорожки в отдельные байты AAC/Opus/WAV |
| `assignAudioToVideo(videoInput, audioInput, options?)` | Замена или добавление аудиодорожки с режимами `trim-audio`, `loop-audio`, `shortest` или `keep-all` |
| `exportVideoAnimation(input, options?)` | Экспорт анимированного `webp` или `gif` в пределах бюджета `maxBytes` |

### Subtitles, Pipelines, Batch & Runtime

| Функция | Описание |
| --- | --- |
| `parseSubtitles(text)` | Автоопределение и разбор субтитров `.srt` или `.vtt` в типизированные реплики |
| `validateSubtitles(cues, options?)` | Поиск пересечений, обратных таймкодов и выхода за границы (с опциональным автоисправлением) |
| `remapSubtitles(cues, keptSegments)` | Пересчёт таймкодов субтитров после обрезки или склейки сегментов видео |
| `formatSubtitles(cues, format)` | Сериализация реплик обратно в текст `"srt"` или `"vtt"` |
| `burnSubtitlesOnFrame(rgba, width, height, cues, timestampMs, options?)` | Отрисовка активных субтитров на сырой буфер кадра RGBA |
| `runVideoPipeline(input, steps, options?)` | Цепочка шагов `trim`, `splice`, `assignAudio` и `muxSubtitles` с прогрессом и `AbortSignal` |
| `runVideoBatch(inputs, fn, options?)` | Конкурентная пакетная обработка с обратным давлением и изоляцией ошибок |
| `initVideoWasm(source?)` / `configureVideoRuntime(config)` / `disposeVideoWorkers()` | Пользовательская инициализация Wasm и управление пулом воркеров |
| `registerVideoCodecAdapter(adapter)` | Регистрация программного/аппаратного декодера или энкодера кадров |

---

## AI Agent Tools (`@zealakit/media-video/tools`)

Предоставляет **9 JSON-schema инструментов**, а также `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` и `toMcpTools`:

- `media_video_inspect`
- `media_video_trim`
- `media_video_extract_frames`
- `media_video_demux_audio`
- `media_video_splice`
- `media_video_export_animation`
- `media_video_assign_audio`
- `media_video_subtitles`
- `media_video_contact_sheet`

```ts
import {
  VIDEO_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toGeminiTools,
} from "@zealakit/media-video/tools";

const execute = createMediaToolExecutor({
  getBytes: async (ref) => loadFromStorage(ref),
  putBytes: async (bytes, mimeType) => saveToStorage(bytes, mimeType),
});

const geminiTools = toGeminiTools(VIDEO_TOOL_DEFINITIONS);
const result = await execute("media_video_inspect", { fileRef: "clip_1" });
```

---

## Common Error Codes (`MediaError`)

| Код | Значение |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | Пустой буфер или вход превышает `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | Операция отменена или превысила таймаут |
| `MD3001_INVALID_CONTAINER` | Повреждённый или неподдерживаемый контейнер MP4/MOV/WebM |
| `MD3002_ENCRYPTED_MEDIA` | Обнаружен зашифрованный/DRM видеопоток (не поддерживается) |
| `MD3003_CODEC_UNSUPPORTED` | Аудио/видео кодек в контейнере не поддерживается без адаптера |
| `MD3004_WEBCODECS_UNAVAILABLE` | Требуется декодирование пикселей, но WebCodecs и адаптер кодека недоступны |
| `MD3005_INVALID_TRIM_RANGE` | `startMs >= endMs` либо отрицательный/выходящий за границы диапазон |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | Неверный синтаксис SRT/VTT или некорректные реплики субтитров |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | Анимированный GIF/WebP не поместился в `maxBytes` |
| `MD3009_AUDIO_ASSIGN_INVALID` | Несовместимая аудиодорожка или некорректные параметры назначения аудио |

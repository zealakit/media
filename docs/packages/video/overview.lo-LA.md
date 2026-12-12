# @zealakit/media-video

[English](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md)

ແກນ Rust + WebAssembly ແບບບໍ່ມີການເພິ່ງພາພາຍນອກ ສຳລັບການກວດສອບວິດີໂອ, ການຕັດແບບ keyframe/ແມ່ນຍຳ, ການຕໍ່ຫຼາຍສ່ວນ, ການດຶງເຟຣມ, contact sheets, ຄຳບັນຍາຍ ແລະ ການສົ່ງອອກ GIF/Animated WebP.

ສະຖານະ: **`1.0.0-beta.4` — ລຸ້ນ beta ກ່ອນປ່ອຍຈິງ; API ອາດປ່ຽນແປງໄດ້ຈົນເຖິງ `1.0.0`.** Container: MP4, MOV, WebM, MKV (ກວດສອບ); ແກ້ໄຂ container MP4/MOV ແບບບໍ່ສູນເສຍຄຸນນະພາບ; ສົ່ງອອກ GIF89a & Animated WebP. ສະພາບແວດລ້ອມ Node: `>=20` (`"dependencies": {}`). ໃບອະນຸຍາດ: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> ໃນບຣາວເຊີ, `@zealakit/media-video` ໃຊ້ WebCodecs ໂດຍອັດຕະໂນມັດເມື່ອມີໃຫ້ໃຊ້ (`getVideoCapabilities()`) ສຳລັບການຕັດແບບ `accurate` ແລະ ເຟຣມ `uniform`/`interval`/`scene-delta`. ໃນ Node ຫຼື ສະພາບແວດລ້ອມທີ່ບໍ່ມີ WebCodecs, ໃຫ້ໃຊ້ `mode: "keyframe"` / `strategy: "keyframes"`, ສົ່ງ `fallbackToKeyframe: true` ຫຼື ເຊື່ອມຕໍ່ຕົວຖອດລະຫັດກຳນົດເອງຜ່ານ `registerVideoCodecAdapter()`.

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

| ຟັງຊັນ | ຄຳອະທິບາຍ |
| --- | --- |
| `probeVideo(input, options?)` | ອ່ານ header MP4/MOV/WebM/MKV, track, ທຸງ HDR, ການໝຸນ, ບົດ ແລະ keyframe |
| `probeVideoStream(stream, options?)` | ກວດສອບ metadata ເທື່ອລະຂັ້ນຈາກ `ReadableStream<Uint8Array>` |
| `extractVideoFrames(input, options)` | ດຶງເຟຣມດ້ວຍ `timestamps`, `uniform`, `interval`, `keyframes` ຫຼື `scene-delta` |
| `evaluateFrameQuality(rgba, width, height, filter?)` | ໃຫ້ຄະແນນຄວາມສະຫວ່າງ/ຄວາມຄົມຊັດຂອງເຟຣມເພື່ອກັ່ນຕອງເຟຣມດຳ ຫຼື ມົວ |
| `buildVideoContactSheet(input, options?)` | ຈັດລຽງເຟຣມທີ່ດຶງມາເປັນ contact sheet WebP ອັນດຽວພ້ອມ timestamp ທາງເລືອກ |
| `getVideoCapabilities()` | ກວດສອບຄວາມພ້ອມຂອງ WebCodecs ແລະ codec adapter ທີ່ລົງທະບຽນ |

### Editing, Audio Muxing & Export

| ຟັງຊັນ | ຄຳອະທິບາຍ |
| --- | --- |
| `trimVideo(input, options)` | ຕັດລະຫວ່າງ `startMs` ແລະ `endMs` (`mode: "keyframe"` ບໍ່ສູນເສຍຄຸນນະພາບ ຫຼື `"accurate"` ເຂົ້າລະຫັດໃໝ່) |
| `spliceVideo(input, options)` | ຕັດ/ຕໍ່ຫຼາຍສ່ວນຜ່ານ `keepSegments` ຫຼື `removeSegments` |
| `demuxAudioTrack(input, options?)` | ແຍກ track ສຽງທີ່ຝັງຢູ່ເປັນ byte AAC/Opus/WAV ແຍກຕ່າງຫາກ |
| `assignAudioToVideo(videoInput, audioInput, options?)` | ປ່ຽນແທນ ຫຼື ເພີ່ມ track ສຽງດ້ວຍຮູບແບບ `trim-audio`, `loop-audio`, `shortest` ຫຼື `keep-all` |
| `exportVideoAnimation(input, options?)` | ສົ່ງອອກພາບເຄື່ອນໄຫວ `webp` ຫຼື `gif` ພາຍໃຕ້ງົບປະມານ `maxBytes` |

### Subtitles, Pipelines, Batch & Runtime

| ຟັງຊັນ | ຄຳອະທິບາຍ |
| --- | --- |
| `parseSubtitles(text)` | ກວດຈັບອັດຕະໂນມັດ ແລະ ແປງຄຳບັນຍາຍ `.srt` ຫຼື `.vtt` ເປັນ cue ທີ່ມີປະເພດ |
| `validateSubtitles(cues, options?)` | ກວດຫາການຊ້ອນທັບ, ເວລາປີ້ນກັບ ແລະ cue ນອກຂອບເຂດ (ແກ້ໄຂອັດຕະໂນມັດທາງເລືອກ) |
| `remapSubtitles(cues, keptSegments)` | ຄຳນວນເວລາຄຳບັນຍາຍໃໝ່ຫຼັງຈາກຕັດ ຫຼື ຕໍ່ສ່ວນວິດີໂອ |
| `formatSubtitles(cues, format)` | ສົ່ງອອກ cue ກັບຄືນເປັນຂໍ້ຄວາມ `"srt"` ຫຼື `"vtt"` |
| `burnSubtitlesOnFrame(rgba, width, height, cues, timestampMs, options?)` | ສະແດງຂໍ້ຄວາມຄຳບັນຍາຍທີ່ໃຊ້ງານຢູ່ລົງໃນ buffer ເຟຣມ RGBA ດິບ |
| `runVideoPipeline(input, steps, options?)` | ເຊື່ອມຕໍ່ຂັ້ນຕອນ `trim`, `splice`, `assignAudio` ແລະ `muxSubtitles` ພ້ອມຄວາມຄືບໜ້າ & `AbortSignal` |
| `runVideoBatch(inputs, fn, options?)` | ປະມວນຜົນເປັນຊຸດພ້ອມກັນດ້ວຍ backpressure ແລະ ການແຍກຂໍ້ຜິດພາດ |
| `initVideoWasm(source?)` / `configureVideoRuntime(config)` / `disposeVideoWorkers()` | ການເລີ່ມຕົ້ນ Wasm ກຳນົດເອງ ແລະ ການຄວບຄຸມ worker pool |
| `registerVideoCodecAdapter(adapter)` | ລົງທະບຽນຕົວຖອດ/ເຂົ້າລະຫັດເຟຣມແບບ software/hardware ກຳນົດເອງ |

---

## AI Agent Tools (`@zealakit/media-video/tools`)

ສະໜອງ **9 ເຄື່ອງມື JSON-schema** ພ້ອມ `toGeminiTools`, `toOpenAiTools`, `toAnthropicTools` ແລະ `toMcpTools`:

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

| ລະຫັດ | ຄວາມໝາຍ |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` / `MD1003_INPUT_TOO_LARGE` | ຂໍ້ມູນຫວ່າງເປົ່າ ຫຼື ຂໍ້ມູນເຂົ້າເກີນ `limits.maxInputBytes` |
| `MD1005_ABORTED` / `MD1009_OPERATION_TIMEOUT` | ການດຳເນີນງານຖືກຍົກເລີກ ຫຼື ໝົດເວລາ |
| `MD3001_INVALID_CONTAINER` | Container MP4/MOV/WebM ເສຍຫາຍ ຫຼື ບໍ່ຮອງຮັບ |
| `MD3002_ENCRYPTED_MEDIA` | ກວດພົບກະແສວິດີໂອທີ່ເຂົ້າລະຫັດ DRM (ບໍ່ຮອງຮັບ) |
| `MD3003_CODEC_UNSUPPORTED` | Codec ສຽງ/ວິດີໂອໃນ container ບໍ່ຮອງຮັບໂດຍບໍ່ມີ adapter |
| `MD3004_WEBCODECS_UNAVAILABLE` | ຕ້ອງການຖອດລະຫັດພິກເຊວ, ແຕ່ WebCodecs ແລະ codec adapter ກຳນົດເອງບໍ່ພ້ອມໃຊ້ |
| `MD3005_INVALID_TRIM_RANGE` | `startMs >= endMs` ຫຼື ໄລຍະຕິດລົບ/ນອກຂອບເຂດ |
| `MD3006_INVALID_SUBTITLE_FORMAT` / `MD3007_SUBTITLE_CUES_INVALID` | ໄວຍາກອນ SRT/VTT ບໍ່ຖືກຕ້ອງ ຫຼື cue ຄຳບັນຍາຍບໍ່ຖືກຕ້ອງ |
| `MD3008_ANIMATION_BUDGET_EXCEEDED` | GIF/WebP ເຄື່ອນໄຫວບໍ່ສາມາດບີບອັດໃຫ້ຕ່ຳກວ່າ `maxBytes` ໄດ້ |
| `MD3009_AUDIO_ASSIGN_INVALID` | Track ສຽງບໍ່ກົງກັນ ຫຼື ຕົວເລືອກການກຳນົດສຽງບໍ່ຖືກຕ້ອງ |

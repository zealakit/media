# @zealakit/media

[English](https://github.com/zealakit/media/blob/main/docs/overview/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/overview/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/overview/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/overview/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/overview/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/overview/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/overview/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/overview/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/overview/overview.de-DE.md)

![Zealakit Media cover](https://github.com/zealakit/media/blob/main/assets/images/media-cover.jpg?raw=true)

ຊຸດເຄື່ອງມື **Rust + WebAssembly** ຄວາມໄວສູງ ບໍ່ມີການເພິ່ງພາພາຍນອກ ສຳລັບການປະມວນຜົນ **ຮູບພາບ, ວິດີໂອ ແລະ ສຽງ** ໂດຍກົງໃນບຣາວເຊີ, Node.js, Edge/Workers, ເຄື່ອງມື AI agent ຫຼື Rust ແທ້.

ສະຖານະ: **`1.0.0-beta.3` — ລຸ້ນ beta ກ່ອນປ່ອຍຈິງ; API ອາດປ່ຽນແປງໄດ້ຈົນເຖິງ `1.0.0`.** ສະພາບແວດລ້ອມ: Node `>=20`, ບຣາວເຊີທັນສະໄໝ, Web Workers, Rust ແທ້. ໃບອະນຸຍາດ: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> ບໍ່ຕ້ອງຕິດຕັ້ງ `ffmpeg`, ບໍ່ຕ້ອງຄອມພາຍ C++ (`node-gyp`), ບໍ່ຕ້ອງອັບໂຫຼດຜ່ານເຄືອຂ່າຍ, ແລະ ແກນ Rust ທີ່ແນ່ນອນອັນດຽວກັນທຳງານໄດ້ທັງໃນບຣາວເຊີ, ເຊີບເວີ ແລະ binary ແທ້.

---

## 1. Which Package Should I Install?

ເລືອກ**ສະເພາະ**ຂອບເຂດທີ່ທ່ານຕ້ອງການ. ແຕ່ລະແພັກເກດຫຼັກແມ່ນເອກະລາດ ໂດຍບໍ່ມີການເພິ່ງພາ npm ໃນຂະນະທຳງານ (`"dependencies": {}`).

| ສິ່ງທີ່ທ່ານຕ້ອງການເຮັດ | ຕິດຕັ້ງ | ຈຸດເດັ່ນ | ເອກະສານ |
| --- | --- | --- | --- |
| ປະມວນຜົນຮູບພາບ (resize, crop, ປັບປຸງ AI, ປິດບັງ PII, ຈານສີ, SVG) | `npm install @zealakit/media-image` | JPEG, PNG, WebP, AVIF, SVG sidecar, `runImagePipeline`, `/tools` | [Image Docs](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) |
| ຕັດຕໍ່/ກວດສອບວິດີໂອ (trim, splice, ດຶງເຟຣມ, contact sheets, ຄຳບັນຍາຍ, GIF/WebP) | `npm install @zealakit/media-video` | ກວດສອບ MP4/MOV/WebM, ຕັດໂດຍບໍ່ເຂົ້າລະຫັດໃໝ່, ດຶງເຟຣມ, SRT/VTT, `/tools` | [Video Docs](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md) |
| ປະມວນຜົນສຽງ ແລະ ກຽມສຽງເວົ້າສຳລັບ STT/Whisper (ປັບລະດັບສຽງ, ເສີມສຽງເວົ້າ, ແບ່ງສ່ວນ) | `npm install @zealakit/media-audio` | WAV/MP3/OGG/FLAC/M4A, ຄວາມດັງ EBU R128, ເສີມສຽງເວົ້າ, ແບ່ງ STT, `/tools` | [Audio Docs](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) |
| Rust CLI / backend ແທ້ | `cargo add zealakit-media` | Crate ລວມອັນດຽວຂອງ Rust (`image`, `video`, `audio`, `avif`, `svg`) | [Rust Crate Docs](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) |

---

## 2. 5-Minute Quick Starts

ທຸກຟັງຊັນປະມວນຜົນຮັບຂໍ້ມູນເຂົ້າເປັນ `Uint8Array`, `ArrayBuffer`, `Blob` ຫຼື `File` ຂອງບຣາວເຊີ.

### 2A. Image Processing (`@zealakit/media-image`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeImage,
  optimizeImageForAi,
  rasterizeVector,
  runImagePipeline,
} from "@zealakit/media-image";

const input = new Uint8Array(await readFile("photo.jpg"));

// 1. Multi-step pipeline: fix EXIF orientation, resize, keep copyright, strip GPS, save as WebP
const clean = await runImagePipeline(input, {
  steps: [
    { op: "orient" },
    { op: "resize", options: { width: 1200, fit: "inside" } },
    {
      op: "metadata",
      policy: { stripSensitive: true, retainFields: ["copyright", "orientation"] },
    },
    { op: "encode", format: "webp", quality: 82 },
  ],
});
await writeFile("photo.webp", clean.data);
console.log("GPS stripped:", clean.metadataReport?.gpsStripped);

// 2. Shrink & clean an image under a strict Vision-AI token/byte budget
const aiReady = await optimizeImageForAi(input, { preset: "vision-high" });

// 3. Extract dominant colors, ThumbHash blur placeholder, and duplicate-detection hashes
const analysis = await analyzeImage(input, {
  paletteMaxColors: 5,
  placeholderKind: "thumbhash",
  fingerprints: true,
});

// 4. Safely convert a static SVG into PNG/WebP (loaded lazily in a sidecar Wasm module)
const svgBytes = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="64" cy="64" r="48" fill="#2563eb"/></svg>',
);
const png = await rasterizeVector(svgBytes, { format: "png", width: 512 });
```

### 2B. Video Processing (`@zealakit/media-video`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  extractVideoFrames,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  trimVideo,
} from "@zealakit/media-video";

const mp4 = new Uint8Array(await readFile("clip.mp4"));

// 1. Inspect container, tracks, FPS, HDR/color metadata, and keyframes without full decode
const info = await probeVideo(mp4);
console.log(`${info.width}x${info.height} @ ${info.fps}fps (${info.durationMs}ms)`);

// 2. Zero-reencode keyframe trim (5s to 15s)
const trimmed = await trimVideo(mp4, {
  startMs: 5_000,
  endMs: 15_000,
  mode: "keyframe",
});
await writeFile("clip-trimmed.mp4", trimmed.data);

// 3. Remap subtitles to match kept segments
const cues = parseSubtitles("1\n00:00:06,000 --> 00:00:08,500\nHello world!\n");
const shifted = remapSubtitles(cues, [{ startMs: 5_000, endMs: 15_000 }]);
const vttText = formatSubtitles(shifted, "vtt");

// 4. Grab 4 uniform WebP frames (in Node without WebCodecs, use strategy: "keyframes" or a codec adapter)
const frames = await extractVideoFrames(mp4, {
  strategy: "keyframes",
  count: 4,
  format: "webp",
  maxDimension: 640,
});
```

### 2C. Audio & Speech Preparation (`@zealakit/media-audio`)

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeAudioSegments,
  enhanceSpeech,
  probeAudio,
  splitAudioForStt,
} from "@zealakit/media-audio";

const wav = new Uint8Array(await readFile("podcast.wav"));

// 1. Inspect codec, sample rate, channels, duration
const info = await probeAudio(wav);
console.log(`${info.codec} ${info.sampleRate}Hz ${info.channels}ch ${info.durationMs}ms`);

// 2. Clean up voice recordings: balance segment loudness (-16 LUFS), reduce background floor, cap peaks
const enhanced = await enhanceSpeech(wav, { targetLufs: -16, format: "wav" });

// 3. Split long audio at natural silence valleys into Whisper/STT-safe 30s chunks
const stt = await splitAudioForStt(enhanced.data, {
  format: "wav",
  sampleRate: 16_000,
  channels: 1,
  maxChunkDurationMs: 30_000,
});
for (const chunk of stt.chunks) {
  await writeFile(`chunk-${chunk.index}.wav`, chunk.data);
}

// 4. Inspect speech vs silence segments + speaker-turn hints
const analysis = await analyzeAudioSegments(wav);
```

### 2D. AI Agent `/tools` (Gemini, OpenAI, Anthropic, MCP)

ແຕ່ລະແພັກເກດຫຼັກສົ່ງອອກ sub-path `/tools` ທີ່ປອດໄພ (`@zealakit/media-image/tools`, `@zealakit/media-video/tools`, `@zealakit/media-audio/tools`) ພ້ອມ schema ແລະ adapter ສຳລັບ LLM SDK ຫຼັກທັງໝົດ. ໄຟລ໌ຈະຢູ່ໃນບ່ອນເກັບຂໍ້ມູນຂອງທ່ານຜ່ານ `fileRef` — ໂມເດວຈະບໍ່ຈັດການ buffer ໄບນາຣີດິບໂດຍກົງ.

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toOpenAiTools,
} from "@zealakit/media-image/tools";

const store = new Map<string, Uint8Array>();

const executor = createMediaToolExecutor({
  getBytes: async (ref) => {
    const bytes = store.get(ref);
    if (!bytes) throw new Error(`Unknown fileRef: ${ref}`);
    return bytes;
  },
  putBytes: async (bytes) => {
    const ref = `mem_${store.size + 1}`;
    store.set(ref, bytes);
    return ref;
  },
});

// 1. Register tool schemas with OpenAI (or toGeminiTools / toAnthropicTools / toMcpTools)
const openAiTools = toOpenAiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);

// 2. When the model returns a tool call:
const result = await executor.execute("media_image_optimize_for_ai", {
  fileRef: "mem_1",
  preset: "vision-high",
});
console.log(result);
```

ມີ **24 ເຄື່ອງມື AI ໃນຕົວ** ທົ່ວທັງຊຸດ: **7 Image** + **9 Video** + **8 Audio**. ເບິ່ງລາຍຊື່ເຕັມໃນພາບລວມຂອງແຕ່ລະແພັກເກດ.

### 2E. Native Rust (`zealakit-media`)

```toml
[dependencies]
zealakit-media = "1.0.0-beta.3"
```

```rust
use zealakit_media::image::{probe_image, transform_image, LimitsOpts, ResizeOpts, TransformOpts};

let meta = probe_image(&bytes, &LimitsOpts::default())?;
let out = transform_image(
    &bytes,
    None,
    &TransformOpts {
        resize: Some(ResizeOpts { width: Some(512), height: None, ..Default::default() }),
        ..Default::default()
    },
)?;
```

ຕ້ອງການເວລາຄອມພາຍທີ່ສັ້ນລົງບໍ? ຕິດຕັ້ງສະເພາະສິ່ງທີ່ທ່ານຕ້ອງການ (`zealakit-media-image`, `zealakit-media-video`, `zealakit-media-audio`, `zealakit-media-image-avif`, `zealakit-media-image-svg` ຫຼື `zealakit-media-common`). ເບິ່ງ [crates/zealakit-media/README.md](https://github.com/zealakit/media/blob/main/crates/zealakit-media/README.md) ສຳລັບລາຍລະອຽດການເຮັດວຽກຮ່ວມກັນຂອງແຕ່ລະ crate.

---

## 3. Common Beginner Gotchas & Tips

- **ໄດ້ຮັບ `MD2002_VECTOR_SVG_NOT_ALLOWED` ກັບໄຟລ໌ `.svg` ບໍ?** `probeImage` ແລະ `transformImage` ປະຕິເສດ SVG ດິບໂດຍເຈດຕະນາ ເພື່ອບໍ່ໃຫ້ XML ທີ່ບໍ່ໜ້າເຊື່ອຖືຫຼຸດເຂົ້າໄປໃນ pipeline ຮູບພາບ. ໃຫ້ເອີ້ນ `rasterizeVector(svgBytes, { format: "png" })` ກ່ອນ ເພື່ອກວດສອບ ແລະ ແປງ SVG 1.1 ແບບຄົງທີ່ຢ່າງປອດໄພ.
- **ໂປຣເຊສຄ້າງ ຫຼື ມີຂໍ້ຜິດພາດ worker ໃນ Node/tests ບໍ?** ໃນບຣາວເຊີ, `worker: "auto"` ຈະສົ່ງງານໄປຍັງ Web Worker pool ໂດຍອັດຕະໂນມັດ. ໃນເຄື່ອງມື Node CLI ຫຼື bundler ທີ່ບໍ່ຮອງຮັບ module workers, ໃຫ້ສົ່ງ `{ worker: false }` ຕໍ່ຄັ້ງທີ່ເອີ້ນ ຫຼື ຕັ້ງຄ່າທົ່ວລະບົບ:

  ```ts
  import { configureImageRuntime, disposeImageWorkers } from "@zealakit/media-image";
  configureImageRuntime({ worker: false });
  // Or if using workers, call disposeImageWorkers() before exiting
  ```

- **ຕ້ອງການແຖບຄວາມຄືບໜ້າ, ການຍົກເລີກ ຫຼື ຂີດຈຳກັດໜ່ວຍຄວາມຈຳບໍ?** ທຸກການເອີ້ນ async ຫຼັກຮັບ `{ signal, timeoutMs, onProgress, limits }`:

  ```ts
  const ac = new AbortController();
  const res = await transformImage(bytes, {
    resize: { width: 800 },
    signal: ac.signal,
    timeoutMs: 10_000,
    onProgress: (ev) => console.log(`${ev.stage}: ${Math.round(ev.progress * 100)}%`),
  });
  ```

- **CDN ກຳນົດເອງ ຫຼື CSP ເຂັ້ມງວດສຳລັບໄຟລ໌ `.wasm` ບໍ?** ເອີ້ນ `initImageWasm(coreSource, avifSource?)` / `initImageSvgWasm(svgSource)` / `initVideoWasm(urlOrModule)` / `initAudioWasm(urlOrModule)` ຄັ້ງດຽວຕອນເລີ່ມຕົ້ນ. Worker pool ຂອງຮູບພາບຈະສົ່ງຕໍ່ `WasmSource` ທີ່ຕັ້ງຄ່າໄວ້ໄປຍັງ worker ທີ່ສ້າງຂຶ້ນໂດຍອັດຕະໂນມັດ, ແລະ `initImageWasm` ຈະກວດສອບ `avifSource` ທັນທີເມື່ອມີການສົ່ງເຂົ້າມາ.
- **ການຕັດວິດີໂອແບບແມ່ນຍຳ ຫຼື ການດຶງເຟຣມທີ່ບໍ່ແມ່ນ keyframe?** `trimVideo({ mode: "accurate" })` ແລະ `extractVideoFrames({ strategy: "uniform" | "interval" | "scene-delta" })` ຕ້ອງການ `VideoCodecAdapter` ທີ່ລົງທະບຽນແລ້ວ (`registerVideoCodecAdapter`) ເພື່ອ demux ແລະ decode ເຟຣມວິດີໂອທີ່ບີບອັດ (ຫຼື `fallbackToKeyframe: true` ໃນ `trimVideo` ເພື່ອກັບໄປໃຊ້ການຕັດແບບ GOP keyframe).
- **ການຈັດການຂໍ້ຜິດພາດແບບຄາດເດົາໄດ້:** ກວດສອບ `err instanceof MediaError` ແລະ ແຍກເງື່ອນໄຂຕາມ `err.code` (`MD1001`..`MD4005`) ແລະ `err.recoverable`.

---

## 4. Runnable Examples

ໂປຣເຈັກທີ່ພ້ອມລັນຢູ່ໃນ [`examples/`](https://github.com/zealakit/media/blob/main/examples):

- [`examples/nextjs`](https://github.com/zealakit/media/blob/main/examples/nextjs) — ຕົວທົດສອບ Next.js App Router SSR + CSR (`pnpm dev:nextjs`)
- [`examples/node-ai`](https://github.com/zealakit/media/blob/main/examples/node-ai) — ຕົວຢ່າງ Node.js AI pipeline ແລະ `/tools`

---

## 5. Contributing & Monorepo Commands

```bash
pnpm install                  # Install JS workspace dependencies
pnpm build                    # Build all TypeScript packages (and bundle Wasm assets)
pnpm test                     # Run node:test suite across all packages
pnpm typecheck                # TypeScript verification
cargo test --workspace        # Run native Rust unit & integration tests
pnpm format:check && pnpm lint
```

ເບິ່ງ [`CHANGELOG.md`](https://github.com/zealakit/media/blob/main/CHANGELOG.md) ສຳລັບການປ່ຽນແປງທີ່ຍັງບໍ່ທັນປ່ອຍ.

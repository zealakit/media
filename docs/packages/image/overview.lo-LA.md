# @zealakit/media-image

[English](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md)

ແກນປະມວນຜົນຮູບພາບ Rust + WebAssembly ແບບບໍ່ມີການເພິ່ງພາພາຍນອກ ສຳລັບບຣາວເຊີ, Node.js, Workers ແລະ AI agents.

ສະຖານະ: **`1.0.0-beta.3` — ລຸ້ນ beta ກ່ອນປ່ອຍຈິງ; API ອາດປ່ຽນແປງໄດ້ຈົນເຖິງ `1.0.0`.** ຮູບແບບ: JPEG, PNG, WebP (ອ່ານ/ຂຽນ), AVIF (ເຂົ້າລະຫັດຜ່ານ sidecar ໂຫຼດຊ້າ), SVG (ແປງ SVG 1.1 ແບບຄົງທີ່ຢ່າງປອດໄພຜ່ານ sidecar ໂຫຼດຊ້າ), ພ້ອມ codec ກຳນົດເອງຜ່ານ `registerImageCodecAdapter`. ສະພາບແວດລ້ອມ Node: `>=20` (`"dependencies": {}`). ໃບອະນຸຍາດ: MIT (`nqhed - Huy Ed. Nguyen`).

> **Note**
> `@zealakit/media-image` ມາພ້ອມ `"dependencies": {}` ແລະ `"peerDependencies": {}`. `probeImage` ແລະ `transformImage` ປະຕິເສດ SVG ດິບໂດຍເຈດຕະນາ (`MD2002_VECTOR_SVG_NOT_ALLOWED`); ໃຫ້ເອີ້ນ `rasterizeVector()` ເພື່ອກວດສອບ ແລະ ແປງ SVG 1.1 ແບບຄົງທີ່ຢ່າງປອດໄພ.

---

## Install

```bash
npm install @zealakit/media-image
```

---

## Quick Start

```ts
import { readFile, writeFile } from "node:fs/promises";
import {
  analyzeImage,
  optimizeImageForAi,
  probeImage,
  rasterizeVector,
  redactImageRegions,
  runImagePipeline,
} from "@zealakit/media-image";

const input = new Uint8Array(await readFile("photo.jpg"));

// 1. Inspect image metadata without full decode
const meta = await probeImage(input);
console.log(meta.width, meta.height, meta.format, meta.hasExif);

// 2. Run a deterministic pipeline: orient -> resize -> keep copyright, strip GPS -> encode WebP
const out = await runImagePipeline(input, {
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
await writeFile("photo.webp", out.data);
console.log(out.verification); // outputWidth, compressionRatio, gpsStripped, etc.

// 3. Optimize under a Vision-AI byte/resolution budget
const aiImg = await optimizeImageForAi(input, { preset: "vision-high" });

// 4. Redact sensitive regions (rect, ellipse, or polygon) + strip all metadata
const redacted = await redactImageRegions(
  input,
  [{ x: 0.1, y: 0.1, width: 0.3, height: 0.15, unit: "normalized", mode: "blur" }],
  { format: "webp" },
);

// 5. Extract colors, ThumbHash/LQIP placeholder, and dhash64/phash64 fingerprints
const analysis = await analyzeImage(input, {
  paletteMaxColors: 5,
  placeholderKind: "thumbhash",
  fingerprints: true,
});

// 6. Safely convert SVG XML into PNG/WebP
const svg = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#111"/></svg>',
);
const raster = await rasterizeVector(svg, { format: "png", width: 256 });
```

---

## API Overview

### Inspection & Analysis

| ຟັງຊັນ | ຄຳອະທິບາຍ |
| --- | --- |
| `probeImage(input, options?)` | ອ່ານຂະໜາດ, ຮູບແບບ, ພື້ນທີ່ສີ, ທິດທາງ EXIF ແລະ ທຸງ metadata |
| `probeImageStream(stream, options?)` | ກວດສອບ header ເທື່ອລະຂັ້ນຈາກ `ReadableStream<Uint8Array>` |
| `analyzeImage(input, options?)` | ດຶງຈານສີຫຼັກ, ຕົວແທນ ThumbHash/LQIP ແລະ hash `dhash64` / `phash64` |
| `compareImageFingerprints(a, b)` | ຄຳນວນໄລຍະ Hamming ແລະ ຄະແນນຄວາມຄ້າຍຄື `0..1` ລະຫວ່າງລາຍນິ້ວມືຮູບພາບສອງອັນ |
| `decodeImageToRgba(input, options?)` | ຖອດລະຫັດຮູບພາບ raster ເປັນພິກເຊວ RGBA ດິບ `Uint8ClampedArray` |
| `getImageCapabilities()` | ສອບຖາມຮູບແບບທີ່ຮອງຮັບ, ຄວາມພ້ອມຂອງ SVG sidecar ແລະ codec adapter ກຳນົດເອງ |

### Transform, Redaction & Encoding

| ຟັງຊັນ | ຄຳອະທິບາຍ |
| --- | --- |
| `transformImage(input, options)` | ການແປງລວມ: orient, crop, resize, rotate, flip, adjust, watermark, redact, ນະໂຍບາຍ metadata, encode |
| `resizeImage(input, resize, options?)` | ຄຳສັ່ງຫຍໍ້ສຳລັບປັບຂະໜາດ (`cover`, `contain`, `inside`, `exact`) |
| `cropImage(input, rect, options?)` | ຄຳສັ່ງຫຍໍ້ສຳລັບຕັດຂອບຕາມພິກເຊວ ຫຼື ພື້ນທີ່ມາດຕະຖານ |
| `rotateImage(input, degrees, options?)` | ໝຸນຕາມອົງສາ |
| `flipImage(input, horizontal, vertical, options?)` | ພິກຕາມແນວນອນ ແລະ/ຫຼື ແນວຕັ້ງ |
| `convertImage(input, format, options?)` | ແປງເປັນ `webp`, `jpeg`, `png` ຫຼື `avif` |
| `compressImage(input, options?)` | ເຂົ້າລະຫັດພ້ອມຕົວເລືອກຄຸນນະພາບ ແລະ metadata |
| `stripImageMetadata(input, options?)` | ເຂົ້າລະຫັດໃໝ່ໂດຍລຶບ metadata (ຫຼື ໃຊ້ນະໂຍບາຍແບບເລືອກເຟັ້ນ) |
| `compositeWatermark(input, watermark, options?)` | ປະສານລາຍນ້ຳຊ້ອນທັບດ້ວຍຈຸດຍຶດ, ຄວາມໂປ່ງໃສ ແລະ ຂະໜາດ |
| `compositeImageGrid(inputs, options?)` | ສ້າງຕາຕະລາງກວດສອບຫຼາຍຮູບ (contact sheet) |
| `redactImageRegions(input, regions, options?)` | ເຮັດໃຫ້ມົວ, ເປັນພິກເຊວ ຫຼື ຖົມສີທຶບຖາວອນໃນພື້ນທີ່ rect/ellipse/polygon ແລະ ລຶບ metadata |
| `optimizeImageForAi(input, options?)` | ບີບອັດໃຫ້ໄດ້ຕາມ `vision-low`, `vision-high`, `ocr-document` ຫຼື ງົບປະມານ byte/ຂອບກຳນົດເອງ |
| `rasterizeVector(svgInput, options?)` | ກວດສອບ SVG 1.1 XML ແບບຄົງທີ່ ແລະ ແປງເປັນ `webp`, `png`, `jpeg` ຫຼື `raw-rgba` |

### Pipelines, Batch, Runtime & Codecs

| ຟັງຊັນ | ຄຳອະທິບາຍ |
| --- | --- |
| `runImagePipeline(input, { steps, ... })` | ປະຕິບັດການດຳເນີນງານຮູບພາບຕາມລຳດັບ (`orient`, `crop`, `resize`, `adjust`, `redact`, `watermark`, `metadata`, `encode`, `optimizeForAi`) |
| `runImageBatch(inputs, fn, options?)` | ປະມວນຜົນຫຼາຍໄຟລ໌ພ້ອມຂີດຈຳກັດ `concurrency`, `failFast`, `backpressureStrategy` ແລະ callback ຄວາມຄືບໜ້າ |
| `initImageWasm(source?)` / `initImageSvgWasm(source?)` | ໂຫຼດ Wasm ຫຼັກ ຫຼື SVG ລ່ວງໜ້າຈາກ URL, `BufferSource` ຫຼື `WebAssembly.Module` ກຳນົດເອງ |
| `configureImageRuntime(config)` | ຕັ້ງຄ່າ `worker` (`true` \| `false` \| `"auto"`), `maxWorkers`, `maxConcurrency`, `maxQueuedJobs`, `maxMemoryBytes`, `defaultTimeoutMs` |
| `disposeImageWorkers()` | ປິດ worker threads/Web Workers ທີ່ກຳລັງເຮັດວຽກຢ່າງສະອາດ |
| `registerImageCodecAdapter(adapter)` | ເຊື່ອມຕໍ່ codec ພາຍນອກ (ເຊັ່ນ: ຕົວຖອດ/ເຂົ້າລະຫັດກຳນົດເອງ) |

---

## Metadata Policy & AI Verification

ແທນທີ່ຈະລຶບທຸກຢ່າງແບບບໍ່ເລືອກ, ໃຫ້ສົ່ງ `metadata` ໃນ `transformImage` ຫຼື `runImagePipeline`:

```ts
const result = await transformImage(input, {
  metadata: {
    stripSensitive: true, // removes GPS, camera serial/device tags, IFD1 thumbnail
    retainFields: ["copyright", "orientation"],
  },
  format: "jpeg",
});

console.log(result.metadataReport); // gpsStripped, deviceTagsStripped, retainedFields
console.log(result.verification);   // compressionRatio, redactionVerified, outputWidth/Height
```

---

## AI Agent Tools (`@zealakit/media-image/tools`)

ສະໜອງ **7 ເຄື່ອງມື JSON-schema** ພ້ອມ adapter ຮູບແບບສຳລັບ **OpenAI**, **Gemini**, **Anthropic** ແລະ **MCP**:

- `media_image_inspect`
- `media_image_transform`
- `media_image_optimize_for_ai`
- `media_image_redact`
- `media_image_composite_grid`
- `media_image_analyze`
- `media_image_rasterize_svg`

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toAnthropicTools,
  toGeminiTools,
  toMcpTools,
  toOpenAiTools,
} from "@zealakit/media-image/tools";

const executor = createMediaToolExecutor({
  getBytes: async (ref) => loadFromStorage(ref),
  putBytes: async (bytes, meta) => saveToStorage(bytes, meta.mimeType),
});

// Register with your LLM client:
const openai = toOpenAiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
const gemini = toGeminiTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
const anthropic = toAnthropicTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
const mcp = toMcpTools(MEDIA_IMAGE_TOOL_DEFINITIONS);

// Execute a tool call:
const res = await executor.execute("media_image_analyze", { fileRef: "img_1", fingerprints: true });
```

---

## Common Error Codes (`MediaError`)

| ລະຫັດ | ຄວາມໝາຍ ແລະ ວິທີແກ້ໄຂ |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | Buffer ຂໍ້ມູນເຂົ້າຫວ່າງເປົ່າ ຫຼື ຖືກຕັດຂາດ |
| `MD1002_UNSUPPORTED_FORMAT` | ຮູບແບບຮູບພາບບໍ່ຮູ້ຈັກ ຫຼື ບໍ່ຮອງຮັບ |
| `MD1003_INPUT_TOO_LARGE` | ຂະໜາດໄຟລ໌ເກີນ `limits.maxInputBytes` |
| `MD1005_ABORTED` | ຖືກຍົກເລີກຜ່ານ `AbortSignal` |
| `MD1008_CONCURRENCY_LIMIT_EXCEEDED` | ຄິວເຕັມພາຍໃຕ້ຍຸດທະສາດ backpressure `"reject"` |
| `MD1009_OPERATION_TIMEOUT` | ວຽກເກີນ `timeoutMs` ຫຼື `defaultTimeoutMs` |
| `MD2001_DIMENSIONS_EXCEEDED` | ຄວາມກວ້າງ/ສູງ/ຈຳນວນພິກເຊວເກີນ `limits` |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | ຂໍ້ມູນເຂົ້າແມ່ນ SVG; ໃຫ້ເອີ້ນ `rasterizeVector()` ແທນ `transformImage()` |
| `MD2005_INVALID_CROP_RECT` | ຮູບສີ່ແຈສາກຕັດຂອບຢູ່ນອກຂອບເຂດຮູບ ຫຼື ມີຂະໜາດເປັນສູນ |
| `MD2006_TARGET_SIZE_UNREACHABLE` | `optimizeImageForAi` ບໍ່ສາມາດບີບອັດໃຫ້ຕ່ຳກວ່າ `maxBytes` ທີ່ `minQuality` ໄດ້ |
| `MD2008_SVG_RASTERIZE_UNSAFE` | SVG ມີ script ທີ່ຫ້າມ, ລິ້ງ `<image>` ພາຍນອກ ຫຼື XML ບໍ່ຖືກຕ້ອງ |
| `MD2009_INVALID_MASK_POLYGON` | ຮູບຫຼາຍແຈປິດບັງມີຈຸດຍອດທີ່ຖືກຕ້ອງໜ້ອຍກວ່າ 3 ຈຸດ |

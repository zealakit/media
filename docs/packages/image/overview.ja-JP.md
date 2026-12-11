# @zealakit/media-image

[English](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) | [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.vi-VN.md) | [中文](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) | [Русский](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) | [Español](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) | [日本語](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) | [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) | [Français](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) | [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md)

ブラウザ、Node.js、Workers、AI エージェント向けのゼロ依存 Rust + WebAssembly 画像処理コアです。

ステータス: **`1.0.0-beta.3` — ベータプレリリース版；`1.0.0` までAPIが変更される可能性があります。** フォーマット: JPEG、PNG、WebP（読み書き）、AVIF（遅延サイドカーによるエンコード）、SVG（遅延サイドカーによる安全な静的 SVG 1.1 ラスタライズ）、さらに `registerImageCodecAdapter` によるカスタムコーデック。Node ランタイム: `>=20`（`"dependencies": {}`）。ライセンス: MIT (`nqhed - Huy Ed. Nguyen`)。

> **Note**
> `@zealakit/media-image` は `"dependencies": {}` および `"peerDependencies": {}` で提供されます。生の SVG は `probeImage` と `transformImage` により意図的に拒否されます（`MD2002_VECTOR_SVG_NOT_ALLOWED`）。静的 SVG 1.1 を安全に検証・ラスタライズするには `rasterizeVector()` を呼び出してください。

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

| 関数 | 説明 |
| --- | --- |
| `probeImage(input, options?)` | 寸法、フォーマット、色空間、EXIF 向き、メタデータフラグを読み取ります |
| `probeImageStream(stream, options?)` | `ReadableStream<Uint8Array>` からヘッダーを段階的に検査します |
| `analyzeImage(input, options?)` | 主要カラーパレット、ThumbHash/LQIP プレースホルダー、`dhash64` / `phash64` ハッシュを抽出します |
| `compareImageFingerprints(a, b)` | 2つの画像フィンガープリント間のハミング距離と `0..1` 類似度スコアを計算します |
| `decodeImageToRgba(input, options?)` | ラスター画像を生の `Uint8ClampedArray` RGBA ピクセルにデコードします |
| `getImageCapabilities()` | サポート対象フォーマット、SVG サイドカーの可用性、カスタムコーデックアダプターを照会します |

### Transform, Redaction & Encoding

| 関数 | 説明 |
| --- | --- |
| `transformImage(input, options)` | 統合変換: orient、crop、resize、rotate、flip、adjust、watermark、redact、メタデータポリシー、encode |
| `resizeImage(input, resize, options?)` | リサイズ用のショートハンド（`cover`、`contain`、`inside`、`exact`） |
| `cropImage(input, rect, options?)` | ピクセルまたは正規化領域クロップ用のショートハンド |
| `rotateImage(input, degrees, options?)` | 指定角度で回転します |
| `flipImage(input, horizontal, vertical, options?)` | 水平および/または垂直に反転します |
| `convertImage(input, format, options?)` | `webp`、`jpeg`、`png`、または `avif` に変換します |
| `compressImage(input, options?)` | 品質とメタデータオプションを指定してエンコードします |
| `stripImageMetadata(input, options?)` | メタデータを削除して（または選択的ポリシーで）再エンコードします |
| `compositeWatermark(input, watermark, options?)` | アンカー、不透明度、スケールを指定してウォーターマークを合成します |
| `compositeImageGrid(inputs, options?)` | 複数画像の検査グリッド（コンタクトシート）を構築します |
| `redactImageRegions(input, regions, options?)` | 矩形/楕円/多角形領域を永続的にぼかし、ピクセル化、または塗りつぶし、メタデータを削除します |
| `optimizeImageForAi(input, options?)` | `vision-low`、`vision-high`、`ocr-document`、またはカスタムバイト/辺予算に合わせます |
| `rasterizeVector(svgInput, options?)` | 静的 SVG 1.1 XML を検証し、`webp`、`png`、`jpeg`、または `raw-rgba` にラスタライズします |

### Pipelines, Batch, Runtime & Codecs

| 関数 | 説明 |
| --- | --- |
| `runImagePipeline(input, { steps, ... })` | 順序付き画像操作を実行します（`orient`、`crop`、`resize`、`adjust`、`redact`、`watermark`、`metadata`、`encode`、`optimizeForAi`） |
| `runImageBatch(inputs, fn, options?)` | 制限付き `concurrency`、`failFast`、`backpressureStrategy`、進捗コールバックで複数ファイルを処理します |
| `initImageWasm(source?)` / `initImageSvgWasm(source?)` | カスタム URL、`BufferSource`、または `WebAssembly.Module` からメインまたは SVG Wasm を事前読み込みします |
| `configureImageRuntime(config)` | `worker`（`true` \| `false` \| `"auto"`）、`maxWorkers`、`maxConcurrency`、`maxQueuedJobs`、`maxMemoryBytes`、`defaultTimeoutMs` を設定します |
| `disposeImageWorkers()` | アクティブなワーカースレッド/Web Workers をクリーンに終了します |
| `registerImageCodecAdapter(adapter)` | 外部コーデック（カスタムデコーダー/エンコーダーなど）を接続します |

---

## Metadata Policy & AI Verification

すべてを無差別に削除する代わりに、`transformImage` または `runImagePipeline` に `metadata` を渡します:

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

**7つの JSON-schema ツール**と **OpenAI**、**Gemini**、**Anthropic**、**MCP** 向けのフォーマットアダプターを提供します:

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

| コード | 意味と対処法 |
| --- | --- |
| `MD1001_EMPTY_OR_TRUNCATED` | 入力バッファが空または途中で切れています |
| `MD1002_UNSUPPORTED_FORMAT` | 不明または未サポートの画像フォーマットです |
| `MD1003_INPUT_TOO_LARGE` | ファイルサイズが `limits.maxInputBytes` を超えています |
| `MD1005_ABORTED` | `AbortSignal` によりキャンセルされました |
| `MD1008_CONCURRENCY_LIMIT_EXCEEDED` | `"reject"` バックプレッシャー戦略でキューが満杯です |
| `MD1009_OPERATION_TIMEOUT` | ジョブが `timeoutMs` または `defaultTimeoutMs` を超過しました |
| `MD2001_DIMENSIONS_EXCEEDED` | 幅/高さ/ピクセル数が `limits` を超えています |
| `MD2002_VECTOR_SVG_NOT_ALLOWED` | 入力が SVG です；`rasterizeVector()` を呼び出し、`transformImage()` は使用しないでください |
| `MD2005_INVALID_CROP_RECT` | クロップ矩形が画像境界外またはサイズゼロです |
| `MD2006_TARGET_SIZE_UNREACHABLE` | `optimizeImageForAi` が `maxBytes` 以下に収められませんでした（最低品質 `minQuality`） |
| `MD2008_SVG_RASTERIZE_UNSAFE` | SVG に禁止スクリプト、外部 `<image>` リンク、または不正な XML が含まれています |
| `MD2009_INVALID_MASK_POLYGON` | マスキング多角形の有効な頂点が 3 つ未満です |

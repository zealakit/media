import { MediaError } from "./types.js";
import type {
  CompositeGridOptions,
  CompositeGridResult,
  CompressImageOptions,
  GridTilePlacement,
  ImageAnalysisOptions,
  ImageAnalysisResult,
  ImageCompressResult,
  ImageMetadataReport,
  ImageOperationVerification,
  ImageProbeResult,
  ImageRedactionRegion,
  ImageTransformOptions,
  ImageTransformResult,
  MediaInput,
  MediaSafetyLimits,
  RawRgbaResult,
  RedactImageOptions,
  RedactImageResult,
  SvgRasterizeOptions,
  WasmSource,
} from "./types.js";

type WasmImageExports = {
  readonly memory: WebAssembly.Memory;
  readonly alloc_bytes: (len: number) => number;
  readonly dealloc_bytes: (ptr: number, len: number) => void;
  readonly result_header_ptr: () => number;
  readonly shrink_last_output?: () => void;
  readonly img_probe: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly img_transform: (
    ptr: number,
    len: number,
    overlayPtr: number,
    overlayLen: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly img_decode_rgba: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly img_redact: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly img_composite_grid: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly img_analyze: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly img_compress: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
};

type WasmSvgExports = {
  readonly memory: WebAssembly.Memory;
  readonly alloc_bytes: (len: number) => number;
  readonly dealloc_bytes: (ptr: number, len: number) => void;
  readonly result_header_ptr: () => number;
  readonly shrink_last_output?: () => void;
  readonly img_rasterize_svg: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
};

type WasmAvifExports = {
  readonly memory: WebAssembly.Memory;
  readonly alloc_bytes: (len: number) => number;
  readonly dealloc_bytes: (ptr: number, len: number) => void;
  readonly result_header_ptr: () => number;
  readonly shrink_last_output?: () => void;
  readonly avif_encode_rgba: (
    rgbaPtr: number,
    rgbaLen: number,
    width: number,
    height: number,
    quality: number,
    lossless: number,
  ) => number;
};

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

let coreSourceOverride: WasmSource | undefined;
let avifSourceOverride: WasmSource | undefined;
let svgSourceOverride: WasmSource | undefined;
let coreInstancePromise: Promise<WasmImageExports> | null = null;
let avifInstancePromise: Promise<WasmAvifExports> | null = null;
let svgInstancePromise: Promise<WasmSvgExports> | null = null;

async function readLocalWasmFile(url: URL): Promise<Uint8Array<ArrayBuffer>> {
  const getBuiltin = (
    globalThis as {
      readonly process?: {
        readonly getBuiltinModule?: (id: string) => unknown;
      };
    }
  ).process?.getBuiltinModule;
  const fs =
    typeof getBuiltin === "function"
      ? (getBuiltin("node:fs/promises") as {
          readonly readFile: (p: URL) => Promise<Uint8Array<ArrayBuffer>>;
        })
      : ((await import(
          /* webpackIgnore: true */ /* @vite-ignore */ "node:fs/promises"
        )) as {
          readonly readFile: (p: URL) => Promise<Uint8Array<ArrayBuffer>>;
        });
  return fs.readFile(url);
}

async function instantiateFromFetch(
  target: string | URL,
): Promise<WebAssembly.Instance> {
  const resp = await fetch(target);
  if (!resp.ok) {
    throw new MediaError(
      "MD1007_WASM_INIT_FAILED",
      "runtime",
      `Failed to fetch Wasm binary (${resp.status})`,
      false,
    );
  }
  if (typeof WebAssembly.instantiateStreaming === "function") {
    try {
      const streamed = await WebAssembly.instantiateStreaming(resp.clone(), {});
      return streamed.instance;
    } catch {
      // Fall back to buffered instantiation when Content-Type is not application/wasm.
    }
  }
  const { instance } = await WebAssembly.instantiate(
    await resp.arrayBuffer(),
    {},
  );
  return instance;
}

async function instantiateFromSource<T extends WebAssembly.Exports>(
  source: WasmSource | undefined,
  defaultRelPath: string,
): Promise<T> {
  try {
    const resolved = source ?? new URL(defaultRelPath, import.meta.url);
    if (resolved instanceof WebAssembly.Module) {
      const inst = await WebAssembly.instantiate(resolved, {});
      return inst.exports as T;
    }
    if (typeof resolved === "string") {
      if (resolved.startsWith("file://")) {
        const bytes = await readLocalWasmFile(new URL(resolved));
        const { instance } = await WebAssembly.instantiate(bytes, {});
        return instance.exports as T;
      }
      const instance = await instantiateFromFetch(resolved);
      return instance.exports as T;
    }
    if (resolved instanceof URL) {
      if (resolved.protocol === "file:") {
        const bytes = await readLocalWasmFile(resolved);
        const { instance } = await WebAssembly.instantiate(bytes, {});
        return instance.exports as T;
      }
      const instance = await instantiateFromFetch(resolved);
      return instance.exports as T;
    }
    const { instance } = await WebAssembly.instantiate(resolved, {});
    return instance.exports as T;
  } catch (err) {
    if (err instanceof MediaError) throw err;
    throw new MediaError(
      "MD1007_WASM_INIT_FAILED",
      "runtime",
      `Wasm initialization failed: ${err instanceof Error ? err.message : String(err)}`,
      false,
    );
  }
}

export async function initImageWasm(
  core?: WasmSource,
  avifEncoder?: WasmSource,
): Promise<void> {
  if (core !== undefined) {
    coreSourceOverride = core;
    coreInstancePromise = null;
  }
  if (avifEncoder !== undefined) {
    avifSourceOverride = avifEncoder;
    avifInstancePromise = null;
  }
  await getCoreInstance();
  if (avifEncoder !== undefined) {
    await getAvifInstance();
  }
}

export function setImageSvgWasmSource(source: WasmSource): void {
  svgSourceOverride = source;
  svgInstancePromise = null;
}

export async function initImageSvgWasm(source?: WasmSource): Promise<void> {
  if (source !== undefined) {
    svgSourceOverride = source;
    svgInstancePromise = null;
  }
  await getSvgInstance();
}

export function serializeWasmSource(
  source: WasmSource | undefined,
): WasmSource | undefined {
  if (source === undefined) return undefined;
  if (source instanceof URL) return source.href;
  return source;
}

export function getImageWasmSources(): {
  readonly core?: WasmSource | undefined;
  readonly avif?: WasmSource | undefined;
  readonly svg?: WasmSource | undefined;
} {
  return {
    core: serializeWasmSource(coreSourceOverride),
    avif: serializeWasmSource(avifSourceOverride),
    svg: serializeWasmSource(svgSourceOverride),
  };
}

async function getCoreInstance(): Promise<WasmImageExports> {
  if (coreInstancePromise === null) {
    coreInstancePromise = instantiateFromSource<WasmImageExports>(
      coreSourceOverride,
      "../wasm/media_image_wasm.wasm",
    ).catch((err) => {
      coreInstancePromise = null;
      throw err;
    });
  }
  return coreInstancePromise;
}

async function getAvifInstance(): Promise<WasmAvifExports> {
  if (avifInstancePromise === null) {
    avifInstancePromise = instantiateFromSource<WasmAvifExports>(
      avifSourceOverride,
      "../wasm/media_image_avif_wasm.wasm",
    ).catch((err) => {
      avifInstancePromise = null;
      throw err;
    });
  }
  return avifInstancePromise;
}

async function getSvgInstance(): Promise<WasmSvgExports> {
  if (svgInstancePromise === null) {
    svgInstancePromise = instantiateFromSource<WasmSvgExports>(
      svgSourceOverride,
      "../wasm/media_image_svg_wasm.wasm",
    ).catch((err) => {
      svgInstancePromise = null;
      throw err;
    });
  }
  return svgInstancePromise;
}

function writeToWasm(
  exports: {
    readonly memory: WebAssembly.Memory;
    readonly alloc_bytes: (len: number) => number;
  },
  view: Uint8Array,
): number {
  const ptr = exports.alloc_bytes(view.byteLength);
  if (view.byteLength > 0) {
    new Uint8Array(exports.memory.buffer, ptr, view.byteLength).set(
      view.subarray(0, view.byteLength),
    );
  }
  return ptr;
}

const LAST_OUTPUT_SHRINK_THRESHOLD = 4 * 1024 * 1024;

function readResult(exports: {
  readonly memory: WebAssembly.Memory;
  readonly result_header_ptr: () => number;
  readonly shrink_last_output?: () => void;
}): {
  readonly status: number;
  readonly outBytes: Uint8Array;
  readonly metaText: string;
} {
  const hdrPtr = exports.result_header_ptr();
  const hdr = new Uint32Array(exports.memory.buffer, hdrPtr, 5);
  const status = hdr[0] ?? 1;
  const outPtr = hdr[1] ?? 0;
  const outLen = hdr[2] ?? 0;
  const metaPtr = hdr[3] ?? 0;
  const metaLen = hdr[4] ?? 0;
  const outBytes =
    outLen > 0
      ? new Uint8Array(exports.memory.buffer, outPtr, outLen).slice()
      : new Uint8Array(0);
  const metaText =
    metaLen > 0
      ? TEXT_DECODER.decode(
          new Uint8Array(exports.memory.buffer, metaPtr, metaLen),
        )
      : "{}";
  if (outLen > LAST_OUTPUT_SHRINK_THRESHOLD) {
    exports.shrink_last_output?.();
  }
  return { status, outBytes, metaText };
}

function throwFromWasmMeta(metaText: string): never {
  let parsed: {
    readonly code?: MediaError["code"] | undefined;
    readonly domain?: MediaError["domain"] | undefined;
    readonly recoverable?: boolean | undefined;
    readonly message?: string | undefined;
    readonly details?: MediaError["details"] | undefined;
  } = {};
  try {
    parsed = JSON.parse(metaText) as typeof parsed;
  } catch {
    throw new MediaError(
      "MD1004_WASM_TRAP",
      "image",
      "Wasm image operation failed with malformed error metadata.",
      false,
    );
  }
  throw new MediaError(
    parsed.code ?? "MD1004_WASM_TRAP",
    parsed.domain ?? "image",
    parsed.message ?? "Wasm image operation failed.",
    parsed.recoverable ?? false,
    parsed.details ?? {},
  );
}

const DEFAULT_MAX_IMAGE_INPUT_BYTES = 100 * 1024 * 1024;

export async function normalizeMediaInput(
  input: MediaInput,
  limits?: MediaSafetyLimits,
): Promise<Uint8Array> {
  const maxBytes = limits?.maxInputBytes ?? DEFAULT_MAX_IMAGE_INPUT_BYTES;
  if (input instanceof Uint8Array) {
    return input.subarray(0, input.byteLength);
  }
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }
  if (typeof input.size === "number" && input.size > maxBytes) {
    throw new MediaError(
      "MD1003_INPUT_TOO_LARGE",
      "image",
      `Image input size ${input.size} exceeds maxInputBytes (${maxBytes}).`,
      false,
      { byteLength: input.size, maxBytes },
    );
  }
  return new Uint8Array(await input.arrayBuffer());
}

export async function runProbeWasm(
  bytes: Uint8Array,
  limits?: MediaSafetyLimits,
): Promise<ImageProbeResult> {
  const core = await getCoreInstance();
  const optsBytes = TEXT_ENCODER.encode(JSON.stringify(limits ?? {}));
  let inPtr = 0;
  let optsPtr = 0;
  try {
    inPtr = writeToWasm(core, bytes);
    optsPtr = writeToWasm(core, optsBytes);
    const status = core.img_probe(
      inPtr,
      bytes.byteLength,
      optsPtr,
      optsBytes.byteLength,
    );
    const res = readResult(core);
    if (status !== 0 || res.status !== 0) {
      throwFromWasmMeta(res.metaText);
    }
    return JSON.parse(res.metaText) as ImageProbeResult;
  } finally {
    if (inPtr !== 0) core.dealloc_bytes(inPtr, bytes.byteLength);
    if (optsPtr !== 0) core.dealloc_bytes(optsPtr, optsBytes.byteLength);
  }
}

export async function runTransformWasm(
  bytes: Uint8Array,
  overlayBytes: Uint8Array,
  options: ImageTransformOptions,
): Promise<ImageTransformResult> {
  const core = await getCoreInstance();
  const wasmOpts = {
    autoOrient: options.autoOrient,
    crop: options.crop,
    resize: options.resize,
    rotate: options.rotate,
    flipHorizontal: options.flipHorizontal,
    flipVertical: options.flipVertical,
    background: options.background,
    watermark: options.watermark
      ? {
          anchor: options.watermark.anchor,
          x: options.watermark.x,
          y: options.watermark.y,
          unit: options.watermark.unit,
          scale: options.watermark.scale,
          opacity: options.watermark.opacity,
          marginPx: options.watermark.marginPx,
        }
      : undefined,
    adjustments: options.adjustments,
    redactions: options.redactions,
    format: options.format,
    quality: options.quality,
    lossless: options.lossless,
    stripAll: options.metadata?.stripAll,
    preserveIcc: options.metadata?.preserveIcc,
    metadata: options.metadata,
    limits: options.limits,
  };
  const optsBytes = TEXT_ENCODER.encode(JSON.stringify(wasmOpts));
  let inPtr = 0;
  let ovPtr = 0;
  let optsPtr = 0;
  let outData: Uint8Array;
  let meta: {
    readonly format: ImageTransformResult["format"];
    readonly mimeType?: string | undefined;
    readonly width: number;
    readonly height: number;
    readonly metadataStripped?: boolean | undefined;
    readonly metadataReport?: ImageMetadataReport | undefined;
    readonly redactedRegionCount?: number | undefined;
    readonly needsAvifEncode?: boolean | undefined;
  };
  try {
    inPtr = writeToWasm(core, bytes);
    ovPtr = writeToWasm(core, overlayBytes);
    optsPtr = writeToWasm(core, optsBytes);
    const status = core.img_transform(
      inPtr,
      bytes.byteLength,
      ovPtr,
      overlayBytes.byteLength,
      optsPtr,
      optsBytes.byteLength,
    );
    const res = readResult(core);
    if (status !== 0 || res.status !== 0) {
      throwFromWasmMeta(res.metaText);
    }
    outData = res.outBytes;
    meta = JSON.parse(res.metaText) as typeof meta;
  } finally {
    if (inPtr !== 0) core.dealloc_bytes(inPtr, bytes.byteLength);
    if (ovPtr !== 0) core.dealloc_bytes(ovPtr, overlayBytes.byteLength);
    if (optsPtr !== 0) core.dealloc_bytes(optsPtr, optsBytes.byteLength);
  }

  if (meta.needsAvifEncode === true) {
    const avif = await getAvifInstance();
    const rgbaLen = outData.byteLength;
    let rgbaPtr = 0;
    try {
      rgbaPtr = writeToWasm(avif, outData);
      const avifStatus = avif.avif_encode_rgba(
        rgbaPtr,
        rgbaLen,
        meta.width,
        meta.height,
        options.quality ?? 75,
        options.lossless ? 1 : 0,
      );
      const avifRes = readResult(avif);
      if (avifStatus !== 0 || avifRes.status !== 0) {
        throwFromWasmMeta(avifRes.metaText);
      }
      outData = avifRes.outBytes;
    } finally {
      if (rgbaPtr !== 0) avif.dealloc_bytes(rgbaPtr, rgbaLen);
    }
  }

  const origLen = bytes.byteLength;
  const outLen = outData.byteLength;
  const savingsRatio =
    origLen > 0 ? Number(((origLen - outLen) / origLen).toFixed(4)) : 0;
  const compressionRatio =
    outLen > 0 ? Number((origLen / outLen).toFixed(4)) : 1;
  const report = meta.metadataReport;
  const redactedCount =
    meta.redactedRegionCount ?? options.redactions?.length ?? 0;
  const verification: ImageOperationVerification = {
    outputWidth: meta.width,
    outputHeight: meta.height,
    inputByteLength: origLen,
    outputByteLength: outLen,
    compressionRatio,
    metadataStripped: report?.metadataStripped ?? meta.metadataStripped ?? true,
    gpsStripped: report?.gpsStripped ?? true,
    retainedMetadataFields: report?.retainedFields ?? [],
    redactedRegionCount: redactedCount,
    redactionVerified:
      redactedCount === 0 ||
      ((report?.gpsStripped ?? true) &&
        (report?.ifd1ThumbnailStripped ?? true)),
    outputFormat: meta.format,
  };

  return {
    data: outData,
    format: meta.format,
    mimeType:
      meta.mimeType ??
      (meta.format === "avif" ? "image/avif" : `image/${meta.format}`),
    width: meta.width,
    height: meta.height,
    byteLength: outLen,
    originalByteLength: origLen,
    savingsRatio,
    metadataReport: report,
    verification,
  };
}

export async function runDecodeRgbaWasm(
  bytes: Uint8Array,
  options?: {
    readonly maxLongEdge?: number | undefined;
    readonly autoOrient?: boolean | undefined;
    readonly limits?: MediaSafetyLimits | undefined;
  },
): Promise<RawRgbaResult> {
  const core = await getCoreInstance();
  const optsBytes = TEXT_ENCODER.encode(JSON.stringify(options ?? {}));
  let inPtr = 0;
  let optsPtr = 0;
  try {
    inPtr = writeToWasm(core, bytes);
    optsPtr = writeToWasm(core, optsBytes);
    const status = core.img_decode_rgba(
      inPtr,
      bytes.byteLength,
      optsPtr,
      optsBytes.byteLength,
    );
    const res = readResult(core);
    if (status !== 0 || res.status !== 0) {
      throwFromWasmMeta(res.metaText);
    }
    const meta = JSON.parse(res.metaText) as {
      readonly width: number;
      readonly height: number;
    };
    const rgba = new Uint8ClampedArray(
      res.outBytes.buffer,
      res.outBytes.byteOffset,
      res.outBytes.byteLength,
    );
    return { rgba, width: meta.width, height: meta.height };
  } finally {
    if (inPtr !== 0) core.dealloc_bytes(inPtr, bytes.byteLength);
    if (optsPtr !== 0) core.dealloc_bytes(optsPtr, optsBytes.byteLength);
  }
}

export async function runRedactImageWasm(
  bytes: Uint8Array,
  regions: readonly ImageRedactionRegion[],
  options?: RedactImageOptions,
): Promise<RedactImageResult> {
  const core = await getCoreInstance();
  const optsBytes = TEXT_ENCODER.encode(
    JSON.stringify({
      regions,
      format: options?.format,
      quality: options?.quality,
      autoOrient: options?.autoOrient,
      limits: options?.limits,
    }),
  );
  let inPtr = 0;
  let optsPtr = 0;
  try {
    inPtr = writeToWasm(core, bytes);
    optsPtr = writeToWasm(core, optsBytes);
    const status = core.img_redact(
      inPtr,
      bytes.byteLength,
      optsPtr,
      optsBytes.byteLength,
    );
    const res = readResult(core);
    if (status !== 0 || res.status !== 0) {
      throwFromWasmMeta(res.metaText);
    }
    const meta = JSON.parse(res.metaText) as {
      readonly format: ImageTransformResult["format"];
      readonly mimeType: string;
      readonly width: number;
      readonly height: number;
      readonly byteLength: number;
      readonly redactedCount: number;
    };
    const origLen = bytes.byteLength;
    const outLen = res.outBytes.byteLength;
    const compressionRatio =
      outLen > 0 ? Number((origLen / outLen).toFixed(4)) : 1;
    return {
      data: res.outBytes,
      format: meta.format,
      mimeType: meta.mimeType,
      width: meta.width,
      height: meta.height,
      byteLength: outLen,
      originalByteLength: origLen,
      savingsRatio:
        origLen > 0 ? Number(((origLen - outLen) / origLen).toFixed(4)) : 0,
      metadataStripped: true,
      redactedCount: meta.redactedCount,
      verification: {
        outputWidth: meta.width,
        outputHeight: meta.height,
        inputByteLength: origLen,
        outputByteLength: outLen,
        compressionRatio,
        metadataStripped: true,
        gpsStripped: true,
        retainedMetadataFields: [],
        redactedRegionCount: meta.redactedCount,
        redactionVerified: true,
        outputFormat: meta.format,
      },
    };
  } finally {
    if (inPtr !== 0) core.dealloc_bytes(inPtr, bytes.byteLength);
    if (optsPtr !== 0) core.dealloc_bytes(optsPtr, optsBytes.byteLength);
  }
}

export async function runCompositeGridWasm(
  images: readonly Uint8Array[],
  options?: CompositeGridOptions,
): Promise<CompositeGridResult> {
  const core = await getCoreInstance();
  const totalLen = 4 + images.reduce((acc, img) => acc + 4 + img.byteLength, 0);
  const packed = new Uint8Array(totalLen);
  const view = new DataView(packed.buffer);
  view.setUint32(0, images.length, true);
  let pos = 4;
  for (const img of images) {
    view.setUint32(pos, img.byteLength, true);
    pos += 4;
    packed.set(img, pos);
    pos += img.byteLength;
  }
  const optsBytes = TEXT_ENCODER.encode(
    JSON.stringify({
      columns: options?.columns,
      gapPx: options?.gapPx,
      tileWidthPx: options?.tileWidthPx,
      tileHeightPx: options?.tileHeightPx,
      background: options?.background,
      format: options?.format,
      quality: options?.quality,
      limits: options?.limits,
    }),
  );
  let inPtr = 0;
  let optsPtr = 0;
  try {
    inPtr = writeToWasm(core, packed);
    optsPtr = writeToWasm(core, optsBytes);
    const status = core.img_composite_grid(
      inPtr,
      packed.byteLength,
      optsPtr,
      optsBytes.byteLength,
    );
    const res = readResult(core);
    if (status !== 0 || res.status !== 0) {
      throwFromWasmMeta(res.metaText);
    }
    const meta = JSON.parse(res.metaText) as {
      readonly format: ImageTransformResult["format"];
      readonly mimeType: string;
      readonly width: number;
      readonly height: number;
      readonly byteLength: number;
      readonly tileCount: number;
      readonly tiles: readonly GridTilePlacement[];
    };
    return {
      data: res.outBytes,
      format: meta.format,
      mimeType: meta.mimeType,
      width: meta.width,
      height: meta.height,
      byteLength: res.outBytes.byteLength,
      tileCount: meta.tileCount,
      tiles: meta.tiles,
    };
  } finally {
    if (inPtr !== 0) core.dealloc_bytes(inPtr, packed.byteLength);
    if (optsPtr !== 0) core.dealloc_bytes(optsPtr, optsBytes.byteLength);
  }
}

export async function runAnalyzeWasm(
  bytes: Uint8Array,
  options?: ImageAnalysisOptions,
): Promise<ImageAnalysisResult> {
  const core = await getCoreInstance();
  const optsBytes = TEXT_ENCODER.encode(
    JSON.stringify({
      paletteMaxColors: options?.paletteMaxColors,
      placeholderKind: options?.placeholderKind,
      fingerprints: options?.fingerprints,
      limits: options?.limits,
    }),
  );
  let inPtr = 0;
  let optsPtr = 0;
  try {
    inPtr = writeToWasm(core, bytes);
    optsPtr = writeToWasm(core, optsBytes);
    const status = core.img_analyze(
      inPtr,
      bytes.byteLength,
      optsPtr,
      optsBytes.byteLength,
    );
    const res = readResult(core);
    if (status !== 0 || res.status !== 0) {
      throwFromWasmMeta(res.metaText);
    }
    const parsed = JSON.parse(res.metaText) as {
      readonly width: number;
      readonly height: number;
      readonly aspectRatio: number;
      readonly palette: ImageAnalysisResult["palette"];
      readonly placeholder: {
        readonly kind: "thumbhash" | "lqip";
        readonly thumbhashBase64?: string | undefined;
        readonly data?: readonly number[] | undefined;
        readonly mimeType?: "image/webp" | undefined;
        readonly width: number;
        readonly height: number;
      };
      readonly fingerprints: ImageAnalysisResult["fingerprints"];
    };
    return {
      width: parsed.width,
      height: parsed.height,
      aspectRatio: parsed.aspectRatio,
      palette: parsed.palette,
      placeholder: {
        kind: parsed.placeholder.kind,
        thumbhashBase64: parsed.placeholder.thumbhashBase64,
        data: parsed.placeholder.data
          ? Uint8Array.from(parsed.placeholder.data)
          : undefined,
        mimeType: parsed.placeholder.mimeType,
        width: parsed.placeholder.width,
        height: parsed.placeholder.height,
      },
      fingerprints: parsed.fingerprints,
    };
  } finally {
    if (inPtr !== 0) core.dealloc_bytes(inPtr, bytes.byteLength);
    if (optsPtr !== 0) core.dealloc_bytes(optsPtr, optsBytes.byteLength);
  }
}

export async function runRasterizeSvgWasm(
  bytes: Uint8Array,
  options?: SvgRasterizeOptions,
): Promise<ImageTransformResult> {
  const svg = await getSvgInstance();
  const optsBytes = TEXT_ENCODER.encode(
    JSON.stringify({
      width: options?.width,
      height: options?.height,
      scale: options?.scale,
      background: options?.background,
      format: options?.format,
      quality: options?.quality,
      limits: options?.limits,
    }),
  );
  let inPtr = 0;
  let optsPtr = 0;
  try {
    inPtr = writeToWasm(svg, bytes);
    optsPtr = writeToWasm(svg, optsBytes);
    const status = svg.img_rasterize_svg(
      inPtr,
      bytes.byteLength,
      optsPtr,
      optsBytes.byteLength,
    );
    const res = readResult(svg);
    if (status !== 0 || res.status !== 0) {
      throwFromWasmMeta(res.metaText);
    }
    const meta = JSON.parse(res.metaText) as {
      readonly format: ImageTransformResult["format"];
      readonly mimeType: string;
      readonly width: number;
      readonly height: number;
    };
    const origLen = bytes.byteLength;
    const outLen = res.outBytes.byteLength;
    const compressionRatio =
      outLen > 0 ? Number((origLen / outLen).toFixed(4)) : 1;
    return {
      data: res.outBytes,
      format: meta.format,
      mimeType: meta.mimeType,
      width: meta.width,
      height: meta.height,
      byteLength: outLen,
      originalByteLength: origLen,
      savingsRatio:
        origLen > 0 ? Number(((origLen - outLen) / origLen).toFixed(4)) : 0,
      verification: {
        outputWidth: meta.width,
        outputHeight: meta.height,
        inputByteLength: origLen,
        outputByteLength: outLen,
        compressionRatio,
        metadataStripped: true,
        gpsStripped: true,
        retainedMetadataFields: [],
        redactedRegionCount: 0,
        redactionVerified: true,
        outputFormat: meta.format,
      },
    };
  } finally {
    if (inPtr !== 0) svg.dealloc_bytes(inPtr, bytes.byteLength);
    if (optsPtr !== 0) svg.dealloc_bytes(optsPtr, optsBytes.byteLength);
  }
}

export async function runCompressWasm(
  bytes: Uint8Array,
  options: CompressImageOptions = {},
): Promise<ImageCompressResult> {
  const core = await getCoreInstance();
  const wasmOpts = {
    preset: options.preset,
    maxWidth: options.maxWidth,
    maxHeight: options.maxHeight,
    quality: options.quality,
    format: options.format,
    maxBytes: options.maxBytes,
    keepOriginalIfSmaller: options.keepOriginalIfSmaller,
    stripAll: options.stripMetadata,
    limits: options.limits,
  };
  const optsBytes = TEXT_ENCODER.encode(JSON.stringify(wasmOpts));
  let inPtr = 0;
  let optsPtr = 0;
  try {
    inPtr = writeToWasm(core, bytes);
    optsPtr = writeToWasm(core, optsBytes);
    const status = core.img_compress(
      inPtr,
      bytes.byteLength,
      optsPtr,
      optsBytes.byteLength,
    );
    const res = readResult(core);
    if (status !== 0 || res.status !== 0) {
      throwFromWasmMeta(res.metaText);
    }
    const meta = JSON.parse(res.metaText) as {
      readonly originalWidth: number;
      readonly originalHeight: number;
      readonly targetWidth: number;
      readonly targetHeight: number;
      readonly originalBytes: number;
      readonly outputBytes: number;
      readonly mimeType: string;
      readonly format: ImageCompressResult["format"];
      readonly status: ImageCompressResult["status"];
      readonly upscalePrevented: boolean;
      readonly metadataStripped?: boolean | undefined;
    };
    const out = res.outBytes;
    const origBytes = meta.originalBytes || bytes.byteLength;
    const outBytes = out.byteLength;
    return {
      data: out,
      bytes: out,
      format: meta.format,
      mimeType: meta.mimeType,
      width: meta.targetWidth,
      height: meta.targetHeight,
      originalWidth: meta.originalWidth,
      originalHeight: meta.originalHeight,
      originalBytes: origBytes,
      outputBytes: outBytes,
      byteLength: outBytes,
      compressionRatio: origBytes > 0 ? outBytes / origBytes : 1,
      metadataStripped: meta.metadataStripped ?? false,
      status: meta.status,
      upscalePrevented: meta.upscalePrevented,
    };
  } finally {
    if (inPtr !== 0) core.dealloc_bytes(inPtr, bytes.byteLength);
    if (optsPtr !== 0) core.dealloc_bytes(optsPtr, optsBytes.byteLength);
  }
}

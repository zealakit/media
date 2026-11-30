import { tryBrowserHeicToPng } from "./heic-fallback.js";
import { MediaError } from "./types.js";
import type {
  CompositeGridOptions,
  CompositeGridResult,
  CropRect,
  FingerprintComparison,
  ImageAnalysisOptions,
  ImageAnalysisResult,
  ImageCapabilities,
  ImageCodecAdapter,
  ImageFingerprints,
  ImageFormat,
  ImageProbeResult,
  ImageRedactionRegion,
  ImageTransformOptions,
  ImageTransformResult,
  MediaCallOptions,
  MediaInput,
  OptimizeForAiOptions,
  OptimizeForAiResult,
  RawRgbaResult,
  RedactImageOptions,
  RedactImageResult,
  ResizeOptions,
  SvgRasterizeOptions,
  WatermarkOptions,
} from "./types.js";
import {
  initImageSvgWasm,
  initImageWasm,
  normalizeMediaInput,
} from "./wasm-bridge.js";
import {
  configureImageRuntime,
  dispatchImageJob,
  disposeImageWorkers,
} from "./worker-pool.js";

export {
  initImageWasm,
  initImageSvgWasm,
  configureImageRuntime,
  disposeImageWorkers,
};

function toTransferableBytes(
  view: Uint8Array,
  transferInput: boolean,
): { readonly bytes: Uint8Array; readonly transfer: readonly Transferable[] } {
  if (
    transferInput &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength &&
    view.buffer instanceof ArrayBuffer
  ) {
    return { bytes: view, transfer: [view.buffer] };
  }
  const copy = view.subarray(0, view.byteLength);
  if (transferInput) {
    const owned = new Uint8Array(copy.byteLength);
    owned.set(copy);
    return { bytes: owned, transfer: [owned.buffer] };
  }
  return { bytes: copy, transfer: [] };
}

export async function probeImage(
  input: MediaInput,
  options?: MediaCallOptions,
): Promise<ImageProbeResult> {
  const raw = await normalizeMediaInput(input);
  const { bytes, transfer } = toTransferableBytes(
    raw,
    options?.transferInput ?? false,
  );
  return dispatchImageJob<ImageProbeResult>(
    (jobId) => ({
      type: "probe",
      jobId,
      bytes,
      limits: options?.limits,
    }),
    {
      worker: options?.worker,
      signal: options?.signal,
      transfer,
      onProgress: options?.onProgress,
      timeoutMs: options?.timeoutMs,
    },
  );
}

export async function transformImage(
  input: MediaInput,
  options: ImageTransformOptions,
): Promise<ImageTransformResult> {
  let raw = await normalizeMediaInput(input);
  const overlayRaw = options.watermark
    ? await normalizeMediaInput(options.watermark.overlay)
    : new Uint8Array(0);

  const runOnce = async (
    sourceBytes: Uint8Array,
  ): Promise<ImageTransformResult> => {
    const { bytes, transfer } = toTransferableBytes(
      sourceBytes,
      options.transferInput ?? false,
    );
    const { bytes: ovBytes, transfer: ovTransfer } = toTransferableBytes(
      overlayRaw,
      false,
    );
    const serializableOpts: ImageTransformOptions = {
      autoOrient: options.autoOrient,
      crop: options.crop,
      resize: options.resize,
      rotate: options.rotate,
      flipHorizontal: options.flipHorizontal,
      flipVertical: options.flipVertical,
      background: options.background,
      watermark: options.watermark
        ? {
            overlay: new Uint8Array(0),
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
      metadata: options.metadata,
      limits: options.limits,
    };
    return dispatchImageJob<ImageTransformResult>(
      (jobId) => ({
        type: "transform",
        jobId,
        bytes,
        overlayBytes: ovBytes,
        options: serializableOpts,
      }),
      {
        worker: options.worker,
        signal: options.signal,
        transfer: [...transfer, ...ovTransfer],
        onProgress: options.onProgress,
        timeoutMs: options.timeoutMs,
      },
    );
  };

  try {
    return await runOnce(raw);
  } catch (err) {
    if (
      err instanceof MediaError &&
      err.code === "MD2003_HEIC_UNSUPPORTED" &&
      options.allowBrowserDecodeFallback === true
    ) {
      raw = await tryBrowserHeicToPng(raw);
      return await runOnce(raw);
    }
    throw err;
  }
}

export async function resizeImage(
  input: MediaInput,
  options: ResizeOptions &
    MediaCallOptions & {
      readonly format?: ImageFormat | undefined;
      readonly quality?: number | undefined;
    },
): Promise<ImageTransformResult> {
  return transformImage(input, {
    resize: {
      width: options.width,
      height: options.height,
      fit: options.fit,
      filter: options.filter,
      withoutEnlargement: options.withoutEnlargement,
    },
    format: options.format,
    quality: options.quality,
    signal: options.signal,
    worker: options.worker,
    transferInput: options.transferInput,
    limits: options.limits,
  });
}

export async function cropImage(
  input: MediaInput,
  crop: CropRect,
  options?: MediaCallOptions & {
    readonly format?: ImageFormat | undefined;
    readonly quality?: number | undefined;
  },
): Promise<ImageTransformResult> {
  return transformImage(input, {
    crop,
    format: options?.format,
    quality: options?.quality,
    signal: options?.signal,
    worker: options?.worker,
    transferInput: options?.transferInput,
    limits: options?.limits,
  });
}

export async function rotateImage(
  input: MediaInput,
  degrees: number,
  options?: MediaCallOptions & {
    readonly format?: ImageFormat | undefined;
    readonly quality?: number | undefined;
  },
): Promise<ImageTransformResult> {
  return transformImage(input, {
    rotate: degrees,
    format: options?.format,
    quality: options?.quality,
    signal: options?.signal,
    worker: options?.worker,
    transferInput: options?.transferInput,
    limits: options?.limits,
  });
}

export async function flipImage(
  input: MediaInput,
  direction: {
    readonly horizontal?: boolean | undefined;
    readonly vertical?: boolean | undefined;
  },
  options?: MediaCallOptions & {
    readonly format?: ImageFormat | undefined;
    readonly quality?: number | undefined;
  },
): Promise<ImageTransformResult> {
  return transformImage(input, {
    flipHorizontal: direction.horizontal,
    flipVertical: direction.vertical,
    format: options?.format,
    quality: options?.quality,
    signal: options?.signal,
    worker: options?.worker,
    transferInput: options?.transferInput,
    limits: options?.limits,
  });
}

export async function convertImage(
  input: MediaInput,
  format: ImageFormat,
  options?: MediaCallOptions & {
    readonly quality?: number | undefined;
    readonly lossless?: boolean | undefined;
  },
): Promise<ImageTransformResult> {
  return transformImage(input, {
    format,
    quality: options?.quality,
    lossless: options?.lossless,
    signal: options?.signal,
    worker: options?.worker,
    transferInput: options?.transferInput,
    limits: options?.limits,
  });
}

export async function compressImage(
  input: MediaInput,
  options?: MediaCallOptions & {
    readonly format?: ImageFormat | undefined;
    readonly quality?: number | undefined;
  },
): Promise<ImageTransformResult> {
  return transformImage(input, {
    format: options?.format,
    quality: options?.quality ?? 78,
    signal: options?.signal,
    worker: options?.worker,
    transferInput: options?.transferInput,
    limits: options?.limits,
  });
}

export async function stripImageMetadata(
  input: MediaInput,
  options?: MediaCallOptions & {
    readonly preserveIcc?: boolean | undefined;
    readonly format?: ImageFormat | undefined;
  },
): Promise<ImageTransformResult> {
  return transformImage(input, {
    format: options?.format,
    metadata: {
      stripAll: true,
      preserveIcc: options?.preserveIcc ?? true,
    },
    signal: options?.signal,
    worker: options?.worker,
    transferInput: options?.transferInput,
    limits: options?.limits,
  });
}

export async function compositeWatermark(
  input: MediaInput,
  watermark: WatermarkOptions,
  options?: MediaCallOptions & {
    readonly format?: ImageFormat | undefined;
    readonly quality?: number | undefined;
  },
): Promise<ImageTransformResult> {
  return transformImage(input, {
    watermark,
    format: options?.format,
    quality: options?.quality,
    signal: options?.signal,
    worker: options?.worker,
    transferInput: options?.transferInput,
    limits: options?.limits,
  });
}

export async function optimizeImageForAi(
  input: MediaInput,
  options?: OptimizeForAiOptions,
): Promise<OptimizeForAiResult> {
  const preset = options?.preset ?? "vision-high";
  const presetDefaults =
    preset === "vision-low"
      ? { maxLongEdge: 512, maxBytes: 65_536 }
      : preset === "ocr-document"
        ? { maxLongEdge: 2560, maxBytes: 1_048_576 }
        : { maxLongEdge: 2048, maxBytes: 524_288 };

  const targetMaxBytes = options?.maxBytes ?? presetDefaults.maxBytes;
  const minQuality = Math.max(1, Math.min(92, options?.minQuality ?? 45));
  const formats = options?.preferredFormats ?? ["webp", "jpeg"];
  const raw = await normalizeMediaInput(input);
  const probe = await probeImage(raw, {
    signal: options?.signal,
    worker: options?.worker,
    limits: options?.limits,
  });

  let longEdge = Math.min(
    Math.max(probe.displayWidth, probe.displayHeight),
    options?.maxLongEdge ?? presetDefaults.maxLongEdge,
  );
  const align = options?.alignMultiple ?? 1;
  if (align > 1) {
    longEdge = Math.max(align, Math.floor(longEdge / align) * align);
  }

  let scaleFactor = 1.0;
  for (let pass = 0; pass < 4; pass += 1) {
    const passEdge = Math.max(
      16,
      align > 1
        ? Math.floor((longEdge * scaleFactor) / align) * align
        : Math.round(longEdge * scaleFactor),
    );
    for (const fmt of formats) {
      let lo = minQuality;
      let hi = 92;
      let best: {
        readonly res: ImageTransformResult;
        readonly q: number;
      } | null = null;
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        const res = await transformImage(raw, {
          resize: {
            width: passEdge,
            height: passEdge,
            fit: "inside",
            withoutEnlargement: true,
          },
          format: fmt,
          quality: mid,
          metadata: { stripAll: true, preserveIcc: false },
          signal: options?.signal,
          worker: options?.worker,
          limits: options?.limits,
        });
        if (res.byteLength <= targetMaxBytes) {
          best = { res, q: mid };
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (best) {
        return {
          ...best.res,
          metadataStripped: true,
          scaleApplied: scaleFactor,
          qualityUsed: best.q,
        };
      }
    }
    scaleFactor *= 0.85;
  }

  throw new MediaError(
    "MD2006_TARGET_SIZE_UNREACHABLE",
    "image",
    `Unable to optimize image under ${targetMaxBytes} bytes.`,
    true,
    { maxBytes: targetMaxBytes },
  );
}

export async function decodeImageToRgba(
  input: MediaInput,
  options?: MediaCallOptions & {
    readonly maxLongEdge?: number | undefined;
    readonly autoOrient?: boolean | undefined;
  },
): Promise<RawRgbaResult> {
  const raw = await normalizeMediaInput(input);
  const { bytes, transfer } = toTransferableBytes(
    raw,
    options?.transferInput ?? false,
  );
  return dispatchImageJob<RawRgbaResult>(
    (jobId) => ({
      type: "decodeRgba",
      jobId,
      bytes,
      options: {
        maxLongEdge: options?.maxLongEdge,
        autoOrient: options?.autoOrient,
        limits: options?.limits,
      },
    }),
    {
      worker: options?.worker,
      signal: options?.signal,
      transfer,
      onProgress: options?.onProgress,
      timeoutMs: options?.timeoutMs,
    },
  );
}

export async function probeImageStream(
  stream: ReadableStream<Uint8Array>,
  options?: MediaCallOptions & { readonly maxPrefixBytes?: number | undefined },
): Promise<ImageProbeResult> {
  const cap = options?.maxPrefixBytes ?? 262_144;
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < cap) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value && value.byteLength > 0) {
        const take = Math.min(value.byteLength, cap - total);
        chunks.push(
          take === value.byteLength ? value : value.subarray(0, take),
        );
        total += take;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return probeImage(merged, options);
}

export async function redactImageRegions(
  input: MediaInput,
  regions: readonly ImageRedactionRegion[],
  options?: RedactImageOptions,
): Promise<RedactImageResult> {
  const raw = await normalizeMediaInput(input);
  const { bytes, transfer } = toTransferableBytes(
    raw,
    options?.transferInput ?? false,
  );
  return dispatchImageJob<RedactImageResult>(
    (jobId) => ({
      type: "redact",
      jobId,
      bytes,
      regions,
      options: {
        format: options?.format,
        quality: options?.quality,
        autoOrient: options?.autoOrient,
        limits: options?.limits,
      },
    }),
    {
      worker: options?.worker,
      signal: options?.signal,
      transfer,
      onProgress: options?.onProgress,
      timeoutMs: options?.timeoutMs,
    },
  );
}

export async function compositeImageGrid(
  inputs: readonly MediaInput[],
  options?: CompositeGridOptions,
): Promise<CompositeGridResult> {
  const images = await Promise.all(inputs.map((i) => normalizeMediaInput(i)));
  return dispatchImageJob<CompositeGridResult>(
    (jobId) => ({
      type: "compositeGrid",
      jobId,
      images,
      options: {
        columns: options?.columns,
        gapPx: options?.gapPx,
        tileWidthPx: options?.tileWidthPx,
        tileHeightPx: options?.tileHeightPx,
        background: options?.background,
        format: options?.format,
        quality: options?.quality,
        limits: options?.limits,
      },
    }),
    {
      worker: options?.worker,
      signal: options?.signal,
      onProgress: options?.onProgress,
      timeoutMs: options?.timeoutMs,
    },
  );
}

let customCodecAdapter: ImageCodecAdapter | null = null;

export function registerImageCodecAdapter(
  adapter: ImageCodecAdapter | null,
): void {
  customCodecAdapter = adapter;
}

export function getImageCapabilities(): ImageCapabilities {
  const baseFormats: ImageFormat[] = ["webp", "jpeg", "png", "avif"];
  return {
    formats: baseFormats,
    svgSidecarAvailable: true,
    hasCustomCodecAdapter: customCodecAdapter !== null,
  };
}

export async function analyzeImage(
  input: MediaInput,
  options?: ImageAnalysisOptions,
): Promise<ImageAnalysisResult> {
  const raw = await normalizeMediaInput(input);
  const { bytes, transfer } = toTransferableBytes(
    raw,
    options?.transferInput ?? false,
  );
  return dispatchImageJob<ImageAnalysisResult>(
    (jobId) => ({
      type: "analyze",
      jobId,
      bytes,
      options: {
        paletteMaxColors: options?.paletteMaxColors,
        placeholderKind: options?.placeholderKind,
        fingerprints: options?.fingerprints,
        limits: options?.limits,
      },
    }),
    {
      worker: options?.worker,
      signal: options?.signal,
      transfer,
      onProgress: options?.onProgress,
      timeoutMs: options?.timeoutMs,
    },
  );
}

const HEX64_RE = /^[0-9a-fA-F]{1,16}$/;

function hammingDistanceHex64(a: string, b: string): number {
  if (!HEX64_RE.test(a) || !HEX64_RE.test(b)) {
    throw new MediaError(
      "MD1006_INVALID_TOOL_ARGS",
      "image",
      "Fingerprints must be 1..16 character hexadecimal strings.",
      true,
    );
  }
  const na = BigInt(`0x${a.padStart(16, "0")}`);
  const nb = BigInt(`0x${b.padStart(16, "0")}`);
  let x = na ^ nb;
  let count = 0;
  while (x !== 0n) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

export function compareImageFingerprints(
  a: ImageFingerprints,
  b: ImageFingerprints,
): FingerprintComparison {
  const dhashDistance = hammingDistanceHex64(a.dhash64, b.dhash64);
  const phashDistance = hammingDistanceHex64(a.phash64, b.phash64);
  const similarity = Number(
    (1 - (dhashDistance + phashDistance) / 128).toFixed(4),
  );
  return {
    dhashDistance,
    phashDistance,
    similarity,
  };
}

export async function rasterizeVector(
  input: MediaInput,
  options?: SvgRasterizeOptions,
): Promise<ImageTransformResult> {
  const raw = await normalizeMediaInput(input);
  const { bytes, transfer } = toTransferableBytes(
    raw,
    options?.transferInput ?? false,
  );
  return dispatchImageJob<ImageTransformResult>(
    (jobId) => ({
      type: "rasterizeVector",
      jobId,
      bytes,
      options: {
        width: options?.width,
        height: options?.height,
        scale: options?.scale,
        background: options?.background,
        format: options?.format,
        quality: options?.quality,
      },
    }),
    {
      worker: options?.worker,
      signal: options?.signal,
      transfer,
      onProgress: options?.onProgress,
      timeoutMs: options?.timeoutMs,
    },
  );
}

import { MediaError } from "../types.js";
import type {
  CompositeGridOptions,
  CompressImageOptions,
  ImageAnalysisOptions,
  ImageRedactionRegion,
  ImageTransformOptions,
  MediaSafetyLimits,
  RedactImageOptions,
  SvgRasterizeOptions,
  WasmSource,
} from "../types.js";
import {
  initImageSvgWasm,
  initImageWasm,
  runAnalyzeWasm,
  runCompositeGridWasm,
  runCompressWasm,
  runDecodeRgbaWasm,
  runProbeWasm,
  runRasterizeSvgWasm,
  runRedactImageWasm,
  runTransformWasm,
  setImageSvgWasmSource,
} from "../wasm-bridge.js";

export type ImageWorkerRequest =
  | {
      readonly type: "probe";
      readonly jobId: number;
      readonly bytes: Uint8Array;
      readonly limits?: MediaSafetyLimits | undefined;
    }
  | {
      readonly type: "transform";
      readonly jobId: number;
      readonly bytes: Uint8Array;
      readonly overlayBytes: Uint8Array;
      readonly options: ImageTransformOptions;
    }
  | {
      readonly type: "compress";
      readonly jobId: number;
      readonly bytes: Uint8Array;
      readonly options: CompressImageOptions;
    }
  | {
      readonly type: "decodeRgba";
      readonly jobId: number;
      readonly bytes: Uint8Array;
      readonly options?:
        | {
            readonly maxLongEdge?: number | undefined;
            readonly autoOrient?: boolean | undefined;
            readonly limits?: MediaSafetyLimits | undefined;
          }
        | undefined;
    }
  | {
      readonly type: "redact";
      readonly jobId: number;
      readonly bytes: Uint8Array;
      readonly regions: readonly ImageRedactionRegion[];
      readonly options?: RedactImageOptions | undefined;
    }
  | {
      readonly type: "compositeGrid";
      readonly jobId: number;
      readonly images: readonly Uint8Array[];
      readonly options?: CompositeGridOptions | undefined;
    }
  | {
      readonly type: "analyze";
      readonly jobId: number;
      readonly bytes: Uint8Array;
      readonly options?: ImageAnalysisOptions | undefined;
    }
  | {
      readonly type: "rasterizeVector";
      readonly jobId: number;
      readonly bytes: Uint8Array;
      readonly options?: SvgRasterizeOptions | undefined;
    }
  | {
      readonly type: "init";
      readonly jobId: number;
      readonly core?: WasmSource | undefined;
      readonly avif?: WasmSource | undefined;
      readonly svg?: WasmSource | undefined;
      readonly coreBytes?: Uint8Array | undefined;
      readonly avifBytes?: Uint8Array | undefined;
    }
  | {
      readonly type: "cancel";
      readonly jobId: number;
    };

export type ImageWorkerResponse =
  | {
      readonly type: "result";
      readonly jobId: number;
      readonly data: unknown;
      readonly transfer: readonly ArrayBuffer[];
    }
  | {
      readonly type: "error";
      readonly jobId: number;
      readonly error: {
        readonly code: MediaError["code"];
        readonly domain: MediaError["domain"];
        readonly message: string;
        readonly recoverable: boolean;
        readonly details: MediaError["details"];
      };
    };

const cancelledJobs = new Set<number>();

function transferableFor(buf: Uint8Array): ArrayBuffer[] {
  return buf.byteOffset === 0 &&
    buf.byteLength === buf.buffer.byteLength &&
    buf.buffer instanceof ArrayBuffer
    ? [buf.buffer]
    : [];
}

export async function handleImageWorkerRequest(
  req: ImageWorkerRequest,
): Promise<ImageWorkerResponse | null> {
  if (req.type === "cancel") {
    cancelledJobs.add(req.jobId);
    return null;
  }
  if (cancelledJobs.has(req.jobId)) {
    cancelledJobs.delete(req.jobId);
    return {
      type: "error",
      jobId: req.jobId,
      error: {
        code: "MD1005_ABORTED",
        domain: "runtime",
        message: "Image job aborted.",
        recoverable: true,
        details: {},
      },
    };
  }
  try {
    if (req.type === "init") {
      const coreSrc = req.core ?? req.coreBytes;
      const avifSrc = req.avif ?? req.avifBytes;
      if (req.svg !== undefined) {
        setImageSvgWasmSource(req.svg);
      }
      if (coreSrc !== undefined || avifSrc !== undefined) {
        await initImageWasm(coreSrc, avifSrc);
      }
      if (req.svg !== undefined) {
        await initImageSvgWasm();
      }
      return { type: "result", jobId: req.jobId, data: true, transfer: [] };
    }
    if (req.type === "probe") {
      const data = await runProbeWasm(req.bytes, req.limits);
      return { type: "result", jobId: req.jobId, data, transfer: [] };
    }
    if (req.type === "transform") {
      const result = await runTransformWasm(
        req.bytes,
        req.overlayBytes,
        req.options,
      );
      const transfer =
        result.data.byteOffset === 0 &&
        result.data.byteLength === result.data.buffer.byteLength &&
        result.data.buffer instanceof ArrayBuffer
          ? [result.data.buffer]
          : [];
      return { type: "result", jobId: req.jobId, data: result, transfer };
    }
    if (req.type === "redact") {
      const result = await runRedactImageWasm(
        req.bytes,
        req.regions,
        req.options,
      );
      return {
        type: "result",
        jobId: req.jobId,
        data: result,
        transfer: transferableFor(result.data),
      };
    }
    if (req.type === "compositeGrid") {
      const result = await runCompositeGridWasm(req.images, req.options);
      return {
        type: "result",
        jobId: req.jobId,
        data: result,
        transfer: transferableFor(result.data),
      };
    }
    if (req.type === "analyze") {
      const result = await runAnalyzeWasm(req.bytes, req.options);
      return { type: "result", jobId: req.jobId, data: result, transfer: [] };
    }
    if (req.type === "compress") {
      const result = await runCompressWasm(req.bytes, req.options);
      return {
        type: "result",
        jobId: req.jobId,
        data: result,
        transfer: transferableFor(result.data),
      };
    }
    if (req.type === "rasterizeVector") {
      const result = await runRasterizeSvgWasm(req.bytes, req.options);
      return {
        type: "result",
        jobId: req.jobId,
        data: result,
        transfer: transferableFor(result.data),
      };
    }
    const rgbaRes = await runDecodeRgbaWasm(req.bytes, req.options);
    const transfer =
      rgbaRes.rgba.byteOffset === 0 &&
      rgbaRes.rgba.byteLength === rgbaRes.rgba.buffer.byteLength &&
      rgbaRes.rgba.buffer instanceof ArrayBuffer
        ? [rgbaRes.rgba.buffer]
        : [];
    return { type: "result", jobId: req.jobId, data: rgbaRes, transfer };
  } catch (err) {
    if (err instanceof MediaError) {
      return {
        type: "error",
        jobId: req.jobId,
        error: {
          code: err.code,
          domain: err.domain,
          message: err.message,
          recoverable: err.recoverable,
          details: err.details,
        },
      };
    }
    return {
      type: "error",
      jobId: req.jobId,
      error: {
        code: "MD1004_WASM_TRAP",
        domain: "runtime",
        message: err instanceof Error ? err.message : String(err),
        recoverable: false,
        details: {},
      },
    };
  }
}

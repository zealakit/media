import {
  MediaError,
  type FrameQualityFilter,
  type FrameQualityMetrics,
  type MediaDomain,
  type MediaErrorCode,
  type MediaInput,
  type MediaSafetyLimits,
  type SubtitleCue,
  type SubtitleValidationOptions,
  type SubtitleValidationResult,
  type VideoCompressionPlan,
  type VideoContactSheetResult,
  type VideoProbeResult,
  type WasmSource,
} from "./types.js";

const DEFAULT_MAX_UINT8_BYTES = 268_435_456; // 256 MB
const DEFAULT_MAX_BLOB_BYTES = 2_147_483_648; // 2 GB
const SLICE_CHUNK_BYTES = 4_194_304; // 4 MB

type WasmExports = {
  readonly memory: WebAssembly.Memory;
  readonly alloc_bytes: (len: number) => number;
  readonly dealloc_bytes: (ptr: number, len: number) => void;
  readonly result_header_ptr: () => number;
  readonly shrink_last_output?: () => void;
  readonly vid_probe_buffer: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly vid_scan_box_ranges: (
    chunkPtr: number,
    chunkLen: number,
    totalLo: number,
    totalHi: number,
    offsetLo: number,
    offsetHi: number,
  ) => number;
  readonly vid_trim_keyframe: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly vid_demux_audio: (
    ptr: number,
    len: number,
    trackIndex: number,
  ) => number;
  readonly vid_mux_mp4_from_chunks: (
    chunksPtr: number,
    chunksLen: number,
    metaPtr: number,
    metaLen: number,
  ) => number;
  readonly vid_plan_compress: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly vid_scene_histogram_delta: (
    rgbaPtr: number,
    rgbaLen: number,
    width: number,
    height: number,
    prevHistPtr: number,
    thresholdMilli: number,
  ) => number;
  readonly vid_splice_keyframe: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly vid_parse_subtitles: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly vid_format_subtitles: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly vid_remap_subtitles: (ptr: number, len: number) => number;
  readonly vid_export_animation: (
    framesPtr: number,
    framesLen: number,
    width: number,
    height: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly vid_assign_audio: (
    vidPtr: number,
    vidLen: number,
    audPtr: number,
    audLen: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly vid_validate_subtitles: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly vid_evaluate_frame_quality: (
    ptr: number,
    len: number,
    width: number,
    height: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly vid_build_contact_sheet: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
};

let wasmExports: WasmExports | null = null;
let wasmInitPromise: Promise<WasmExports> | null = null;
let configuredSource: WasmSource | undefined;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function setVideoWasmSource(source?: WasmSource): void {
  if (source !== undefined) {
    configuredSource = source;
    wasmExports = null;
    wasmInitPromise = null;
  }
}

function isBlobLike(input: MediaInput): input is Blob {
  return (
    typeof input === "object" &&
    input !== null &&
    !(input instanceof Uint8Array) &&
    !(input instanceof ArrayBuffer) &&
    typeof (input as Blob).slice === "function" &&
    typeof (input as Blob).size === "number"
  );
}

export async function normalizeVideoBufferInput(
  input: MediaInput,
  limits?: MediaSafetyLimits,
): Promise<Uint8Array> {
  if (input instanceof Uint8Array) {
    const maxBytes = limits?.maxInputBytes ?? DEFAULT_MAX_UINT8_BYTES;
    if (input.byteLength > maxBytes) {
      throw new MediaError(
        "MD1003_INPUT_TOO_LARGE",
        "runtime",
        `Uint8Array byteLength ${input.byteLength} exceeds ${maxBytes}.`,
        false,
        { byteLength: input.byteLength, maxBytes },
      );
    }
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  if (input instanceof ArrayBuffer) {
    const maxBytes = limits?.maxInputBytes ?? DEFAULT_MAX_UINT8_BYTES;
    if (input.byteLength > maxBytes) {
      throw new MediaError(
        "MD1003_INPUT_TOO_LARGE",
        "runtime",
        `ArrayBuffer byteLength ${input.byteLength} exceeds ${maxBytes}.`,
        false,
        { byteLength: input.byteLength, maxBytes },
      );
    }
    return new Uint8Array(input);
  }
  if (isBlobLike(input)) {
    const maxBytes = limits?.maxInputBytes ?? DEFAULT_MAX_BLOB_BYTES;
    if (input.size > maxBytes) {
      throw new MediaError(
        "MD1003_INPUT_TOO_LARGE",
        "runtime",
        `Blob size ${input.size} exceeds ${maxBytes}.`,
        false,
        { byteLength: input.size, maxBytes },
      );
    }
    const ab = await input.arrayBuffer();
    return new Uint8Array(ab);
  }
  throw new MediaError(
    "MD1001_EMPTY_OR_TRUNCATED",
    "runtime",
    "Unsupported video input.",
    false,
  );
}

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
      "MD1004_WASM_TRAP",
      "runtime",
      `Wasm fetch failed (${resp.status}).`,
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
  const res = await WebAssembly.instantiate(await resp.arrayBuffer(), {});
  return res.instance;
}

async function loadWasmModule(
  source?: WasmSource,
): Promise<WebAssembly.Instance> {
  if (source instanceof WebAssembly.Module) {
    return WebAssembly.instantiate(source, {});
  }
  if (
    source !== undefined &&
    (ArrayBuffer.isView(source) || source instanceof ArrayBuffer)
  ) {
    const res = await WebAssembly.instantiate(source, {});
    return res.instance;
  }
  if (typeof source === "string") {
    if (source.startsWith("file://")) {
      const bytes = await readLocalWasmFile(new URL(source));
      const res = await WebAssembly.instantiate(bytes, {});
      return res.instance;
    }
    return instantiateFromFetch(source);
  }
  const defaultRelPath = "../wasm/media_video_wasm.wasm";
  const url =
    source instanceof URL ? source : new URL(defaultRelPath, import.meta.url);

  if (url.protocol === "file:") {
    const bytes = await readLocalWasmFile(url);
    const res = await WebAssembly.instantiate(bytes, {});
    return res.instance;
  }
  return instantiateFromFetch(url);
}

export async function ensureVideoWasm(): Promise<WasmExports> {
  if (wasmExports !== null) {
    return wasmExports;
  }
  if (wasmInitPromise !== null) {
    return wasmInitPromise;
  }
  wasmInitPromise = loadWasmModule(configuredSource)
    .then((inst) => {
      wasmExports = inst.exports as unknown as WasmExports;
      return wasmExports;
    })
    .catch((err) => {
      wasmInitPromise = null;
      throw err;
    });
  return wasmInitPromise;
}

type WasmErrPayload = {
  readonly code: MediaErrorCode;
  readonly domain: MediaDomain;
  readonly recoverable: boolean;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>> | undefined;
};

function readResult(exp: WasmExports): {
  readonly out: Uint8Array;
  readonly metaText: string;
} {
  const hdrPtr = exp.result_header_ptr();
  const view = new DataView(exp.memory.buffer, hdrPtr, 20);
  const status = view.getUint32(0, true);
  const outPtr = view.getUint32(4, true);
  const outLen = view.getUint32(8, true);
  const metaPtr = view.getUint32(12, true);
  const metaLen = view.getUint32(16, true);

  const metaBytes =
    metaLen > 0
      ? new Uint8Array(exp.memory.buffer, metaPtr, metaLen).slice()
      : new Uint8Array(0);
  const metaText = textDecoder.decode(metaBytes);
  if (status !== 0) {
    let parsed: WasmErrPayload;
    try {
      parsed = JSON.parse(metaText) as WasmErrPayload;
    } catch {
      throw new MediaError(
        "MD1004_WASM_TRAP",
        "video",
        "Video Wasm operation failed with malformed error metadata.",
        false,
      );
    }
    throw new MediaError(
      parsed.code ?? "MD1004_WASM_TRAP",
      parsed.domain ?? "video",
      parsed.message ?? "Video Wasm operation failed.",
      parsed.recoverable ?? false,
      parsed.details ?? {},
    );
  }
  const out: Uint8Array =
    outLen > 0
      ? new Uint8Array(exp.memory.buffer, outPtr, outLen).slice()
      : new Uint8Array(0);
  if (outLen > 4 * 1024 * 1024) {
    exp.shrink_last_output?.();
  }
  return { out, metaText };
}

function withAlloc(
  exp: WasmExports,
  bytes: Uint8Array,
  fn: (ptr: number, len: number) => void,
): void {
  const len = bytes.byteLength;
  const ptr = len > 0 ? exp.alloc_bytes(len) : 0;
  try {
    if (len > 0) {
      new Uint8Array(exp.memory.buffer, ptr, len).set(bytes);
    }
    fn(ptr, len);
  } finally {
    if (len > 0) {
      exp.dealloc_bytes(ptr, len);
    }
  }
}

export async function probeVideoInput(
  input: MediaInput,
  limits?: MediaSafetyLimits,
): Promise<VideoProbeResult> {
  if (isBlobLike(input)) {
    const maxBytes = limits?.maxInputBytes ?? DEFAULT_MAX_BLOB_BYTES;
    if (input.size > maxBytes) {
      throw new MediaError(
        "MD1003_INPUT_TOO_LARGE",
        "runtime",
        `Blob size ${input.size} exceeds ${maxBytes}.`,
        false,
        { byteLength: input.size, maxBytes },
      );
    }
    const exp = await ensureVideoWasm();
    let offset = 0;
    let length = Math.min(65_536, input.size);
    for (let step = 0; step < 8; step++) {
      const sliceAb = await input
        .slice(offset, offset + Math.min(length, SLICE_CHUNK_BYTES))
        .arrayBuffer();
      const chunk = new Uint8Array(sliceAb);
      const totalLo = input.size >>> 0;
      const totalHi = Math.floor(input.size / 4_294_967_296) >>> 0;
      const offLo = offset >>> 0;
      const offHi = Math.floor(offset / 4_294_967_296) >>> 0;
      let metaText = "{}";
      withAlloc(exp, chunk, (cPtr, cLen) => {
        exp.vid_scan_box_ranges(cPtr, cLen, totalLo, totalHi, offLo, offHi);
        metaText = readResult(exp).metaText;
      });
      const outcome = JSON.parse(metaText) as
        | {
            readonly status: "needRange" | "need_range";
            readonly nextRange?:
              | { readonly offset: number; readonly length: number }
              | undefined;
            readonly next_range?:
              | { readonly offset: number; readonly length: number }
              | undefined;
          }
        | { readonly status: "ready"; readonly probe: VideoProbeResult };
      if (outcome.status === "ready") {
        return outcome.probe;
      }
      const next = outcome.nextRange ?? outcome.next_range;
      if (next === undefined) {
        throw new MediaError(
          "MD3001_INVALID_CONTAINER",
          "video",
          "Missing nextRange in scan.",
        );
      }
      offset = next.offset;
      length = next.length;
    }
    throw new MediaError(
      "MD3001_INVALID_CONTAINER",
      "video",
      "Could not resolve moov atom.",
    );
  }

  const bytes = await normalizeVideoBufferInput(input, limits);
  const exp = await ensureVideoWasm();
  let metaText = "{}";
  withAlloc(exp, bytes, (ptr, len) => {
    exp.vid_probe_buffer(ptr, len, 0, 0);
    metaText = readResult(exp).metaText;
  });
  return JSON.parse(metaText) as VideoProbeResult;
}

export async function trimVideoKeyframe(
  bytes: Uint8Array,
  opts: {
    readonly startMs: number;
    readonly endMs: number;
    readonly includeAudio?: boolean | undefined;
  },
): Promise<Uint8Array> {
  const exp = await ensureVideoWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let out: Uint8Array = new Uint8Array(0);
  withAlloc(exp, bytes, (bPtr, bLen) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.vid_trim_keyframe(bPtr, bLen, oPtr, oLen);
      out = readResult(exp).out;
    });
  });
  return out;
}

export async function demuxAudioFromBuffer(
  bytes: Uint8Array,
  trackIndex: number,
): Promise<Uint8Array> {
  const exp = await ensureVideoWasm();
  let out: Uint8Array = new Uint8Array(0);
  withAlloc(exp, bytes, (bPtr, bLen) => {
    exp.vid_demux_audio(bPtr, bLen, trackIndex);
    out = readResult(exp).out;
  });
  return out;
}

export async function evaluateSceneDelta(
  rgba: Uint8Array,
  width: number,
  height: number,
  prevHist: Float32Array | null,
  threshold = 0.15,
): Promise<{
  readonly keep: boolean;
  readonly score: number;
  readonly histogram: Float32Array;
}> {
  const exp = await ensureVideoWasm();
  const prevBytes =
    prevHist !== null
      ? new Uint8Array(
          prevHist.buffer,
          prevHist.byteOffset,
          prevHist.byteLength,
        )
      : new Uint8Array(0);
  let metaText = "{}";
  withAlloc(exp, rgba, (rPtr, rLen) => {
    withAlloc(exp, prevBytes, (pPtr) => {
      exp.vid_scene_histogram_delta(
        rPtr,
        rLen,
        width,
        height,
        prevHist !== null ? pPtr : 0,
        Math.round(threshold * 1000),
      );
      metaText = readResult(exp).metaText;
    });
  });
  const parsed = JSON.parse(metaText) as {
    readonly keep: boolean;
    readonly score: number;
    readonly histogram: readonly number[];
  };
  return {
    keep: parsed.keep,
    score: parsed.score,
    histogram: new Float32Array(parsed.histogram),
  };
}

export async function runSpliceVideoWasm(
  bytes: Uint8Array,
  options: unknown,
): Promise<{
  readonly data: Uint8Array;
  readonly keptSegments: readonly {
    readonly startMs: number;
    readonly endMs: number;
  }[];
  readonly durationMs: number;
  readonly byteLength: number;
}> {
  const exp = await ensureVideoWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(options));
  let res: { readonly out: Uint8Array; readonly metaText: string } | undefined;
  withAlloc(exp, bytes, (ptr, len) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.vid_splice_keyframe(ptr, len, oPtr, oLen);
      res = readResult(exp);
    });
  });
  const meta = JSON.parse(res?.metaText ?? "{}") as {
    readonly keptSegments: readonly {
      readonly startMs: number;
      readonly endMs: number;
    }[];
    readonly durationMs: number;
    readonly byteLength: number;
  };
  return {
    data: res?.out ?? new Uint8Array(0),
    keptSegments: meta.keptSegments ?? [],
    durationMs: meta.durationMs ?? 0,
    byteLength: meta.byteLength ?? 0,
  };
}

export async function runParseSubtitlesWasm<T>(
  text: string,
  format?: string,
): Promise<T> {
  const exp = await ensureVideoWasm();
  const raw = textEncoder.encode(text);
  const optsBytes = textEncoder.encode(JSON.stringify({ format }));
  let metaText = "[]";
  withAlloc(exp, raw, (ptr, len) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.vid_parse_subtitles(ptr, len, oPtr, oLen);
      metaText = readResult(exp).metaText;
    });
  });
  return JSON.parse(metaText) as T;
}

export async function runFormatSubtitlesWasm(
  cues: unknown,
  format: string,
): Promise<string> {
  const exp = await ensureVideoWasm();
  const raw = textEncoder.encode(JSON.stringify(cues));
  const optsBytes = textEncoder.encode(JSON.stringify({ format }));
  let out: Uint8Array | undefined;
  withAlloc(exp, raw, (ptr, len) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.vid_format_subtitles(ptr, len, oPtr, oLen);
      out = readResult(exp).out;
    });
  });
  return textDecoder.decode(out ?? new Uint8Array(0));
}

export async function runRemapSubtitlesWasm<T>(
  cues: unknown,
  keptSegments: unknown,
): Promise<T> {
  const exp = await ensureVideoWasm();
  const raw = textEncoder.encode(JSON.stringify({ cues, keptSegments }));
  let metaText = "[]";
  withAlloc(exp, raw, (ptr, len) => {
    exp.vid_remap_subtitles(ptr, len);
    metaText = readResult(exp).metaText;
  });
  return JSON.parse(metaText) as T;
}

export async function runExportAnimationWasm(
  packedRgba: Uint8Array,
  width: number,
  height: number,
  options: unknown,
): Promise<{
  readonly data: Uint8Array;
  readonly format: "webp" | "gif";
  readonly mimeType: "image/webp" | "image/gif";
  readonly width: number;
  readonly height: number;
  readonly frameCount: number;
  readonly byteLength: number;
}> {
  const exp = await ensureVideoWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(options));
  let res: { readonly out: Uint8Array; readonly metaText: string } | undefined;
  withAlloc(exp, packedRgba, (ptr, len) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.vid_export_animation(ptr, len, width, height, oPtr, oLen);
      res = readResult(exp);
    });
  });
  const meta = JSON.parse(res?.metaText ?? "{}") as {
    readonly format: "webp" | "gif";
    readonly mimeType: "image/webp" | "image/gif";
    readonly width: number;
    readonly height: number;
    readonly frameCount: number;
    readonly byteLength: number;
  };
  return {
    data: res?.out ?? new Uint8Array(0),
    format: meta.format,
    mimeType: meta.mimeType,
    width: meta.width,
    height: meta.height,
    frameCount: meta.frameCount,
    byteLength: meta.byteLength,
  };
}

export async function runAssignAudioWasm(
  videoBytes: Uint8Array,
  audioBytes: Uint8Array,
  options: unknown,
): Promise<{
  readonly data: Uint8Array;
  readonly container: "mp4";
  readonly durationMs: number;
  readonly videoDurationMs: number;
  readonly audioDurationMs: number;
  readonly audioCodec: string;
  readonly sampleRate: number;
  readonly channels: number;
  readonly audioTrackCount: number;
  readonly byteLength: number;
}> {
  const exp = await ensureVideoWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(options));
  let res: { readonly out: Uint8Array; readonly metaText: string } | undefined;
  withAlloc(exp, videoBytes, (vPtr, vLen) => {
    withAlloc(exp, audioBytes, (aPtr, aLen) => {
      withAlloc(exp, optsBytes, (oPtr, oLen) => {
        exp.vid_assign_audio(vPtr, vLen, aPtr, aLen, oPtr, oLen);
        res = readResult(exp);
      });
    });
  });
  const meta = JSON.parse(res?.metaText ?? "{}") as {
    readonly container: "mp4";
    readonly durationMs: number;
    readonly videoDurationMs: number;
    readonly audioDurationMs: number;
    readonly audioCodec: string;
    readonly sampleRate: number;
    readonly channels: number;
    readonly audioTrackCount: number;
    readonly byteLength: number;
  };
  return {
    data: res?.out ?? new Uint8Array(0),
    container: meta.container ?? "mp4",
    durationMs: meta.durationMs ?? 0,
    videoDurationMs: meta.videoDurationMs ?? 0,
    audioDurationMs: meta.audioDurationMs ?? 0,
    audioCodec: meta.audioCodec ?? "mp4a",
    sampleRate: meta.sampleRate ?? 48_000,
    channels: meta.channels ?? 2,
    audioTrackCount: meta.audioTrackCount ?? 1,
    byteLength: meta.byteLength ?? 0,
  };
}

export async function runValidateSubtitlesWasm(
  cues: readonly SubtitleCue[],
  options?: SubtitleValidationOptions,
): Promise<SubtitleValidationResult> {
  const exp = await ensureVideoWasm();
  const cuesBytes = textEncoder.encode(JSON.stringify(cues));
  const optsBytes = textEncoder.encode(JSON.stringify(options ?? {}));
  let res: { readonly out: Uint8Array; readonly metaText: string } | undefined;
  withAlloc(exp, cuesBytes, (cPtr, cLen) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.vid_validate_subtitles(cPtr, cLen, oPtr, oLen);
      res = readResult(exp);
    });
  });
  return JSON.parse(res?.metaText ?? "{}") as SubtitleValidationResult;
}

export async function runEvaluateFrameQualityWasm(
  rgba: Uint8Array,
  width: number,
  height: number,
  filter?: FrameQualityFilter,
): Promise<FrameQualityMetrics> {
  const exp = await ensureVideoWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(filter ?? {}));
  let res: { readonly out: Uint8Array; readonly metaText: string } | undefined;
  withAlloc(exp, rgba, (rPtr, rLen) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.vid_evaluate_frame_quality(rPtr, rLen, width, height, oPtr, oLen);
      res = readResult(exp);
    });
  });
  return JSON.parse(res?.metaText ?? "{}") as FrameQualityMetrics;
}

export async function runBuildContactSheetWasm(
  packedRgba: Uint8Array,
  options: {
    readonly columns?: number | undefined;
    readonly cellMaxDimension?: number | undefined;
    readonly gapPx?: number | undefined;
    readonly showTimestamps?: boolean | undefined;
    readonly tiles: readonly {
      readonly timestampMs: number;
      readonly width: number;
      readonly height: number;
    }[];
  },
): Promise<VideoContactSheetResult> {
  const exp = await ensureVideoWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(options));
  let res: { readonly out: Uint8Array; readonly metaText: string } | undefined;
  withAlloc(exp, packedRgba, (pPtr, pLen) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.vid_build_contact_sheet(pPtr, pLen, oPtr, oLen);
      res = readResult(exp);
    });
  });
  const meta = JSON.parse(res?.metaText ?? "{}") as {
    readonly format: "webp";
    readonly mimeType: string;
    readonly width: number;
    readonly height: number;
    readonly byteLength: number;
    readonly tiles: VideoContactSheetResult["tiles"];
  };
  return {
    data: res?.out ?? new Uint8Array(0),
    format: meta.format ?? "webp",
    mimeType: meta.mimeType ?? "image/webp",
    width: meta.width ?? 0,
    height: meta.height ?? 0,
    byteLength: meta.byteLength ?? 0,
    tiles: meta.tiles ?? [],
  };
}

export async function runPlanVideoCompressWasm(
  bytes: Uint8Array,
  options: Record<string, unknown> = {},
): Promise<VideoCompressionPlan> {
  const exp = await ensureVideoWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(options));
  let res: { readonly out: Uint8Array; readonly metaText: string } | undefined;
  withAlloc(exp, bytes, (bPtr, bLen) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.vid_plan_compress(bPtr, bLen, oPtr, oLen);
      res = readResult(exp);
    });
  });
  return JSON.parse(res?.metaText ?? "{}") as VideoCompressionPlan;
}

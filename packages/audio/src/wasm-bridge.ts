import {
  MediaError,
  type AudioProbeResult,
  type MediaDomain,
  type MediaErrorCode,
  type MediaInput,
  type MediaSafetyLimits,
  type SilenceDetectResult,
  type WasmSource,
  type WaveformPeaksResult,
} from "./types.js";

const DEFAULT_MAX_AUDIO_BYTES = 536_870_912; // 512 MB

type WasmExports = {
  readonly memory: WebAssembly.Memory;
  readonly alloc_bytes: (len: number) => number;
  readonly dealloc_bytes: (ptr: number, len: number) => void;
  readonly result_header_ptr: () => number;
  readonly shrink_last_output?: () => void;
  readonly aud_probe: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_decode_pcm_f32: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_convert: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_detect_silence: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_trim_silence: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_split_for_stt: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_waveform_peaks: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_measure_loudness: (ptr: number, len: number) => number;
  readonly aud_normalize_audio: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_detect_speaker_hints: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_enhance_speech: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_analyze_segments: (
    ptr: number,
    len: number,
    optsPtr: number,
    optsLen: number,
  ) => number;
  readonly aud_compress: (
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

export function setAudioWasmSource(source?: WasmSource): void {
  if (source !== undefined) {
    configuredSource = source;
    wasmExports = null;
    wasmInitPromise = null;
  }
}

export async function normalizeAudioInput(
  input: MediaInput,
  limits?: MediaSafetyLimits,
): Promise<Uint8Array> {
  const maxBytes = limits?.maxInputBytes ?? DEFAULT_MAX_AUDIO_BYTES;
  let bytes: Uint8Array;
  if (input instanceof Uint8Array) {
    if (input.byteLength > maxBytes) {
      throw new MediaError(
        "MD1003_INPUT_TOO_LARGE",
        "runtime",
        `Audio byteLength ${input.byteLength} exceeds ${maxBytes}.`,
        false,
        { byteLength: input.byteLength, maxBytes },
      );
    }
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  } else if (input instanceof ArrayBuffer) {
    if (input.byteLength > maxBytes) {
      throw new MediaError(
        "MD1003_INPUT_TOO_LARGE",
        "runtime",
        `Audio byteLength ${input.byteLength} exceeds ${maxBytes}.`,
        false,
        { byteLength: input.byteLength, maxBytes },
      );
    }
    bytes = new Uint8Array(input);
  } else if (typeof Blob !== "undefined" && input instanceof Blob) {
    if (input.size > maxBytes) {
      throw new MediaError(
        "MD1003_INPUT_TOO_LARGE",
        "runtime",
        `Audio size ${input.size} exceeds ${maxBytes}.`,
        false,
        { byteLength: input.size, maxBytes },
      );
    }
    bytes = new Uint8Array(await input.arrayBuffer());
  } else {
    throw new MediaError(
      "MD1001_EMPTY_OR_TRUNCATED",
      "runtime",
      "Unsupported audio input.",
      false,
    );
  }
  if (bytes.byteLength > maxBytes) {
    throw new MediaError(
      "MD1003_INPUT_TOO_LARGE",
      "runtime",
      `Audio byteLength ${bytes.byteLength} exceeds ${maxBytes}.`,
      false,
      { byteLength: bytes.byteLength, maxBytes },
    );
  }
  return bytes;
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
  const defaultRelPath = "../wasm/media_audio_wasm.wasm";
  const url =
    source instanceof URL ? source : new URL(defaultRelPath, import.meta.url);

  if (url.protocol === "file:") {
    const bytes = await readLocalWasmFile(url);
    const res = await WebAssembly.instantiate(bytes, {});
    return res.instance;
  }
  return instantiateFromFetch(url);
}

export async function ensureAudioWasm(): Promise<WasmExports> {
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
        "audio",
        "Audio Wasm operation failed with malformed error metadata.",
        false,
      );
    }
    throw new MediaError(
      parsed.code ?? "MD1004_WASM_TRAP",
      parsed.domain ?? "audio",
      parsed.message ?? "Audio Wasm operation failed.",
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

export async function callAudProbe(
  bytes: Uint8Array,
): Promise<AudioProbeResult> {
  const exp = await ensureAudioWasm();
  let metaText = "{}";
  withAlloc(exp, bytes, (ptr, len) => {
    exp.aud_probe(ptr, len, 0, 0);
    metaText = readResult(exp).metaText;
  });
  return JSON.parse(metaText) as AudioProbeResult;
}

export async function callAudDecodePcmF32(bytes: Uint8Array): Promise<{
  readonly pcm: Float32Array;
  readonly sampleRate: number;
  readonly channels: number;
}> {
  const exp = await ensureAudioWasm();
  let res: { readonly out: Uint8Array; readonly metaText: string } = {
    out: new Uint8Array(0),
    metaText: "{}",
  };
  withAlloc(exp, bytes, (ptr, len) => {
    exp.aud_decode_pcm_f32(ptr, len, 0, 0);
    res = readResult(exp);
  });
  const meta = JSON.parse(res.metaText) as {
    readonly sampleRate: number;
    readonly channels: number;
  };
  return {
    pcm: new Float32Array(
      res.out.buffer,
      res.out.byteOffset,
      Math.floor(res.out.byteLength / 4),
    ),
    sampleRate: meta.sampleRate,
    channels: meta.channels,
  };
}

export async function callAudConvert(
  bytes: Uint8Array,
  opts: unknown,
): Promise<Uint8Array> {
  const exp = await ensureAudioWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let out: Uint8Array = new Uint8Array(0);
  withAlloc(exp, bytes, (bPtr, bLen) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.aud_convert(bPtr, bLen, oPtr, oLen);
      out = readResult(exp).out;
    });
  });
  return out;
}

export async function callAudDetectSilence(
  bytes: Uint8Array,
  opts: unknown,
): Promise<SilenceDetectResult> {
  const exp = await ensureAudioWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let metaText = "{}";
  withAlloc(exp, bytes, (bPtr, bLen) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.aud_detect_silence(bPtr, bLen, oPtr, oLen);
      metaText = readResult(exp).metaText;
    });
  });
  return JSON.parse(metaText) as SilenceDetectResult;
}

export async function callAudTrimSilence(
  bytes: Uint8Array,
  opts: unknown,
): Promise<{
  readonly data: Uint8Array;
  readonly silence: SilenceDetectResult;
}> {
  const exp = await ensureAudioWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let res: { readonly out: Uint8Array; readonly metaText: string } = {
    out: new Uint8Array(0),
    metaText: "{}",
  };
  withAlloc(exp, bytes, (bPtr, bLen) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.aud_trim_silence(bPtr, bLen, oPtr, oLen);
      res = readResult(exp);
    });
  });
  return {
    data: res.out,
    silence: JSON.parse(res.metaText) as SilenceDetectResult,
  };
}

export async function callAudSplitForStt(
  bytes: Uint8Array,
  opts: unknown,
): Promise<{
  readonly packed: Uint8Array;
  readonly meta: {
    readonly format: string;
    readonly sampleRate: number;
    readonly channels: number;
    readonly chunks: readonly {
      readonly index: number;
      readonly byteOffset: number;
      readonly byteLength: number;
      readonly startMs: number;
      readonly endMs: number;
      readonly durationMs: number;
    }[];
  };
}> {
  const exp = await ensureAudioWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let res: { readonly out: Uint8Array; readonly metaText: string } = {
    out: new Uint8Array(0),
    metaText: "{}",
  };
  withAlloc(exp, bytes, (bPtr, bLen) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.aud_split_for_stt(bPtr, bLen, oPtr, oLen);
      res = readResult(exp);
    });
  });
  return {
    packed: res.out,
    meta: JSON.parse(res.metaText) as {
      readonly format: string;
      readonly sampleRate: number;
      readonly channels: number;
      readonly chunks: readonly {
        readonly index: number;
        readonly byteOffset: number;
        readonly byteLength: number;
        readonly startMs: number;
        readonly endMs: number;
        readonly durationMs: number;
      }[];
    },
  };
}

function slicePeakArrays(
  rawBytes: Uint8Array,
  buckets: number,
): {
  readonly mins: Float32Array;
  readonly maxs: Float32Array;
  readonly rms: Float32Array;
} {
  const byteLen = buckets * 4;
  const mins = new Float32Array(rawBytes.slice(0, byteLen).buffer);
  const maxs = new Float32Array(rawBytes.slice(byteLen, byteLen * 2).buffer);
  const rms = new Float32Array(rawBytes.slice(byteLen * 2, byteLen * 3).buffer);
  return { mins, maxs, rms };
}

export async function callAudWaveformPeaks(
  bytes: Uint8Array,
  opts: unknown,
): Promise<WaveformPeaksResult> {
  const exp = await ensureAudioWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let res: { readonly out: Uint8Array; readonly metaText: string } = {
    out: new Uint8Array(0),
    metaText: "{}",
  };
  withAlloc(exp, bytes, (bPtr, bLen) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.aud_waveform_peaks(bPtr, bLen, oPtr, oLen);
      res = readResult(exp);
    });
  });
  const meta = JSON.parse(res.metaText) as {
    readonly durationMs: number;
    readonly buckets: number;
  };
  const { mins, maxs, rms } = slicePeakArrays(res.out, meta.buckets);
  return {
    durationMs: meta.durationMs,
    buckets: meta.buckets,
    mins,
    maxs,
    rms,
  };
}

export async function callAudMeasureLoudness<T>(bytes: Uint8Array): Promise<T> {
  const exp = await ensureAudioWasm();
  let metaText = "{}";
  withAlloc(exp, bytes, (ptr, len) => {
    exp.aud_measure_loudness(ptr, len);
    metaText = readResult(exp).metaText;
  });
  return JSON.parse(metaText) as T;
}
export async function callAudNormalizeAudio<T>(
  bytes: Uint8Array,
  opts: unknown,
): Promise<{ readonly data: Uint8Array; readonly measurement: T }> {
  const exp = await ensureAudioWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let res: { readonly out: Uint8Array; readonly metaText: string } | undefined;
  withAlloc(exp, bytes, (ptr, len) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.aud_normalize_audio(ptr, len, oPtr, oLen);
      res = readResult(exp);
    });
  });
  return {
    data: res?.out ?? new Uint8Array(0),
    measurement: JSON.parse(res?.metaText ?? "{}") as T,
  };
}

export async function callAudDetectSpeakerHints<T>(
  bytes: Uint8Array,
  opts: unknown,
): Promise<T> {
  const exp = await ensureAudioWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let metaText = "[]";
  withAlloc(exp, bytes, (ptr, len) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.aud_detect_speaker_hints(ptr, len, oPtr, oLen);
      metaText = readResult(exp).metaText;
    });
  });
  return JSON.parse(metaText) as T;
}

export async function callAudEnhanceSpeech<T>(
  bytes: Uint8Array,
  opts: unknown,
): Promise<{ readonly data: Uint8Array; readonly meta: T }> {
  const exp = await ensureAudioWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let res: { readonly out: Uint8Array; readonly metaText: string } | undefined;
  withAlloc(exp, bytes, (ptr, len) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.aud_enhance_speech(ptr, len, oPtr, oLen);
      res = readResult(exp);
    });
  });
  return {
    data: res?.out ?? new Uint8Array(0),
    meta: JSON.parse(res?.metaText ?? "{}") as T,
  };
}

export async function callAudAnalyzeSegments<T>(
  bytes: Uint8Array,
  opts: unknown,
): Promise<T> {
  const exp = await ensureAudioWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let metaText = "{}";
  withAlloc(exp, bytes, (ptr, len) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.aud_analyze_segments(ptr, len, oPtr, oLen);
      metaText = readResult(exp).metaText;
    });
  });
  return JSON.parse(metaText) as T;
}

export async function callAudCompress<T>(
  bytes: Uint8Array,
  opts: unknown,
): Promise<{ readonly data: Uint8Array; readonly meta: T }> {
  const exp = await ensureAudioWasm();
  const optsBytes = textEncoder.encode(JSON.stringify(opts));
  let res: { readonly out: Uint8Array; readonly metaText: string } | undefined;
  withAlloc(exp, bytes, (ptr, len) => {
    withAlloc(exp, optsBytes, (oPtr, oLen) => {
      exp.aud_compress(ptr, len, oPtr, oLen);
      res = readResult(exp);
    });
  });
  return {
    data: res?.out ?? new Uint8Array(0),
    meta: JSON.parse(res?.metaText ?? "{}") as T,
  };
}

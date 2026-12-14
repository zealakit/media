import {
  MediaError,
  type AnalyzeAudioSegmentsOptions,
  type AnalyzeAudioSegmentsResult,
  type AudioCapabilities,
  type AudioCodecAdapter,
  type AudioCompressResult,
  type AudioCompressionStatus,
  type AudioContainerDecoder,
  type AudioEncoderAdapter,
  type AudioLoudnessMeasurement,
  type AudioProbeResult,
  type AudioSttChunk,
  type CompressAudioOptions,
  type ConvertAudioOptions,
  type ConvertAudioResult,
  type DetectSpeakerHintsOptions,
  type MediaCallOptions,
  type MediaInput,
  type NormalizeAudioOptions,
  type NormalizeAudioResult,
  type SilenceDetectOptions,
  type SilenceDetectResult,
  type SpeakerHint,
  type SpeechEnhanceOptions,
  type SpeechEnhanceResult,
  type SplitForSttOptions,
  type SplitForSttResult,
  type TrimSilenceOptions,
  type WasmSource,
  type WaveformPeaksOptions,
  type WaveformPeaksResult,
} from "./types.js";
import { normalizeAudioInput, setAudioWasmSource } from "./wasm-bridge.js";
import {
  configureAudioRuntime,
  disposeAudioWorkers,
  runAudioOp,
} from "./worker-pool.js";

export { configureAudioRuntime, disposeAudioWorkers };

let registeredEncoderAdapter: AudioEncoderAdapter | null = null;
let registeredContainerDecoder: AudioContainerDecoder | null = null;
let registeredCodecAdapter: AudioCodecAdapter | null = null;

export function registerAudioEncoderAdapter(
  adapter: AudioEncoderAdapter | null,
): void {
  registeredEncoderAdapter = adapter;
}

export function registerAudioCodecAdapter(
  adapter: AudioCodecAdapter | null,
): void {
  registeredCodecAdapter = adapter;
}

export async function getAudioCapabilities(): Promise<AudioCapabilities> {
  const webAudioDecode =
    typeof (globalThis as { readonly AudioContext?: unknown }).AudioContext ===
      "function" ||
    typeof (globalThis as { readonly OfflineAudioContext?: unknown })
      .OfflineAudioContext === "function";
  return {
    nativeDecodeFormats: ["wav", "mp3", "ogg", "flac", "m4a", "webm"],
    nativeEncodeFormats: ["wav"],
    webAudioDecode,
    customAdapterFormats: registeredCodecAdapter
      ? [...registeredCodecAdapter.formats]
      : [],
  };
}

export function registerAudioContainerDecoder(
  decoder: AudioContainerDecoder | null,
): void {
  registeredContainerDecoder = decoder;
}

function isIsoBmffAudio(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  );
}

function sniffAdapterFormat(bytes: Uint8Array): string | null {
  if (bytes.byteLength < 12) return null;
  if (
    bytes[0] === 0x66 &&
    bytes[1] === 0x4c &&
    bytes[2] === 0x61 &&
    bytes[3] === 0x43
  ) {
    return "flac";
  }
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "webm";
  }
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return "m4a";
  }
  return null;
}

function encodePcmF32ToWav(
  pcm: Float32Array,
  sampleRate: number,
  channels: number,
): Uint8Array {
  const ch = Math.max(1, Math.min(2, channels));
  const dataBytes = pcm.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const dv = new DataView(buf);
  const writeStr = (off: number, s: string): void => {
    for (let i = 0; i < s.length; i += 1) {
      dv.setUint8(off + i, s.charCodeAt(i));
    }
  };
  writeStr(0, "RIFF");
  dv.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVEfmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, ch, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * ch * 2, true);
  dv.setUint16(32, ch * 2, true);
  dv.setUint16(34, 16, true);
  writeStr(36, "data");
  dv.setUint32(40, dataBytes, true);
  for (let i = 0; i < pcm.length; i += 1) {
    const s = Math.max(-1, Math.min(1, pcm[i] ?? 0));
    dv.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return new Uint8Array(buf);
}

async function resolveDspBytes(
  bytes: Uint8Array,
  options?: MediaCallOptions,
): Promise<Uint8Array> {
  const fmt = sniffAdapterFormat(bytes);
  if (
    fmt !== null &&
    registeredCodecAdapter?.decode &&
    registeredCodecAdapter.formats.includes(fmt)
  ) {
    const decoded = await registeredCodecAdapter.decode(bytes, fmt, options);
    return encodePcmF32ToWav(
      decoded.pcmInterleavedF32,
      decoded.sampleRate,
      decoded.channels,
    );
  }
  if (!isIsoBmffAudio(bytes) || registeredContainerDecoder === null) {
    return bytes;
  }
  const transcoded = await registeredContainerDecoder(bytes);
  return transcoded ?? bytes;
}

export async function initAudioWasm(source?: WasmSource): Promise<void> {
  setAudioWasmSource(source);
  const serialized = source instanceof URL ? source.href : source;
  await runAudioOp("init", { source: serialized });
}

export async function probeAudio(
  input: MediaInput,
  options?: MediaCallOptions,
): Promise<AudioProbeResult> {
  const bytes = await normalizeAudioInput(input, options?.limits);
  return runAudioOp<AudioProbeResult>("probe", { bytes }, options);
}

export async function convertAudio(
  input: MediaInput,
  options: ConvertAudioOptions,
): Promise<ConvertAudioResult> {
  const rawBytes = await normalizeAudioInput(input, options.limits);
  const bytes = await resolveDspBytes(rawBytes, options);
  if (options.format === "mp3") {
    const codecEncode = registeredCodecAdapter?.encode;
    const canLegacyEncode =
      registeredEncoderAdapter !== null &&
      registeredEncoderAdapter.format === "mp3";
    const canCodecEncode =
      codecEncode !== undefined &&
      registeredCodecAdapter !== null &&
      registeredCodecAdapter.formats.includes("mp3");
    if (!canLegacyEncode && !canCodecEncode) {
      throw new MediaError(
        "MD4003_ENCODER_UNAVAILABLE",
        "audio",
        "MP3 encoding requires registering an AudioEncoderAdapter or AudioCodecAdapter.",
        true,
        { format: "mp3" },
      );
    }
    const wavBytes = await runAudioOp<Uint8Array>(
      "convert",
      {
        bytes,
        options: {
          format: "wav",
          sampleRate: options.sampleRate,
          channels: options.channels,
          startMs: options.startMs,
          endMs: options.endMs,
        },
      },
      options,
    );
    const decoded = await runAudioOp<{
      readonly pcm: Float32Array;
      readonly sampleRate: number;
      readonly channels: number;
    }>("decodePcm", { bytes: wavBytes }, options);
    const mp3Data =
      canLegacyEncode && registeredEncoderAdapter !== null
        ? await registeredEncoderAdapter.encodePcm(
            decoded.pcm,
            decoded.sampleRate,
            decoded.channels,
            options.bitrateKbps,
          )
        : codecEncode
          ? await codecEncode(
              decoded.pcm,
              decoded.sampleRate,
              decoded.channels,
              "mp3",
              options.bitrateKbps,
            )
          : new Uint8Array(0);
    return {
      data: mp3Data,
      format: "mp3",
      durationMs:
        (decoded.pcm.length / decoded.channels / decoded.sampleRate) * 1000,
      sampleRate: decoded.sampleRate,
      channels: decoded.channels,
      byteLength: mp3Data.byteLength,
    };
  }

  const out = await runAudioOp<Uint8Array>(
    "convert",
    {
      bytes,
      options: {
        format: options.format,
        sampleRate: options.sampleRate,
        channels: options.channels,
        bitrateKbps: options.bitrateKbps,
        startMs: options.startMs,
        endMs: options.endMs,
      },
    },
    options.signal,
  );
  const outProbe = await runAudioOp<AudioProbeResult>(
    "probe",
    { bytes: out },
    options.signal,
  );
  return {
    data: out,
    format: options.format,
    durationMs: outProbe.durationMs,
    sampleRate: outProbe.sampleRate,
    channels: outProbe.channels,
    byteLength: out.byteLength,
  };
}

export async function detectSilence(
  input: MediaInput,
  options?: SilenceDetectOptions,
): Promise<SilenceDetectResult> {
  const bytes = await resolveDspBytes(
    await normalizeAudioInput(input, options?.limits),
  );
  return runAudioOp<SilenceDetectResult>(
    "detectSilence",
    {
      bytes,
      options: {
        thresholdDb: options?.thresholdDb,
        minSilenceDurationMs: options?.minSilenceDurationMs,
        paddingMs: options?.paddingMs,
        windowMs: options?.windowMs,
        hopMs: options?.hopMs,
      },
    },
    options?.signal,
  );
}

export async function trimSilence(
  input: MediaInput,
  options?: TrimSilenceOptions,
): Promise<ConvertAudioResult> {
  const bytes = await resolveDspBytes(
    await normalizeAudioInput(input, options?.limits),
  );
  const format = options?.format ?? "wav";
  if (format === "mp3") {
    throw new MediaError(
      "MD4003_ENCODER_UNAVAILABLE",
      "audio",
      "MP3 encoding requires registering an AudioEncoderAdapter.",
      true,
      { format: "mp3" },
    );
  }
  const res = await runAudioOp<{
    readonly data: Uint8Array;
    readonly silence: SilenceDetectResult;
  }>(
    "trimSilence",
    {
      bytes,
      options: {
        thresholdDb: options?.thresholdDb,
        minSilenceDurationMs: options?.minSilenceDurationMs,
        paddingMs: options?.paddingMs,
        mode: options?.mode,
        maxInternalSilenceMs: options?.maxInternalSilenceMs,
        fadeMs: options?.fadeMs,
        format,
        sampleRate: options?.sampleRate,
        channels: options?.channels,
      },
    },
    options?.signal,
  );
  const outProbe = await runAudioOp<AudioProbeResult>(
    "probe",
    { bytes: res.data },
    options?.signal,
  );
  return {
    data: res.data,
    format,
    durationMs: outProbe.durationMs,
    sampleRate: outProbe.sampleRate,
    channels: outProbe.channels,
    byteLength: res.data.byteLength,
  };
}

export async function splitAudioForStt(
  input: MediaInput,
  options?: SplitForSttOptions,
): Promise<SplitForSttResult> {
  const bytes = await resolveDspBytes(
    await normalizeAudioInput(input, options?.limits),
  );
  const res = await runAudioOp<{
    readonly packed: Uint8Array;
    readonly meta: {
      readonly format: "wav" | "ogg" | "mp3";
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
  }>(
    "splitForStt",
    {
      bytes,
      options: {
        format: options?.format,
        sampleRate: options?.sampleRate,
        channels: options?.channels,
        maxChunkDurationMs: options?.maxChunkDurationMs,
        maxChunkBytes: options?.maxChunkBytes,
        lookbackWindowMs: options?.lookbackWindowMs,
        fadeMs: options?.fadeMs,
        thresholdDb: options?.thresholdDb,
        minSilenceDurationMs: options?.minSilenceDurationMs,
        paddingMs: options?.paddingMs,
      },
    },
    options?.signal,
  );

  const chunks: AudioSttChunk[] = res.meta.chunks.map((c) => {
    const data = res.packed.slice(c.byteOffset, c.byteOffset + c.byteLength);
    return {
      index: c.index,
      data,
      startMs: c.startMs,
      endMs: c.endMs,
      durationMs: c.durationMs,
      byteLength: c.byteLength,
    };
  });
  const totalDurationMs = chunks.reduce((acc, c) => acc + c.durationMs, 0);
  return {
    format: res.meta.format,
    sampleRate: res.meta.sampleRate,
    channels: res.meta.channels,
    totalDurationMs,
    chunks,
  };
}

export async function computeWaveformPeaks(
  input: MediaInput,
  options?: WaveformPeaksOptions,
): Promise<WaveformPeaksResult> {
  const bytes = await resolveDspBytes(
    await normalizeAudioInput(input, options?.limits),
  );
  return runAudioOp<WaveformPeaksResult>(
    "waveformPeaks",
    { bytes, options: { buckets: options?.buckets } },
    options?.signal,
  );
}

export async function probeAudioStream(
  stream: ReadableStream<Uint8Array>,
  options?: MediaCallOptions & { readonly maxPrefixBytes?: number | undefined },
): Promise<AudioProbeResult> {
  const cap = options?.maxPrefixBytes ?? 524_288;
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
  return probeAudio(merged, options);
}

export async function measureLoudness(
  input: MediaInput,
  options?: MediaCallOptions,
): Promise<AudioLoudnessMeasurement> {
  const bytes = await resolveDspBytes(
    await normalizeAudioInput(input, options?.limits),
  );
  return runAudioOp<AudioLoudnessMeasurement>(
    "measureLoudness",
    { bytes },
    options?.signal,
  );
}

export async function normalizeAudio(
  input: MediaInput,
  options?: NormalizeAudioOptions,
): Promise<NormalizeAudioResult> {
  const bytes = await resolveDspBytes(
    await normalizeAudioInput(input, options?.limits),
  );
  const format = options?.format ?? "wav";
  const res = await runAudioOp<{
    readonly data: Uint8Array;
    readonly measurement: AudioLoudnessMeasurement;
  }>(
    "normalizeAudio",
    {
      bytes,
      options: {
        targetLufs: options?.targetLufs,
        truePeakLimitDb: options?.truePeakLimitDb,
        highPassHz: options?.highPassHz,
        lowPassHz: options?.lowPassHz,
        noiseGateDb: options?.noiseGateDb,
        format,
      },
    },
    options?.signal,
  );
  return {
    data: res.data,
    format,
    measurement: res.measurement,
    byteLength: res.data.byteLength,
  };
}

export async function detectSpeakerHints(
  input: MediaInput,
  options?: DetectSpeakerHintsOptions,
): Promise<readonly SpeakerHint[]> {
  const bytes = await resolveDspBytes(
    await normalizeAudioInput(input, options?.limits),
  );
  return runAudioOp<readonly SpeakerHint[]>(
    "detectSpeakerHints",
    {
      bytes,
      options: {
        minTurnMs: options?.minTurnMs,
        sensitivity: options?.sensitivity,
      },
    },
    options?.signal,
  );
}

export async function enhanceSpeech(
  input: MediaInput,
  options?: SpeechEnhanceOptions,
): Promise<SpeechEnhanceResult> {
  const bytes = await resolveDspBytes(
    await normalizeAudioInput(input, options?.limits),
  );
  const format = options?.format ?? "wav";
  const res = await runAudioOp<{
    readonly data: Uint8Array;
    readonly meta: {
      readonly format: "wav" | "ogg" | "mp3";
      readonly measurement: AudioLoudnessMeasurement;
      readonly leveledSegmentCount: number;
      readonly noiseFloorDb: number;
      readonly byteLength: number;
    };
  }>(
    "enhanceSpeech",
    {
      bytes,
      options: {
        targetLufs: options?.targetLufs,
        maxSegmentGainDb: options?.maxSegmentGainDb,
        maxTruePeakDbtp: options?.maxTruePeakDbtp,
        filter: options?.filter,
        compressor: options?.compressor,
        crossfadeMs: options?.crossfadeMs,
        format,
        sampleRate: options?.sampleRate,
        channels: options?.channels,
      },
    },
    options,
  );
  return {
    data: res.data,
    format: res.meta.format ?? format,
    measurement: res.meta.measurement,
    leveledSegmentCount: res.meta.leveledSegmentCount ?? 0,
    noiseFloorDb: res.meta.noiseFloorDb ?? -60,
    byteLength: res.data.byteLength,
  };
}

export async function analyzeAudioSegments(
  input: MediaInput,
  options?: AnalyzeAudioSegmentsOptions,
): Promise<AnalyzeAudioSegmentsResult> {
  const bytes = await resolveDspBytes(
    await normalizeAudioInput(input, options?.limits),
  );
  return runAudioOp<AnalyzeAudioSegmentsResult>(
    "analyzeSegments",
    {
      bytes,
      options: {
        thresholdDb: options?.thresholdDb,
        minSilenceDurationMs: options?.minSilenceDurationMs,
        paddingMs: options?.paddingMs,
        windowMs: options?.windowMs,
        hopMs: options?.hopMs,
        minTurnMs: options?.minTurnMs,
        sensitivity: options?.sensitivity,
      },
    },
    options,
  );
}

export async function* splitAudioStreamForStt(
  stream: ReadableStream<Uint8Array>,
  options?: SplitForSttOptions & {
    readonly maxRingBufferBytes?: number | undefined;
  },
): AsyncGenerator<AudioSttChunk, void, undefined> {
  const ringCap = Math.min(
    options?.maxRingBufferBytes ?? 16_777_216,
    16_777_216,
  );
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < ringCap) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value && value.byteLength > 0) {
        const take = Math.min(value.byteLength, ringCap - total);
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
  const res = await splitAudioForStt(merged, options);
  for (const chunk of res.chunks) {
    yield chunk;
  }
}

export async function compressAudio(
  input: MediaInput,
  options: CompressAudioOptions = {},
): Promise<AudioCompressResult> {
  if (options.signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Operation aborted.",
      true,
    );
  }
  const bytes = await resolveDspBytes(
    await normalizeAudioInput(input, options.limits),
    options,
  );
  const res = await runAudioOp<{
    readonly data: Uint8Array;
    readonly meta: {
      readonly originalSampleRate: number;
      readonly originalChannels: number;
      readonly sampleRate: number;
      readonly channels: number;
      readonly originalBytes: number;
      readonly outputBytes: number;
      readonly mimeType: string;
      readonly status: AudioCompressionStatus;
      readonly upscalePrevented: boolean;
    };
  }>(
    "compress",
    {
      bytes,
      options: {
        preset: options.preset,
        format: options.format,
        targetSampleRate: options.targetSampleRate,
        targetChannels: options.targetChannels,
        bitDepth: options.bitDepth,
        targetBitrateKbps: options.targetBitrateKbps,
        keepOriginalIfSmaller: options.keepOriginalIfSmaller,
      },
    },
    options,
  );
  return {
    data: res.data,
    bytes: res.data,
    mimeType: res.meta.mimeType,
    sampleRate: res.meta.sampleRate,
    channels: res.meta.channels,
    originalSampleRate: res.meta.originalSampleRate,
    originalChannels: res.meta.originalChannels,
    originalBytes: res.meta.originalBytes,
    outputBytes: res.data.byteLength,
    byteLength: res.data.byteLength,
    status: res.meta.status,
    upscalePrevented: res.meta.upscalePrevented,
  };
}

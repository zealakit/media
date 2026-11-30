import {
  MediaError,
  type AnalyzeAudioSegmentsOptions,
  type AnalyzeAudioSegmentsResult,
  type AudioCapabilities,
  type AudioCodecAdapter,
  type AudioContainerDecoder,
  type AudioEncoderAdapter,
  type AudioLoudnessMeasurement,
  type AudioProbeResult,
  type AudioSttChunk,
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
    nativeEncodeFormats: ["wav", "ogg"],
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

async function resolveDspBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isIsoBmffAudio(bytes) || registeredContainerDecoder === null) {
    return bytes;
  }
  const transcoded = await registeredContainerDecoder(bytes);
  return transcoded ?? bytes;
}

export async function initAudioWasm(source?: WasmSource): Promise<void> {
  setAudioWasmSource(source);
  await runAudioOp("init", { source });
}

export async function probeAudio(
  input: MediaInput,
  options?: MediaCallOptions,
): Promise<AudioProbeResult> {
  const bytes = await normalizeAudioInput(input, options?.limits);
  return runAudioOp<AudioProbeResult>("probe", { bytes }, options?.signal);
}

export async function convertAudio(
  input: MediaInput,
  options: ConvertAudioOptions,
): Promise<ConvertAudioResult> {
  const rawBytes = await normalizeAudioInput(input, options.limits);
  const bytes = await resolveDspBytes(rawBytes);
  if (options.format === "mp3") {
    if (
      registeredEncoderAdapter === null ||
      registeredEncoderAdapter.format !== "mp3"
    ) {
      throw new MediaError(
        "MD4003_ENCODER_UNAVAILABLE",
        "audio",
        "MP3 encoding requires registering an AudioEncoderAdapter.",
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
      options.signal,
    );
    const decoded = await runAudioOp<{
      readonly pcm: Float32Array;
      readonly sampleRate: number;
      readonly channels: number;
    }>("decodePcm", { bytes: wavBytes }, options.signal);
    const mp3Data = await registeredEncoderAdapter.encodePcm(
      decoded.pcm,
      decoded.sampleRate,
      decoded.channels,
      options.bitrateKbps,
    );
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

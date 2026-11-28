import {
  MediaError,
  type AudioEncoderAdapter,
  type AudioProbeResult,
  type AudioSttChunk,
  type ConvertAudioOptions,
  type ConvertAudioResult,
  type MediaCallOptions,
  type MediaInput,
  type SilenceDetectOptions,
  type SilenceDetectResult,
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

export function registerAudioEncoderAdapter(
  adapter: AudioEncoderAdapter | null,
): void {
  registeredEncoderAdapter = adapter;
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
  const bytes = await normalizeAudioInput(input, options.limits);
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
  const bytes = await normalizeAudioInput(input, options?.limits);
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
  const bytes = await normalizeAudioInput(input, options?.limits);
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
  const bytes = await normalizeAudioInput(input, options?.limits);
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
  const bytes = await normalizeAudioInput(input, options?.limits);
  return runAudioOp<WaveformPeaksResult>(
    "waveformPeaks",
    { bytes, options: { buckets: options?.buckets } },
    options?.signal,
  );
}

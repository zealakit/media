import {
  MediaError,
  type DemuxAudioOptions,
  type DemuxAudioResult,
  type ExtractFramesOptions,
  type ExtractedFrame,
  type FilmstripOptions,
  type MediaCallOptions,
  type MediaInput,
  type VideoCapabilities,
  type VideoCodecAdapter,
  type VideoProbeResult,
  type VideoTrimOptions,
  type VideoTrimResult,
  type WasmSource,
} from "./types.js";
import {
  normalizeVideoBufferInput,
  setVideoWasmSource,
} from "./wasm-bridge.js";
import {
  accurateTrimWithAdapterOrFallback,
  decodeFramesWithAdapterOrWebCodecs,
  getVideoCapabilities as getCaps,
  registerVideoCodecAdapter as regAdapter,
} from "./webcodecs.js";
import {
  configureVideoRuntime,
  disposeVideoWorkers,
  runVideoOp,
} from "./worker-pool.js";

export { configureVideoRuntime, disposeVideoWorkers };

export async function initVideoWasm(source?: WasmSource): Promise<void> {
  setVideoWasmSource(source);
  await runVideoOp("init", { source });
}

export function registerVideoCodecAdapter(
  adapter: VideoCodecAdapter | null,
): void {
  regAdapter(adapter);
}

export async function getVideoCapabilities(): Promise<VideoCapabilities> {
  return getCaps();
}

export async function probeVideo(
  input: MediaInput,
  options?: MediaCallOptions,
): Promise<VideoProbeResult> {
  return runVideoOp<VideoProbeResult>(
    "probe",
    { input, limits: options?.limits },
    options?.signal,
  );
}

export async function trimVideo(
  input: MediaInput,
  options: VideoTrimOptions,
): Promise<VideoTrimResult> {
  const probe = await probeVideo(input, options);
  const runKeyframe = async (): Promise<VideoTrimResult> => {
    const bytes = await normalizeVideoBufferInput(input, options.limits);
    const trimmed = await runVideoOp<Uint8Array>(
      "trimKeyframe",
      {
        bytes,
        options: {
          startMs: options.startMs,
          endMs: options.endMs,
          includeAudio: options.includeAudio,
        },
      },
      options.signal,
    );
    const trimmedProbe = await probeVideo(trimmed);
    return {
      data: trimmed,
      container: trimmedProbe.container,
      modeUsed: "keyframe",
      actualStartMs: options.startMs,
      actualEndMs: options.startMs + trimmedProbe.durationMs,
      durationMs: trimmedProbe.durationMs,
      byteLength: trimmed.byteLength,
    };
  };

  if (options.mode === "accurate") {
    return accurateTrimWithAdapterOrFallback(
      input,
      probe,
      options,
      runKeyframe,
    );
  }
  return runKeyframe();
}

export async function extractVideoFrames(
  input: MediaInput,
  options: ExtractFramesOptions,
): Promise<readonly ExtractedFrame[]> {
  if (options.signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Frame extraction aborted.",
      true,
    );
  }
  const probe = await probeVideo(input, options);
  return decodeFramesWithAdapterOrWebCodecs(input, probe, options);
}

export async function* generateFilmstrip(
  input: MediaInput,
  options: FilmstripOptions,
): AsyncIterable<ExtractedFrame> {
  const frames = await extractVideoFrames(input, options);
  for (const frame of frames) {
    if (options.signal?.aborted) {
      throw new MediaError(
        "MD1005_ABORTED",
        "runtime",
        "Filmstrip generation aborted.",
        true,
      );
    }
    options.onFrame?.(frame);
    yield frame;
  }
}

export async function demuxAudioTrack(
  input: MediaInput,
  options?: DemuxAudioOptions,
): Promise<DemuxAudioResult> {
  const bytes = await normalizeVideoBufferInput(input, options?.limits);
  const trackIndex = options?.trackIndex ?? 0;
  const out = await runVideoOp<Uint8Array>(
    "demuxAudio",
    { bytes, trackIndex },
    options?.signal,
  );
  const audioProbe = await probeVideo(out);
  const track = audioProbe.audioTracks[0];
  return {
    data: out,
    container: "m4a",
    codec: track?.codec ?? "mp4a",
    durationMs: audioProbe.durationMs,
    sampleRate: track?.sampleRate ?? 48_000,
    channels: track?.channels ?? 2,
    byteLength: out.byteLength,
  };
}

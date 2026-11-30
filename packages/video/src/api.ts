import {
  MediaError,
  type AssignAudioOptions,
  type AssignAudioResult,
  type DemuxAudioOptions,
  type DemuxAudioResult,
  type ExportAnimationOptions,
  type ExportAnimationResult,
  type ExtractFramesOptions,
  type ExtractedFrame,
  type FilmstripOptions,
  type MediaCallOptions,
  type MediaInput,
  type SpliceVideoOptions,
  type SpliceVideoResult,
  type SubtitleCue,
  type SubtitleFormat,
  type VideoCapabilities,
  type VideoCodecAdapter,
  type VideoProbeResult,
  type VideoTimeSegment,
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
  encodeAudioForMp4Mux,
  getVideoCapabilities as getCaps,
  isRawPcmOrOggAudio,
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

export async function probeVideoStream(
  stream: ReadableStream<Uint8Array>,
  options?: MediaCallOptions & { readonly maxPrefixBytes?: number | undefined },
): Promise<VideoProbeResult> {
  const cap = options?.maxPrefixBytes ?? 2_097_152;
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
  return probeVideo(merged, options);
}

export async function spliceVideo(
  input: MediaInput,
  options: SpliceVideoOptions,
): Promise<SpliceVideoResult> {
  const bytes = await normalizeVideoBufferInput(input, options.limits);
  return runVideoOp<SpliceVideoResult>(
    "splice",
    {
      bytes,
      options: {
        keepSegments: options.keepSegments,
        removeSegments: options.removeSegments,
        includeAudio: options.includeAudio,
      },
    },
    options.signal,
  );
}

export async function parseSubtitles(
  text: string,
  format?: SubtitleFormat,
  options?: MediaCallOptions,
): Promise<readonly SubtitleCue[]> {
  return runVideoOp<readonly SubtitleCue[]>(
    "parseSubtitles",
    { text, format },
    options?.signal,
  );
}

export async function formatSubtitles(
  cues: readonly SubtitleCue[],
  format: SubtitleFormat = "vtt",
  options?: MediaCallOptions,
): Promise<string> {
  return runVideoOp<string>(
    "formatSubtitles",
    { cues, format },
    options?.signal,
  );
}

export async function remapSubtitles(
  cues: readonly SubtitleCue[],
  keptSegments: readonly VideoTimeSegment[],
  options?: MediaCallOptions,
): Promise<readonly SubtitleCue[]> {
  return runVideoOp<readonly SubtitleCue[]>(
    "remapSubtitles",
    { cues, keptSegments },
    options?.signal,
  );
}

export async function exportVideoAnimation(
  input: MediaInput | readonly ExtractedFrame[],
  options?: ExportAnimationOptions,
): Promise<ExportAnimationResult> {
  let frames: readonly ExtractedFrame[];
  if (Array.isArray(input)) {
    frames = input;
  } else {
    frames = await extractVideoFrames(input as MediaInput, {
      strategy: "uniform",
      count: 8,
      format: "raw-rgba",
      maxDimension: 480,
      signal: options?.signal,
      limits: options?.limits,
    });
  }
  const first = frames[0];
  if (!first) {
    throw new MediaError(
      "MD3005_INVALID_TRIM_RANGE",
      "video",
      "No frames available for animation export.",
      true,
    );
  }
  const frameLen = first.width * first.height * 4;
  const packed = new Uint8Array(frameLen * frames.length);
  let offset = 0;
  for (const f of frames) {
    if (f.data.byteLength === frameLen) {
      packed.set(f.data, offset);
    }
    offset += frameLen;
  }
  return runVideoOp<ExportAnimationResult>(
    "exportAnimation",
    {
      packedRgba: packed,
      width: first.width,
      height: first.height,
      options: {
        format: options?.format,
        fps: options?.fps,
        delayMs: options?.delayMs,
        maxBytes: options?.maxBytes,
      },
    },
    options?.signal,
  );
}

export async function assignAudioToVideo(
  videoInput: MediaInput,
  audioInput: MediaInput,
  options?: AssignAudioOptions,
): Promise<AssignAudioResult> {
  if (options?.signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Audio assignment aborted.",
      true,
    );
  }
  const videoBytes = await normalizeVideoBufferInput(
    videoInput,
    options?.limits,
  );
  let audioBytes = await normalizeVideoBufferInput(audioInput, options?.limits);
  if (isRawPcmOrOggAudio(audioBytes)) {
    audioBytes = await encodeAudioForMp4Mux(audioBytes, options);
  }
  return runVideoOp<AssignAudioResult>(
    "assignAudio",
    {
      videoBytes,
      audioBytes,
      options: {
        mode: options?.mode,
        fit: options?.fit,
        audioStartMs: options?.audioStartMs,
        audioOffsetMs: options?.audioOffsetMs,
        audioTrackIndex: options?.audioTrackIndex,
        language: options?.language,
      },
    },
    options?.signal,
  );
}

import {
  MediaError,
  type AssignAudioOptions,
  type AssignAudioResult,
  type CompressVideoOptions,
  type DemuxAudioOptions,
  type DemuxAudioResult,
  type ExportAnimationOptions,
  type ExportAnimationResult,
  type ExtractFramesOptions,
  type ExtractedFrame,
  type FilmstripOptions,
  type FrameQualityMetrics,
  type MediaCallOptions,
  type MediaInput,
  type SpliceVideoOptions,
  type SpliceVideoResult,
  type SubtitleBurnInOptions,
  type SubtitleCue,
  type SubtitleFormat,
  type SubtitleTimingIssue,
  type SubtitleValidationOptions,
  type SubtitleValidationResult,
  type VideoCapabilities,
  type VideoCodecAdapter,
  type VideoCompressResult,
  type VideoCompressionPlan,
  type VideoContactSheetOptions,
  type VideoContactSheetResult,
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
  compressVideoWithAdapterOrFallback,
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
  const serialized = source instanceof URL ? source.href : source;
  await runVideoOp("init", { source: serialized });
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
  const frames = await decodeFramesWithAdapterOrWebCodecs(
    input,
    probe,
    options,
  );
  const filter = options.qualityFilter;
  if (!filter || frames.length === 0) {
    return frames;
  }
  const scored: ExtractedFrame[] = [];
  for (const frame of frames) {
    if (frame.format === "raw-rgba") {
      const q = await evaluateFrameQuality(
        frame.data,
        frame.width,
        frame.height,
        filter,
      );
      scored.push({ ...frame, qualityMetrics: q });
    } else {
      scored.push(frame);
    }
  }
  const kept = scored.filter((f) => {
    const q = f.qualityMetrics;
    if (!q) return true;
    if (filter.skipBlackFrames !== false && q.isBlackFrame) return false;
    if (filter.skipBlurryFrames !== false && q.isBlurryFrame) return false;
    return true;
  });
  if (kept.length > 0 || filter.fallbackToBestFrame === false) {
    return kept;
  }
  const best = scored.reduce((a, b) =>
    (b.qualityMetrics?.sharpness ?? 0) > (a.qualityMetrics?.sharpness ?? 0)
      ? b
      : a,
  );
  return [best];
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
    options,
  );
}

export function validateSubtitles(
  cues: readonly SubtitleCue[],
  options?: SubtitleValidationOptions,
): SubtitleValidationResult {
  const minDur = Math.max(0, options?.minCueDurationMs ?? 200);
  const maxDur = options?.durationMs;
  const autoResolve = options?.autoResolveOverlaps === true;
  const issues: SubtitleTimingIssue[] = [];
  const resolved: SubtitleCue[] = cues.map((c) => ({ ...c }));

  for (let i = 0; i < resolved.length; i += 1) {
    const cue = resolved[i];
    if (!cue) continue;
    if (
      !Number.isFinite(cue.startMs) ||
      !Number.isFinite(cue.endMs) ||
      cue.startMs < 0 ||
      cue.endMs <= cue.startMs
    ) {
      issues.push({
        cueIndex: i,
        kind: "inverted-bounds",
        startMs: cue.startMs,
        endMs: cue.endMs,
        message: `Cue ${i} has inverted or negative bounds [${cue.startMs}, ${cue.endMs}].`,
      });
      if (autoResolve) {
        const start = Math.max(
          0,
          Number.isFinite(cue.startMs) ? cue.startMs : 0,
        );
        const end =
          Number.isFinite(cue.endMs) && cue.endMs > start
            ? cue.endMs
            : start + Math.max(100, minDur);
        resolved[i] = { ...cue, startMs: start, endMs: end };
      }
    } else if (cue.endMs - cue.startMs < minDur) {
      issues.push({
        cueIndex: i,
        kind: "too-short",
        startMs: cue.startMs,
        endMs: cue.endMs,
        message: `Cue ${i} duration ${cue.endMs - cue.startMs}ms is below minCueDurationMs ${minDur}ms.`,
      });
    }
    const curr = resolved[i];
    if (curr && maxDur !== undefined && curr.endMs > maxDur) {
      issues.push({
        cueIndex: i,
        kind: "out-of-bounds",
        startMs: curr.startMs,
        endMs: curr.endMs,
        message: `Cue ${i} endMs ${curr.endMs} exceeds video duration ${maxDur}ms.`,
      });
      if (autoResolve) {
        const end = maxDur;
        const start = Math.min(curr.startMs, Math.max(0, end - minDur));
        resolved[i] = { ...curr, startMs: start, endMs: end };
      }
    }
  }

  for (let i = 1; i < resolved.length; i += 1) {
    const prev = resolved[i - 1];
    const curr = resolved[i];
    if (!prev || !curr) continue;
    if (curr.startMs < prev.endMs) {
      issues.push({
        cueIndex: i,
        kind: "overlap",
        startMs: curr.startMs,
        endMs: prev.endMs,
        message: `Cue ${i} startMs (${curr.startMs}) overlaps cue ${i - 1} endMs (${prev.endMs}).`,
      });
      if (autoResolve) {
        const clamped = Math.max(curr.startMs, prev.startMs + 1);
        resolved[i - 1] = { ...prev, endMs: clamped };
        const nextStart = Math.max(curr.startMs, clamped);
        const nextEnd =
          curr.endMs > nextStart
            ? curr.endMs
            : nextStart + Math.max(100, minDur);
        resolved[i] = { ...curr, startMs: nextStart, endMs: nextEnd };
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    resolvedCues: resolved,
  };
}

function sanitizeCaptionPlainText(text: string): string {
  const stripped = text.replace(/<[^>]*>/g, "");
  let out = "";
  for (let i = 0; i < stripped.length; i += 1) {
    out += stripped.charCodeAt(i) < 32 ? " " : stripped[i];
  }
  return out.trim();
}

type Offscreen2dContextLike = {
  font: string;
  textAlign: string;
  textBaseline: string;
  fillStyle: string;
  readonly putImageData: (data: ImageData, dx: number, dy: number) => void;
  readonly measureText: (text: string) => { readonly width: number };
  readonly fillRect: (x: number, y: number, w: number, h: number) => void;
  readonly fillText: (text: string, x: number, y: number) => void;
  readonly getImageData: (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ) => ImageData;
};

export function burnSubtitlesOnFrame(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  text: string,
  options?: SubtitleBurnInOptions,
): Uint8ClampedArray {
  const OffscreenCtor = (
    globalThis as {
      readonly OffscreenCanvas?: new (
        w: number,
        h: number,
      ) => {
        getContext: (id: "2d") => Offscreen2dContextLike | null;
      };
    }
  ).OffscreenCanvas;
  if (typeof OffscreenCtor !== "function") {
    throw new MediaError(
      "MD3004_WEBCODECS_UNAVAILABLE",
      "video",
      "OffscreenCanvas 2D is required for subtitle burn-in.",
      true,
    );
  }
  const canvas = new OffscreenCtor(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new MediaError(
      "MD3004_WEBCODECS_UNAVAILABLE",
      "video",
      "Canvas 2D context unavailable.",
      true,
    );
  }
  const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(imgData, 0, 0);

  const safeText = sanitizeCaptionPlainText(text);
  if (safeText.length > 0) {
    const fontSize =
      options?.fontSizePx ?? Math.max(14, Math.round(height * 0.045));
    const margin = options?.marginPx ?? Math.round(height * 0.05);
    const y = options?.position === "top" ? margin + fontSize : height - margin;
    ctx.font = `600 ${fontSize}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    const metrics = ctx.measureText(safeText);
    const boxW = Math.min(width - 16, metrics.width + 20);
    const boxH = fontSize + 10;
    ctx.fillStyle = options?.backgroundColor ?? "rgba(0, 0, 0, 0.72)";
    ctx.fillRect((width - boxW) / 2, y - boxH + 4, boxW, boxH);
    ctx.fillStyle = options?.textColor ?? "#ffffff";
    ctx.fillText(safeText, width / 2, y);
  }

  return ctx.getImageData(0, 0, width, height).data;
}

export async function evaluateFrameQuality(
  rgba: Uint8Array,
  width: number,
  height: number,
  filter?: ExtractFramesOptions["qualityFilter"],
): Promise<FrameQualityMetrics> {
  return runVideoOp<FrameQualityMetrics>("evaluateFrameQuality", {
    rgba,
    width,
    height,
    filter,
  });
}

export async function buildVideoContactSheet(
  input: MediaInput,
  options?: VideoContactSheetOptions,
): Promise<VideoContactSheetResult> {
  const frames = await extractVideoFrames(input, {
    strategy: options?.strategy ?? "uniform",
    count: options?.count ?? 8,
    format: "raw-rgba",
    maxDimension: options?.cellMaxDimension ?? 240,
    qualityFilter: options?.qualityFilter,
    signal: options?.signal,
    limits: options?.limits,
  });
  if (frames.length === 0) {
    throw new MediaError(
      "MD3001_INVALID_CONTAINER",
      "video",
      "No frames extracted for contact sheet.",
      true,
    );
  }
  const totalBytes = frames.reduce((acc, f) => acc + f.data.byteLength, 0);
  const packed = new Uint8Array(totalBytes);
  let pos = 0;
  for (const f of frames) {
    packed.set(f.data, pos);
    pos += f.data.byteLength;
  }
  return runVideoOp<VideoContactSheetResult>(
    "buildContactSheet",
    {
      packedRgba: packed,
      options: {
        columns: options?.columns,
        cellMaxDimension: options?.cellMaxDimension,
        gapPx: options?.gapPx,
        showTimestamps: options?.showTimestamps,
        tiles: frames.map((f) => ({
          timestampMs: f.timestampMs,
          width: f.width,
          height: f.height,
        })),
      },
    },
    options,
  );
}

export async function compressVideo(
  input: MediaInput,
  options: CompressVideoOptions = {},
): Promise<VideoCompressResult> {
  if (options.signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Operation aborted.",
      true,
    );
  }
  const bytes = await normalizeVideoBufferInput(input, options.limits);
  const plan = await runVideoOp<VideoCompressionPlan>(
    "planCompress",
    {
      bytes,
      options: {
        preset: options.preset,
        maxWidth: options.maxWidth,
        maxHeight: options.maxHeight,
        targetFps: options.targetFps,
        targetBitrateBps: options.targetBitrateBps,
        skipIfSmallerOrEqual: options.skipIfSmallerOrEqual,
      },
    },
    options,
  );
  if (!plan.needsTranscode || plan.status === "skipped_no_upscale") {
    return {
      data: bytes,
      bytes,
      mimeType: plan.sourceMimeType ?? "video/mp4",
      width: plan.sourceWidth,
      height: plan.sourceHeight,
      originalWidth: plan.sourceWidth,
      originalHeight: plan.sourceHeight,
      originalBytes: bytes.byteLength,
      outputBytes: bytes.byteLength,
      byteLength: bytes.byteLength,
      targetFps: plan.targetFps,
      targetBitrateBps: plan.targetBitrateBps,
      status: "skipped_no_upscale",
      upscalePrevented: plan.upscalePrevented,
      transcoded: false,
    };
  }
  return compressVideoWithAdapterOrFallback(bytes, plan, options);
}

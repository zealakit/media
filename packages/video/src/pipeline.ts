import { assignAudioToVideo, spliceVideo, trimVideo } from "./api.js";
import {
  MediaError,
  type AssignAudioOptions,
  type MediaCallOptions,
  type MediaInput,
  type SpliceVideoOptions,
  type SpliceVideoResult,
  type SubtitleCue,
  type VideoTrimOptions,
} from "./types.js";

export type VideoPipelineStep =
  | { readonly op: "trim"; readonly options: VideoTrimOptions }
  | { readonly op: "splice"; readonly options: SpliceVideoOptions }
  | {
      readonly op: "assignAudio";
      readonly audioInput: MediaInput;
      readonly options?: AssignAudioOptions | undefined;
    }
  | {
      readonly op: "muxSubtitles";
      readonly cues: readonly SubtitleCue[];
      readonly language?: string | undefined;
    };

export async function runVideoPipeline(
  input: MediaInput,
  steps: readonly VideoPipelineStep[],
  options?: MediaCallOptions,
): Promise<SpliceVideoResult> {
  const signal = options?.signal;
  if (signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Pipeline aborted.",
      true,
    );
  }
  const startedAt = Date.now();
  const totalSteps = Math.max(1, steps.length);
  options?.onProgress?.({
    jobId: 0,
    stage: "pipeline:start",
    completedSteps: 0,
    totalSteps,
    progress: 0,
    elapsedMs: 0,
  });

  let currentInput: MediaInput = input;
  let lastResult: SpliceVideoResult | null = null;

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    if (!step) continue;
    if (signal?.aborted) {
      throw new MediaError(
        "MD1005_ABORTED",
        "runtime",
        "Pipeline aborted.",
        true,
      );
    }

    if (step.op === "trim") {
      const res = await trimVideo(currentInput, {
        ...step.options,
        signal,
        limits: step.options.limits ?? options?.limits,
        timeoutMs: step.options.timeoutMs ?? options?.timeoutMs,
      });
      lastResult = {
        data: res.data,
        keptSegments: [{ startMs: res.actualStartMs, endMs: res.actualEndMs }],
        durationMs: res.durationMs,
        byteLength: res.byteLength,
      };
      currentInput = res.data;
    } else if (step.op === "splice") {
      const res = await spliceVideo(currentInput, {
        ...step.options,
        signal,
        limits: step.options.limits ?? options?.limits,
        timeoutMs: step.options.timeoutMs ?? options?.timeoutMs,
      });
      lastResult = res;
      currentInput = res.data;
    } else if (step.op === "assignAudio") {
      const res = await assignAudioToVideo(currentInput, step.audioInput, {
        ...step.options,
        signal,
        limits: step.options?.limits ?? options?.limits,
        timeoutMs: step.options?.timeoutMs ?? options?.timeoutMs,
      });
      lastResult = {
        data: res.data,
        keptSegments: [{ startMs: 0, endMs: res.durationMs }],
        durationMs: res.durationMs,
        byteLength: res.byteLength,
      };
      currentInput = res.data;
    } else if (step.op === "muxSubtitles") {
      throw new MediaError(
        "MD3003_CODEC_UNSUPPORTED",
        "video",
        "Soft-track subtitle muxing in runVideoPipeline requires an external container muxer; use parseSubtitles/validateSubtitles/remapSubtitles or burnSubtitlesOnFrame.",
        true,
      );
    }

    options?.onProgress?.({
      jobId: 0,
      stage: `pipeline:${step.op}`,
      completedSteps: i + 1,
      totalSteps,
      progress: (i + 1) / totalSteps,
      bytesProcessed: lastResult?.byteLength,
      elapsedMs: Math.max(0, Date.now() - startedAt),
    });
  }

  options?.onProgress?.({
    jobId: 0,
    stage: "pipeline:complete",
    completedSteps: totalSteps,
    totalSteps,
    progress: 1,
    bytesProcessed: lastResult?.byteLength,
    elapsedMs: Math.max(0, Date.now() - startedAt),
  });

  if (lastResult === null) {
    throw new MediaError(
      "MD3005_INVALID_TRIM_RANGE",
      "video",
      "Video pipeline requires at least one step.",
      true,
    );
  }
  return lastResult;
}

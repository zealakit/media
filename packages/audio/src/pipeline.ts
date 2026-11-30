import {
  convertAudio,
  enhanceSpeech,
  normalizeAudio,
  probeAudio,
  trimSilence,
} from "./api.js";
import {
  MediaError,
  type ConvertAudioOptions,
  type ConvertAudioResult,
  type MediaCallOptions,
  type MediaInput,
  type NormalizeAudioOptions,
  type SpeechEnhanceOptions,
  type TrimSilenceOptions,
} from "./types.js";

export type AudioPipelineStep =
  | {
      readonly op: "trimSilence";
      readonly options?: TrimSilenceOptions | undefined;
    }
  | {
      readonly op: "enhanceSpeech";
      readonly options?: SpeechEnhanceOptions | undefined;
    }
  | {
      readonly op: "normalize";
      readonly options?: NormalizeAudioOptions | undefined;
    }
  | { readonly op: "convert"; readonly options: ConvertAudioOptions };

export async function runAudioPipeline(
  input: MediaInput,
  steps: readonly AudioPipelineStep[],
  options?: MediaCallOptions,
): Promise<ConvertAudioResult> {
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
  let lastResult: ConvertAudioResult | null = null;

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

    if (step.op === "trimSilence") {
      const res = await trimSilence(currentInput, {
        ...step.options,
        signal,
        limits: step.options?.limits ?? options?.limits,
        timeoutMs: step.options?.timeoutMs ?? options?.timeoutMs,
      });
      lastResult = res;
      currentInput = res.data;
    } else if (step.op === "enhanceSpeech") {
      const res = await enhanceSpeech(currentInput, {
        ...step.options,
        signal,
        limits: step.options?.limits ?? options?.limits,
        timeoutMs: step.options?.timeoutMs ?? options?.timeoutMs,
      });
      const probed = await probeAudio(res.data, { signal });
      lastResult = {
        data: res.data,
        format: res.format,
        durationMs: res.measurement.durationMs,
        sampleRate: probed.sampleRate,
        channels: probed.channels,
        byteLength: res.byteLength,
      };
      currentInput = res.data;
    } else if (step.op === "normalize") {
      const res = await normalizeAudio(currentInput, {
        ...step.options,
        signal,
        limits: step.options?.limits ?? options?.limits,
        timeoutMs: step.options?.timeoutMs ?? options?.timeoutMs,
      });
      const probed = await probeAudio(res.data, { signal });
      lastResult = {
        data: res.data,
        format: res.format,
        durationMs: res.measurement.durationMs,
        sampleRate: probed.sampleRate,
        channels: probed.channels,
        byteLength: res.byteLength,
      };
      currentInput = res.data;
    } else if (step.op === "convert") {
      const res = await convertAudio(currentInput, {
        ...step.options,
        signal,
        limits: step.options.limits ?? options?.limits,
        timeoutMs: step.options.timeoutMs ?? options?.timeoutMs,
      });
      lastResult = res;
      currentInput = res.data;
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
    return convertAudio(currentInput, {
      format: "wav",
      signal,
      limits: options?.limits,
      timeoutMs: options?.timeoutMs,
    });
  }
  return lastResult;
}

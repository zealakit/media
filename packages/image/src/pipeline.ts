import { optimizeImageForAi, transformImage } from "./api.js";
import {
  MediaError,
  type CropRect,
  type ImageAdjustments,
  type ImageFormat,
  type ImagePipelineOptions,
  type ImageRedactionRegion,
  type ImageTransformOptions,
  type ImageTransformResult,
  type MediaInput,
  type MetadataPolicy,
  type OptimizeForAiOptions,
  type ResizeOptions,
  type WatermarkOptions,
} from "./types.js";

export type ImagePipelineStep =
  | { readonly op: "orient" }
  | { readonly op: "crop"; readonly rect: CropRect }
  | { readonly op: "resize"; readonly options: ResizeOptions }
  | { readonly op: "adjust"; readonly adjustments: ImageAdjustments }
  | { readonly op: "redact"; readonly regions: readonly ImageRedactionRegion[] }
  | { readonly op: "watermark"; readonly watermark: WatermarkOptions }
  | { readonly op: "metadata"; readonly policy: MetadataPolicy }
  | {
      readonly op: "encode";
      readonly format: ImageFormat;
      readonly quality?: number | undefined;
    }
  | {
      readonly op: "optimizeForAi";
      readonly options?: OptimizeForAiOptions | undefined;
    };

function isMutableOptionsConflict(
  pending: {
    crop?: CropRect | undefined;
    resize?: ResizeOptions | undefined;
    adjustments?: ImageAdjustments | undefined;
    redactions?: ImageRedactionRegion[] | undefined;
    watermark?: WatermarkOptions | undefined;
    metadata?: MetadataPolicy | undefined;
    format?: ImageFormat | undefined;
    quality?: number | undefined;
  },
  step: ImagePipelineStep,
): boolean {
  if (step.op === "crop" && (pending.crop || pending.resize)) return true;
  if (step.op === "resize" && pending.resize) return true;
  if (step.op === "watermark" && pending.watermark) return true;
  if (step.op === "encode" && pending.format) return true;
  return false;
}

export async function runImagePipeline(
  input: MediaInput,
  options: ImagePipelineOptions,
): Promise<ImageTransformResult> {
  const {
    steps,
    signal,
    onProgress,
    worker,
    transferInput,
    limits,
    timeoutMs,
  } = options;
  if (signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Pipeline aborted.",
      true,
    );
  }
  if (steps.length === 0) {
    return transformImage(input, {
      signal,
      onProgress,
      worker,
      transferInput,
      limits,
      timeoutMs,
    });
  }

  const startedAt = Date.now();
  const totalSteps = steps.length;
  onProgress?.({
    jobId: 0,
    stage: "pipeline:start",
    completedSteps: 0,
    totalSteps,
    progress: 0,
    elapsedMs: 0,
  });

  let currentInput: MediaInput = input;
  let lastResult: ImageTransformResult | null = null;
  let pending: {
    autoOrient?: boolean | undefined;
    crop?: CropRect | undefined;
    resize?: ResizeOptions | undefined;
    adjustments?: ImageAdjustments | undefined;
    redactions?: ImageRedactionRegion[] | undefined;
    watermark?: WatermarkOptions | undefined;
    metadata?: MetadataPolicy | undefined;
    format?: ImageFormat | undefined;
    quality?: number | undefined;
  } = {};
  let hasPending = false;

  const flushPending = async (completedSteps: number): Promise<void> => {
    if (!hasPending) return;
    if (signal?.aborted) {
      throw new MediaError(
        "MD1005_ABORTED",
        "runtime",
        "Pipeline aborted.",
        true,
      );
    }
    const opts: ImageTransformOptions = {
      autoOrient: pending.autoOrient,
      crop: pending.crop,
      resize: pending.resize,
      adjustments: pending.adjustments,
      redactions: pending.redactions,
      watermark: pending.watermark,
      metadata: pending.metadata,
      format: pending.format,
      quality: pending.quality,
      signal,
      worker,
      transferInput,
      limits,
      timeoutMs,
    };
    lastResult = await transformImage(currentInput, opts);
    currentInput = lastResult.data;
    pending = {};
    hasPending = false;
    onProgress?.({
      jobId: 0,
      stage: "pipeline:step",
      completedSteps,
      totalSteps,
      progress: Math.min(1, completedSteps / totalSteps),
      bytesProcessed: lastResult.byteLength,
      elapsedMs: Math.max(0, Date.now() - startedAt),
    });
  };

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

    if (step.op === "optimizeForAi") {
      await flushPending(i);
      const aiRes = await optimizeImageForAi(currentInput, {
        ...step.options,
        signal,
        worker,
        transferInput,
        limits,
        timeoutMs,
      });
      lastResult = aiRes;
      currentInput = aiRes.data;
      onProgress?.({
        jobId: 0,
        stage: "pipeline:optimizeForAi",
        completedSteps: i + 1,
        totalSteps,
        progress: Math.min(1, (i + 1) / totalSteps),
        bytesProcessed: aiRes.byteLength,
        elapsedMs: Math.max(0, Date.now() - startedAt),
      });
      continue;
    }

    if (hasPending && isMutableOptionsConflict(pending, step)) {
      await flushPending(i);
    }

    hasPending = true;
    switch (step.op) {
      case "orient":
        pending.autoOrient = true;
        break;
      case "crop":
        pending.crop = step.rect;
        break;
      case "resize":
        pending.resize = step.options;
        break;
      case "adjust":
        pending.adjustments = { ...pending.adjustments, ...step.adjustments };
        break;
      case "redact":
        pending.redactions = [...(pending.redactions ?? []), ...step.regions];
        break;
      case "watermark":
        pending.watermark = step.watermark;
        break;
      case "metadata":
        pending.metadata = step.policy;
        break;
      case "encode":
        pending.format = step.format;
        pending.quality = step.quality;
        break;
    }
  }

  await flushPending(totalSteps);
  onProgress?.({
    jobId: 0,
    stage: "pipeline:complete",
    completedSteps: totalSteps,
    totalSteps,
    progress: 1,
    bytesProcessed: lastResult?.byteLength,
    elapsedMs: Math.max(0, Date.now() - startedAt),
  });

  if (lastResult === null) {
    return transformImage(currentInput, { signal, limits, timeoutMs });
  }
  return lastResult;
}

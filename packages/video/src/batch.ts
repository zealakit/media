import {
  MediaError,
  type MediaBatchItemResult,
  type MediaBatchOptions,
  type MediaBatchResult,
  type MediaCallOptions,
  type MediaInput,
} from "./types.js";

function toMediaError(err: unknown): MediaError {
  if (err instanceof MediaError) return err;
  return new MediaError(
    "MD1004_WASM_TRAP",
    "runtime",
    err instanceof Error ? err.message : String(err),
    false,
  );
}

export async function runVideoBatch<T>(
  inputs: readonly MediaInput[],
  fn: (input: MediaInput, options: MediaCallOptions) => Promise<T>,
  options?: MediaBatchOptions,
): Promise<MediaBatchResult<T>> {
  const startedAt = Date.now();
  const totalCount = inputs.length;
  const results: MediaBatchItemResult<T>[] = Array.from({ length: totalCount });
  const concurrency = Math.max(1, options?.concurrency ?? 2);
  const failFast = options?.failFast === true;

  if (options?.signal?.aborted) {
    for (let i = 0; i < totalCount; i += 1) {
      results[i] = {
        index: i,
        ok: false,
        error: new MediaError(
          "MD1005_ABORTED",
          "runtime",
          "Batch aborted.",
          true,
        ),
      };
    }
    return {
      totalCount,
      succeededCount: 0,
      failedCount: totalCount,
      elapsedMs: Math.max(0, Date.now() - startedAt),
      results,
    };
  }

  const batchController = new AbortController();
  const onOuterAbort = (): void => {
    batchController.abort();
  };
  options?.signal?.addEventListener("abort", onOuterAbort, { once: true });

  let nextIdx = 0;
  let completed = 0;
  let succeededCount = 0;
  let failedCount = 0;
  let lastProgressAt = 0;

  options?.onProgress?.({
    jobId: 0,
    stage: "batch:start",
    completedSteps: 0,
    totalSteps: totalCount,
    progress: totalCount === 0 ? 1 : 0,
    elapsedMs: 0,
  });

  const emitProgress = (force = false): void => {
    if (!options?.onProgress) return;
    const now = Date.now();
    if (!force && now - lastProgressAt < 50) return;
    lastProgressAt = now;
    options.onProgress({
      jobId: 0,
      stage: "batch:item",
      completedSteps: completed,
      totalSteps: totalCount,
      progress: totalCount === 0 ? 1 : completed / totalCount,
      elapsedMs: Math.max(0, now - startedAt),
    });
  };

  const workerLoop = async (): Promise<void> => {
    while (true) {
      const idx = nextIdx;
      nextIdx += 1;
      if (idx >= totalCount) return;

      const input = inputs[idx];
      if (!input) continue;

      if (batchController.signal.aborted) {
        results[idx] = {
          index: idx,
          ok: false,
          error: new MediaError(
            "MD1005_ABORTED",
            "runtime",
            "Batch item aborted.",
            true,
          ),
        };
        failedCount += 1;
        completed += 1;
        emitProgress(false);
        continue;
      }

      try {
        const value = await fn(input, {
          signal: batchController.signal,
          limits: options?.limits,
          timeoutMs: options?.timeoutMs,
        });
        results[idx] = { index: idx, ok: true, value };
        succeededCount += 1;
      } catch (err) {
        results[idx] = { index: idx, ok: false, error: toMediaError(err) };
        failedCount += 1;
        if (failFast) {
          batchController.abort();
        }
      } finally {
        completed += 1;
        emitProgress(false);
      }
    }
  };

  try {
    const workers = Array.from(
      { length: Math.min(concurrency, Math.max(1, totalCount)) },
      () => workerLoop(),
    );
    await Promise.all(workers);
  } finally {
    options?.signal?.removeEventListener("abort", onOuterAbort);
  }

  emitProgress(true);
  return {
    totalCount,
    succeededCount,
    failedCount,
    elapsedMs: Math.max(0, Date.now() - startedAt),
    results,
  };
}

import { MediaError, type MediaRuntimeConfig } from "./types.js";
import { dispatchVideoWorkerOp } from "./worker/index.js";

let runtimeConfig: MediaRuntimeConfig = {
  worker: "auto",
  maxWorkers: 2,
  idleTimeoutMs: 30_000,
};

export function configureVideoRuntime(config: MediaRuntimeConfig): void {
  runtimeConfig = { ...runtimeConfig, ...config };
}

export function getVideoRuntimeConfig(): MediaRuntimeConfig {
  return runtimeConfig;
}

export async function disposeVideoWorkers(): Promise<void> {
  // Active in-process worker pool cleanup hook
}

export async function runVideoOp<T>(
  op: string,
  payload: unknown,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Video operation aborted.",
      true,
    );
  }
  const result = await dispatchVideoWorkerOp(op, payload);
  if (signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Video operation aborted.",
      true,
    );
  }
  return result as T;
}

import { MediaError, type MediaRuntimeConfig } from "./types.js";
import { dispatchAudioWorkerOp } from "./worker/index.js";

let runtimeConfig: MediaRuntimeConfig = {
  worker: "auto",
  maxWorkers: 2,
  idleTimeoutMs: 30_000,
};

export function configureAudioRuntime(config: MediaRuntimeConfig): void {
  runtimeConfig = { ...runtimeConfig, ...config };
}

export function getAudioRuntimeConfig(): MediaRuntimeConfig {
  return runtimeConfig;
}

export async function disposeAudioWorkers(): Promise<void> {
  // Worker pool cleanup hook
}

export async function runAudioOp<T>(
  op: string,
  payload: unknown,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Audio operation aborted.",
      true,
    );
  }
  const result = await dispatchAudioWorkerOp(op, payload);
  if (signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Audio operation aborted.",
      true,
    );
  }
  return result as T;
}

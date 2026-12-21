import {
  MediaError,
  type MediaCallOptions,
  type MediaProgressEvent,
  type MediaRuntimeConfig,
} from "./types.js";
import { dispatchVideoWorkerOp } from "./worker/index.js";

let runtimeConfig: MediaRuntimeConfig = {
  worker: "auto",
  maxWorkers: 2,
  idleTimeoutMs: 30_000,
  maxQueuedJobs: 64,
  backpressureStrategy: "queue",
  maxMemoryBytes: 512 * 1024 * 1024,
  defaultTimeoutMs: 0,
};

let nextJobId = 1;
let activeCount = 0;
let reservedMemoryBytes = 0;

type QueuedVideoJob = {
  readonly run: () => void;
  readonly cancel: (err: MediaError) => void;
};
const waitQueue: QueuedVideoJob[] = [];

export function configureVideoRuntime(config: MediaRuntimeConfig): void {
  runtimeConfig = { ...runtimeConfig, ...config };
}

export function getVideoRuntimeConfig(): MediaRuntimeConfig {
  return runtimeConfig;
}

type VideoWorkerResponse =
  | { readonly id: number; readonly ok: true; readonly result: unknown }
  | {
      readonly id: number;
      readonly ok: false;
      readonly error: {
        readonly code?: string | undefined;
        readonly domain?: string | undefined;
        readonly message?: string | undefined;
        readonly recoverable?: boolean | undefined;
        readonly details?: Readonly<Record<string, unknown>> | undefined;
      };
    };

type BrowserWorkerInstance = {
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
  terminate: () => void;
  onmessage: ((ev: { readonly data: VideoWorkerResponse }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
};

let activeWorker: BrowserWorkerInstance | null = null;
let workersDisabledByCsp = false;
let lastInitSource: unknown;
const pendingWorkerRpcs = new Map<
  number,
  {
    readonly resolve: (val: unknown) => void;
    readonly reject: (err: unknown) => void;
  }
>();

function serializeInitPayload(payload: unknown): unknown {
  if (payload && typeof payload === "object" && "source" in payload) {
    const src = (payload as { readonly source?: unknown }).source;
    if (src instanceof URL) {
      return { ...(payload as Record<string, unknown>), source: src.href };
    }
  }
  return payload;
}

function getOrSpawnBrowserWorker(): BrowserWorkerInstance | null {
  if (runtimeConfig.worker === false || workersDisabledByCsp) return null;
  const ctor = (
    globalThis as {
      readonly Worker?: new (
        url: URL | string,
        opts?: { readonly type: "module" },
      ) => BrowserWorkerInstance;
    }
  ).Worker;
  if (typeof ctor !== "function") return null;
  if (activeWorker !== null) return activeWorker;
  const url =
    runtimeConfig.workerUrl ??
    new URL("./worker/browser-worker.js", import.meta.url);
  let w: BrowserWorkerInstance;
  try {
    w = new ctor(url, { type: "module" });
  } catch {
    workersDisabledByCsp = true;
    return null;
  }
  w.onmessage = (ev) => {
    const msg = ev.data;
    const pending = pendingWorkerRpcs.get(msg.id);
    if (!pending) return;
    pendingWorkerRpcs.delete(msg.id);
    if (msg.ok) {
      pending.resolve(msg.result);
    } else {
      pending.reject(
        new MediaError(
          (msg.error?.code as MediaError["code"]) ?? "MD1004_WASM_TRAP",
          (msg.error?.domain as MediaError["domain"]) ?? "video",
          msg.error?.message ?? "Video worker error.",
          msg.error?.recoverable ?? false,
          msg.error?.details ?? {},
        ),
      );
    }
  };
  w.onerror = () => {
    const err = new MediaError(
      "MD1004_WASM_TRAP",
      "video",
      "Video worker crashed.",
      false,
    );
    for (const [id, pending] of pendingWorkerRpcs.entries()) {
      pendingWorkerRpcs.delete(id);
      pending.reject(err);
    }
    w.terminate();
    if (activeWorker === w) activeWorker = null;
  };
  activeWorker = w;
  if (lastInitSource !== undefined) {
    w.postMessage({ id: 0, op: "init", payload: { source: lastInitSource } });
  }
  return w;
}

export async function disposeVideoWorkers(): Promise<void> {
  while (waitQueue.length > 0) {
    const item = waitQueue.shift();
    item?.cancel(
      new MediaError("MD1005_ABORTED", "runtime", "Workers disposed.", true),
    );
  }
  const abortErr = new MediaError(
    "MD1005_ABORTED",
    "runtime",
    "Workers disposed.",
    true,
  );
  for (const [id, pending] of pendingWorkerRpcs.entries()) {
    pendingWorkerRpcs.delete(id);
    pending.reject(abortErr);
  }
  if (activeWorker !== null) {
    activeWorker.terminate();
    activeWorker = null;
  }
}

function getMaxConcurrency(): number {
  const cap = runtimeConfig.maxConcurrency ?? runtimeConfig.maxWorkers;
  return typeof cap === "number" && cap >= 1 ? cap : 2;
}

function estimatePayloadBytes(payload: unknown): number {
  if (payload instanceof Uint8Array) return payload.byteLength;
  if (payload && typeof payload === "object") {
    const rec = payload as Record<string, unknown>;
    let sum = 0;
    for (const v of Object.values(rec)) {
      if (v instanceof Uint8Array) sum += v.byteLength;
    }
    return sum;
  }
  return 0;
}

export async function runVideoOp<T>(
  op: string,
  payload: unknown,
  signalOrOptions?: AbortSignal | MediaCallOptions,
): Promise<T> {
  const options: MediaCallOptions | undefined =
    signalOrOptions !== undefined && "aborted" in signalOrOptions
      ? { signal: signalOrOptions }
      : (signalOrOptions as MediaCallOptions | undefined);

  const signal = options?.signal;
  if (signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Video operation aborted.",
      true,
    );
  }

  const maxConcurrency = getMaxConcurrency();
  const maxQueuedJobs = runtimeConfig.maxQueuedJobs ?? 64;
  const maxMemoryBytes = runtimeConfig.maxMemoryBytes ?? 512 * 1024 * 1024;
  const backpressure = runtimeConfig.backpressureStrategy ?? "queue";
  const timeoutMs = options?.timeoutMs ?? runtimeConfig.defaultTimeoutMs ?? 0;
  const payloadBytes = estimatePayloadBytes(payload);

  if (
    payloadBytes > 0 &&
    maxMemoryBytes > 0 &&
    reservedMemoryBytes + payloadBytes > maxMemoryBytes
  ) {
    throw new MediaError(
      "MD1008_CONCURRENCY_LIMIT_EXCEEDED",
      "runtime",
      `In-flight video memory reservation ${reservedMemoryBytes + payloadBytes} exceeds maxMemoryBytes=${maxMemoryBytes}.`,
      true,
      {
        activeJobs: activeCount,
        queuedJobs: waitQueue.length,
        maxMemoryBytes,
      },
    );
  }

  if (
    (backpressure === "reject" && activeCount >= maxConcurrency) ||
    waitQueue.length >= maxQueuedJobs
  ) {
    throw new MediaError(
      "MD1008_CONCURRENCY_LIMIT_EXCEEDED",
      "runtime",
      `Video worker queue saturated (active=${activeCount}, queued=${waitQueue.length}).`,
      true,
      {
        activeJobs: activeCount,
        queuedJobs: waitQueue.length,
        maxMemoryBytes,
      },
    );
  }

  const jobId = nextJobId;
  nextJobId += 1;
  const startedAt = Date.now();
  const emit = (stage: string, progress: number, completed: number): void => {
    if (!options?.onProgress) return;
    const evt: MediaProgressEvent = {
      jobId,
      stage,
      completedSteps: completed,
      totalSteps: 1,
      progress,
      bytesTotal: payloadBytes > 0 ? payloadBytes : undefined,
      elapsedMs: Math.max(0, Date.now() - startedAt),
    };
    options.onProgress(evt);
  };

  reservedMemoryBytes += payloadBytes;

  if (activeCount >= maxConcurrency) {
    emit("queued", 0, 0);
    await new Promise<void>((resolve, reject) => {
      const listenerAc = new AbortController();
      const entry: QueuedVideoJob = {
        run: () => {
          listenerAc.abort();
          resolve();
        },
        cancel: (err) => {
          listenerAc.abort();
          reject(err);
        },
      };
      signal?.addEventListener(
        "abort",
        () => {
          const idx = waitQueue.indexOf(entry);
          if (idx !== -1) waitQueue.splice(idx, 1);
          reject(
            new MediaError(
              "MD1005_ABORTED",
              "runtime",
              "Video operation aborted.",
              true,
            ),
          );
        },
        { once: true, signal: listenerAc.signal },
      );
      waitQueue.push(entry);
    }).catch((err) => {
      reservedMemoryBytes = Math.max(0, reservedMemoryBytes - payloadBytes);
      throw err;
    });
  } else {
    emit("start", 0, 0);
  }

  activeCount += 1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (signal?.aborted) {
      throw new MediaError(
        "MD1005_ABORTED",
        "runtime",
        "Video operation aborted.",
        true,
      );
    }
    const serializedPayload =
      op === "init" ? serializeInitPayload(payload) : payload;
    if (
      op === "init" &&
      serializedPayload &&
      typeof serializedPayload === "object"
    ) {
      lastInitSource = (serializedPayload as { readonly source?: unknown })
        .source;
    }
    const useWorker = options?.worker !== false;
    const worker = useWorker ? getOrSpawnBrowserWorker() : null;
    const work =
      worker !== null
        ? new Promise<unknown>((resolve, reject) => {
            pendingWorkerRpcs.set(jobId, { resolve, reject });
            worker.postMessage({ id: jobId, op, payload: serializedPayload });
          })
        : dispatchVideoWorkerOp(op, serializedPayload);
    const result =
      timeoutMs > 0
        ? await Promise.race([
            work,
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => {
                if (worker !== null && activeWorker === worker) {
                  const timeoutErr = new MediaError(
                    "MD1009_OPERATION_TIMEOUT",
                    "runtime",
                    `Video job ${jobId} timed out after ${timeoutMs} ms.`,
                    true,
                    { jobId, timeoutMs, stage: op },
                  );
                  for (const [id, pending] of pendingWorkerRpcs.entries()) {
                    pendingWorkerRpcs.delete(id);
                    pending.reject(timeoutErr);
                  }
                  worker.terminate();
                  activeWorker = null;
                }
                reject(
                  new MediaError(
                    "MD1009_OPERATION_TIMEOUT",
                    "runtime",
                    `Video job ${jobId} timed out after ${timeoutMs} ms.`,
                    true,
                    { jobId, timeoutMs, stage: op },
                  ),
                );
              }, timeoutMs);
              if (
                typeof (timer as { unref?: () => void }).unref === "function"
              ) {
                (timer as { unref: () => void }).unref();
              }
            }),
          ])
        : await work;

    if (signal?.aborted) {
      throw new MediaError(
        "MD1005_ABORTED",
        "runtime",
        "Video operation aborted.",
        true,
      );
    }
    emit("complete", 1, 1);
    return result as T;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    pendingWorkerRpcs.delete(jobId);
    activeCount = Math.max(0, activeCount - 1);
    reservedMemoryBytes = Math.max(0, reservedMemoryBytes - payloadBytes);
    const next = waitQueue.shift();
    if (next) next.run();
  }
}

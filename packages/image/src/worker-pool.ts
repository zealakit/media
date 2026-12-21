import type { Transferable as NodeTransferable } from "node:worker_threads";
import { MediaError } from "./types.js";
import type { MediaProgressEvent, MediaRuntimeConfig } from "./types.js";
import {
  getImageWasmSources,
  runAnalyzeWasm,
  runCompositeGridWasm,
  runCompressWasm,
  runDecodeRgbaWasm,
  runProbeWasm,
  runRasterizeSvgWasm,
  runRedactImageWasm,
  runTransformWasm,
} from "./wasm-bridge.js";
import type {
  ImageWorkerRequest,
  ImageWorkerResponse,
} from "./worker/index.js";

type WorkerHandle = {
  readonly postMessage: (
    msg: unknown,
    transfer?: readonly Transferable[],
  ) => void;
  readonly terminate: () => Promise<number> | void;
  readonly onMessage: (cb: (msg: ImageWorkerResponse) => void) => void;
  readonly onError: (cb: (err: unknown) => void) => void;
};

type PooledWorker = {
  readonly handle: WorkerHandle;
  busy: boolean;
  activeJobId: number | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
};

type PendingJob = {
  readonly jobId: number;
  readonly req: ImageWorkerRequest;
  readonly transfer: readonly Transferable[];
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((event: MediaProgressEvent) => void) | undefined;
  readonly timeoutMs: number;
  readonly reservedBytes: number;
  readonly enqueuedAt: number;
  readonly resolve: (value: unknown) => void;
  readonly reject: (err: unknown) => void;
  abortHandler?: (() => void) | undefined;
  watchdogTimer?: ReturnType<typeof setTimeout> | undefined;
  timeoutTimer?: ReturnType<typeof setTimeout> | undefined;
  lastProgressAt: number;
  settled: boolean;
};

let runtimeConfig: MediaRuntimeConfig = {
  worker: "auto",
  idleTimeoutMs: 30_000,
  maxQueuedJobs: 64,
  backpressureStrategy: "queue",
  maxMemoryBytes: 512 * 1024 * 1024,
  defaultTimeoutMs: 0,
};
let nextJobId = 1;
let disposeEpoch = 0;
let workersDisabledByCsp = false;
let reservedMemoryBytes = 0;
let spawningWorkers = 0;
const pool: PooledWorker[] = [];
const queue: PendingJob[] = [];
const activeJobs = new Map<
  number,
  { readonly worker: PooledWorker; readonly job: PendingJob }
>();

export function configureImageRuntime(config: MediaRuntimeConfig): void {
  runtimeConfig = {
    ...runtimeConfig,
    ...config,
  };
}

export function getImageRuntimeConfig(): MediaRuntimeConfig {
  return runtimeConfig;
}

function getMaxWorkers(): number {
  const cap = runtimeConfig.maxConcurrency ?? runtimeConfig.maxWorkers;
  if (typeof cap === "number" && cap >= 1) {
    return cap;
  }
  const hw =
    typeof globalThis.navigator !== "undefined" &&
    typeof globalThis.navigator.hardwareConcurrency === "number"
      ? globalThis.navigator.hardwareConcurrency
      : 2;
  return Math.min(4, Math.max(1, hw));
}

function estimateRequestBytes(req: ImageWorkerRequest): number {
  const bytes = (req as { readonly bytes?: Uint8Array }).bytes?.byteLength ?? 0;
  const overlay =
    (req as { readonly overlayBytes?: Uint8Array }).overlayBytes?.byteLength ??
    0;
  const images =
    (req as { readonly images?: readonly Uint8Array[] }).images?.reduce(
      (sum, img) => sum + img.byteLength,
      0,
    ) ?? 0;
  return bytes + overlay + images;
}

function emitProgress(
  job: PendingJob,
  stage: string,
  progress: number,
  completedSteps: number,
  totalSteps: number,
  force = false,
): void {
  if (!job.onProgress) return;
  const now = Date.now();
  if (!force && now - job.lastProgressAt < 50) return;
  job.lastProgressAt = now;
  job.onProgress({
    jobId: job.jobId,
    stage,
    completedSteps,
    totalSteps,
    progress: Math.max(0, Math.min(1, progress)),
    bytesTotal: job.reservedBytes > 0 ? job.reservedBytes : undefined,
    elapsedMs: Math.max(0, now - job.enqueuedAt),
  });
}

function releaseMemory(bytes: number): void {
  reservedMemoryBytes = Math.max(0, reservedMemoryBytes - bytes);
}

async function spawnWorker(): Promise<PooledWorker> {
  const browserWorkerCtor = (
    globalThis as {
      readonly Worker?: new (
        url: URL | string,
        opts?: { readonly type: "module" },
      ) => {
        postMessage: (msg: unknown, transfer?: Transferable[]) => void;
        terminate: () => void;
        onmessage:
          | ((ev: { readonly data: ImageWorkerResponse }) => void)
          | null;
        onerror: ((ev: unknown) => void) | null;
      };
    }
  ).Worker;

  if (typeof browserWorkerCtor === "function") {
    const url =
      runtimeConfig.workerUrl ??
      new URL("./worker/browser-worker.js", import.meta.url);
    const w = new browserWorkerCtor(url, { type: "module" });
    const handle: WorkerHandle = {
      postMessage: (msg, transfer) =>
        w.postMessage(msg, transfer ? [...transfer] : []),
      terminate: () => w.terminate(),
      onMessage: (cb) => {
        w.onmessage = (ev) => cb(ev.data);
      },
      onError: (cb) => {
        w.onerror = (ev) => cb(ev);
      },
    };
    return attachWorkerEvents(handle);
  }

  const wt = await import(
    /* webpackIgnore: true */ /* @vite-ignore */ "node:worker_threads"
  );
  const url =
    runtimeConfig.workerUrl instanceof URL
      ? runtimeConfig.workerUrl
      : new URL("./worker/node-worker.js", import.meta.url);
  const nw = new wt.Worker(url);
  const handle: WorkerHandle = {
    postMessage: (msg, transfer) =>
      nw.postMessage(msg, transfer as readonly NodeTransferable[]),
    terminate: () => nw.terminate(),
    onMessage: (cb) => {
      nw.on("message", cb);
    },
    onError: (cb) => {
      nw.on("error", cb);
    },
  };
  return attachWorkerEvents(handle);
}

function attachWorkerEvents(handle: WorkerHandle): PooledWorker {
  const pw: PooledWorker = {
    handle,
    busy: false,
    activeJobId: null,
    idleTimer: null,
  };
  handle.onMessage((resp) => {
    if (resp.jobId === 0) return;
    const entry = activeJobs.get(resp.jobId);
    if (!entry) return;
    activeJobs.delete(resp.jobId);
    pw.busy = false;
    pw.activeJobId = null;
    scheduleIdle(pw);
    cleanupJobTimers(entry.job);
    releaseMemory(entry.job.reservedBytes);
    if (!entry.job.settled) {
      entry.job.settled = true;
      if (resp.type === "result") {
        emitProgress(entry.job, "complete", 1, 1, 1, true);
        entry.job.resolve(resp.data);
      } else {
        entry.job.reject(
          new MediaError(
            resp.error.code,
            resp.error.domain,
            resp.error.message,
            resp.error.recoverable,
            resp.error.details,
          ),
        );
      }
    }
    pumpQueue();
  });
  handle.onError((err) => {
    const jobId = pw.activeJobId;
    if (jobId !== null) {
      const entry = activeJobs.get(jobId);
      activeJobs.delete(jobId);
      if (entry && !entry.job.settled) {
        entry.job.settled = true;
        cleanupJobTimers(entry.job);
        releaseMemory(entry.job.reservedBytes);
        entry.job.reject(
          new MediaError(
            "MD1004_WASM_TRAP",
            "runtime",
            `Image worker crashed: ${err instanceof Error ? err.message : String(err)}`,
            false,
          ),
        );
      }
    }
    removeWorkerFromPool(pw);
    void pw.handle.terminate();
    pumpQueue();
  });
  const sources = getImageWasmSources();
  if (
    sources.core !== undefined ||
    sources.avif !== undefined ||
    sources.svg !== undefined
  ) {
    handle.postMessage({
      type: "init",
      jobId: 0,
      core: sources.core,
      avif: sources.avif,
      svg: sources.svg,
    });
  }
  return pw;
}

function removeWorkerFromPool(pw: PooledWorker): void {
  if (pw.idleTimer !== null) {
    clearTimeout(pw.idleTimer);
    pw.idleTimer = null;
  }
  const idx = pool.indexOf(pw);
  if (idx !== -1) pool.splice(idx, 1);
}

function scheduleIdle(pw: PooledWorker): void {
  if (pw.idleTimer !== null) {
    clearTimeout(pw.idleTimer);
  }
  const timeout = runtimeConfig.idleTimeoutMs ?? 30_000;
  pw.idleTimer = setTimeout(() => {
    if (!pw.busy) {
      removeWorkerFromPool(pw);
      void pw.handle.terminate();
    }
  }, timeout);
  if (typeof (pw.idleTimer as { unref?: () => void }).unref === "function") {
    (pw.idleTimer as { unref: () => void }).unref();
  }
}

function cleanupJobTimers(job: PendingJob): void {
  if (job.watchdogTimer !== undefined) {
    clearTimeout(job.watchdogTimer);
    job.watchdogTimer = undefined;
  }
  if (job.timeoutTimer !== undefined) {
    clearTimeout(job.timeoutTimer);
    job.timeoutTimer = undefined;
  }
  if (job.signal && job.abortHandler) {
    job.signal.removeEventListener("abort", job.abortHandler);
    job.abortHandler = undefined;
  }
}

function pumpQueue(): void {
  while (queue.length > 0) {
    const idle = pool.find((w) => !w.busy);
    if (idle) {
      const job = queue.shift();
      if (job) dispatchToWorker(idle, job);
      continue;
    }
    if (pool.length + spawningWorkers < getMaxWorkers()) {
      const job = queue.shift();
      if (!job) return;
      const epoch = disposeEpoch;
      spawningWorkers += 1;
      void spawnWorker()
        .then((pw) => {
          spawningWorkers = Math.max(0, spawningWorkers - 1);
          if (epoch !== disposeEpoch) {
            removeWorkerFromPool(pw);
            void pw.handle.terminate();
            if (!job.settled) {
              job.settled = true;
              cleanupJobTimers(job);
              releaseMemory(job.reservedBytes);
              job.reject(
                new MediaError(
                  "MD1005_ABORTED",
                  "runtime",
                  "Workers disposed.",
                  true,
                ),
              );
            }
            return;
          }
          pool.push(pw);
          if (job.settled) {
            scheduleIdle(pw);
            return;
          }
          dispatchToWorker(pw, job);
        })
        .catch(() => {
          spawningWorkers = Math.max(0, spawningWorkers - 1);
          workersDisabledByCsp = true;
          if (!job.settled) {
            void runInProcess(job.req, job.signal)
              .then((res) => {
                if (!job.settled) {
                  job.settled = true;
                  cleanupJobTimers(job);
                  releaseMemory(job.reservedBytes);
                  emitProgress(job, "complete", 1, 1, 1, true);
                  job.resolve(res);
                }
              })
              .catch((err) => {
                if (!job.settled) {
                  job.settled = true;
                  cleanupJobTimers(job);
                  releaseMemory(job.reservedBytes);
                  job.reject(err);
                }
              });
          }
        });
      continue;
    }
    break;
  }
}

function dispatchToWorker(pw: PooledWorker, job: PendingJob): void {
  if (job.signal?.aborted) {
    if (!job.settled) {
      job.settled = true;
      cleanupJobTimers(job);
      releaseMemory(job.reservedBytes);
      job.reject(
        new MediaError("MD1005_ABORTED", "runtime", "Operation aborted.", true),
      );
    }
    return;
  }
  if (pw.idleTimer !== null) {
    clearTimeout(pw.idleTimer);
    pw.idleTimer = null;
  }
  pw.busy = true;
  pw.activeJobId = job.jobId;
  activeJobs.set(job.jobId, { worker: pw, job });
  emitProgress(job, "running", 0.25, 0, 1, false);

  if (job.timeoutMs > 0) {
    job.timeoutTimer = setTimeout(() => {
      if (!job.settled) {
        job.settled = true;
        activeJobs.delete(job.jobId);
        cleanupJobTimers(job);
        releaseMemory(job.reservedBytes);
        removeWorkerFromPool(pw);
        void pw.handle.terminate();
        job.reject(
          new MediaError(
            "MD1009_OPERATION_TIMEOUT",
            "runtime",
            `Image job ${job.jobId} timed out after ${job.timeoutMs} ms.`,
            true,
            { jobId: job.jobId, timeoutMs: job.timeoutMs, stage: job.req.type },
          ),
        );
        pumpQueue();
      }
    }, job.timeoutMs);
    if (
      typeof (job.timeoutTimer as { unref?: () => void }).unref === "function"
    ) {
      (job.timeoutTimer as { unref: () => void }).unref();
    }
  }

  if (job.signal) {
    if (job.abortHandler) {
      job.signal.removeEventListener("abort", job.abortHandler);
      job.abortHandler = undefined;
    }
    job.abortHandler = () => {
      pw.handle.postMessage({ type: "cancel", jobId: job.jobId });
      job.watchdogTimer = setTimeout(() => {
        if (!job.settled) {
          job.settled = true;
          activeJobs.delete(job.jobId);
          cleanupJobTimers(job);
          releaseMemory(job.reservedBytes);
          removeWorkerFromPool(pw);
          void pw.handle.terminate();
          job.reject(
            new MediaError(
              "MD1005_ABORTED",
              "runtime",
              "Operation aborted.",
              true,
            ),
          );
          pumpQueue();
        }
      }, 250);
      if (
        typeof (job.watchdogTimer as { unref?: () => void }).unref ===
        "function"
      ) {
        (job.watchdogTimer as { unref: () => void }).unref();
      }
    };
    job.signal.addEventListener("abort", job.abortHandler, { once: true });
  }

  try {
    pw.handle.postMessage(job.req, job.transfer);
  } catch (err) {
    if (!job.settled) {
      job.settled = true;
      cleanupJobTimers(job);
      activeJobs.delete(job.jobId);
      pw.busy = false;
      pw.activeJobId = null;
      releaseMemory(job.reservedBytes);
      job.reject(
        err instanceof MediaError
          ? err
          : new MediaError(
              "MD1004_WASM_TRAP",
              "runtime",
              `Worker postMessage failed: ${err instanceof Error ? err.message : String(err)}`,
              false,
              { jobId: job.jobId, stage: job.req.type },
            ),
      );
      pumpQueue();
    }
  }
}

async function runInProcess(
  req: ImageWorkerRequest,
  signal?: AbortSignal,
): Promise<unknown> {
  if (signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Operation aborted.",
      true,
    );
  }
  if (req.type === "probe") {
    return runProbeWasm(req.bytes, req.limits);
  }
  if (req.type === "transform") {
    return runTransformWasm(req.bytes, req.overlayBytes, req.options);
  }
  if (req.type === "decodeRgba") {
    return runDecodeRgbaWasm(req.bytes, req.options);
  }
  if (req.type === "redact") {
    return runRedactImageWasm(req.bytes, req.regions, req.options);
  }
  if (req.type === "compositeGrid") {
    return runCompositeGridWasm(req.images, req.options);
  }
  if (req.type === "analyze") {
    return runAnalyzeWasm(req.bytes, req.options);
  }
  if (req.type === "compress") {
    return runCompressWasm(req.bytes, req.options);
  }
  if (req.type === "rasterizeVector") {
    return runRasterizeSvgWasm(req.bytes, req.options);
  }
  return undefined;
}

export async function dispatchImageJob<T>(
  buildReq: (jobId: number) => ImageWorkerRequest,
  options?: {
    readonly worker?: boolean | "auto" | undefined;
    readonly signal?: AbortSignal | undefined;
    readonly transfer?: readonly Transferable[] | undefined;
    readonly onProgress?: ((event: MediaProgressEvent) => void) | undefined;
    readonly timeoutMs?: number | undefined;
  },
): Promise<T> {
  if (options?.signal?.aborted) {
    throw new MediaError(
      "MD1005_ABORTED",
      "runtime",
      "Operation aborted.",
      true,
    );
  }
  const jobId = nextJobId;
  nextJobId += 1;
  const req = buildReq(jobId);
  const reservedBytes = estimateRequestBytes(req);
  const maxMemoryBytes = runtimeConfig.maxMemoryBytes ?? 512 * 1024 * 1024;
  const maxQueuedJobs = runtimeConfig.maxQueuedJobs ?? 64;
  const backpressure = runtimeConfig.backpressureStrategy ?? "queue";
  const timeoutMs = options?.timeoutMs ?? runtimeConfig.defaultTimeoutMs ?? 0;

  if (
    reservedBytes > 0 &&
    maxMemoryBytes > 0 &&
    reservedMemoryBytes + reservedBytes > maxMemoryBytes
  ) {
    throw new MediaError(
      "MD1008_CONCURRENCY_LIMIT_EXCEEDED",
      "runtime",
      `In-flight memory reservation ${reservedMemoryBytes + reservedBytes} exceeds maxMemoryBytes=${maxMemoryBytes}.`,
      true,
      {
        activeJobs: activeJobs.size,
        queuedJobs: queue.length,
        maxMemoryBytes,
      },
    );
  }

  const maxWorkers = getMaxWorkers();
  if (
    (backpressure === "reject" && activeJobs.size >= maxWorkers) ||
    queue.length >= maxQueuedJobs
  ) {
    throw new MediaError(
      "MD1008_CONCURRENCY_LIMIT_EXCEEDED",
      "runtime",
      `Worker queue saturated (active=${activeJobs.size}, queued=${queue.length}, maxQueuedJobs=${maxQueuedJobs}).`,
      true,
      {
        activeJobs: activeJobs.size,
        queuedJobs: queue.length,
        maxMemoryBytes,
      },
    );
  }

  const enqueuedAt = Date.now();
  const emitDirect = (
    stage: string,
    progress: number,
    completed: number,
  ): void => {
    if (!options?.onProgress) return;
    options.onProgress({
      jobId,
      stage,
      completedSteps: completed,
      totalSteps: 1,
      progress,
      bytesTotal: reservedBytes > 0 ? reservedBytes : undefined,
      elapsedMs: Math.max(0, Date.now() - enqueuedAt),
    });
  };

  const useWorker =
    options?.worker === true ||
    !(
      options?.worker === false ||
      runtimeConfig.worker === false ||
      workersDisabledByCsp
    );

  if (!useWorker) {
    reservedMemoryBytes += reservedBytes;
    emitDirect("start", 0, 0);
    try {
      const workPromise = runInProcess(req, options?.signal);
      let res: unknown;
      if (timeoutMs > 0) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        res = await Promise.race([
          workPromise,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              reject(
                new MediaError(
                  "MD1009_OPERATION_TIMEOUT",
                  "runtime",
                  `Image job ${jobId} timed out after ${timeoutMs} ms.`,
                  true,
                  { jobId, timeoutMs, stage: req.type },
                ),
              );
            }, timeoutMs);
            if (typeof (timer as { unref?: () => void }).unref === "function") {
              (timer as { unref: () => void }).unref();
            }
          }),
        ]).finally(() => {
          if (timer !== undefined) clearTimeout(timer);
        });
      } else {
        res = await workPromise;
      }
      emitDirect("complete", 1, 1);
      return res as T;
    } finally {
      releaseMemory(reservedBytes);
    }
  }

  reservedMemoryBytes += reservedBytes;
  return new Promise<T>((resolve, reject) => {
    const job: PendingJob = {
      jobId,
      req,
      transfer: options?.transfer ?? [],
      signal: options?.signal,
      onProgress: options?.onProgress,
      timeoutMs,
      reservedBytes,
      enqueuedAt,
      resolve: resolve as (v: unknown) => void,
      reject,
      lastProgressAt: 0,
      settled: false,
    };
    emitProgress(job, "queued", 0, 0, 1, true);
    if (job.signal) {
      job.abortHandler = () => {
        const idx = queue.indexOf(job);
        if (idx !== -1) {
          queue.splice(idx, 1);
          if (!job.settled) {
            job.settled = true;
            cleanupJobTimers(job);
            releaseMemory(job.reservedBytes);
            job.reject(
              new MediaError(
                "MD1005_ABORTED",
                "runtime",
                "Operation aborted while queued.",
                true,
              ),
            );
          }
        }
      };
      job.signal.addEventListener("abort", job.abortHandler, { once: true });
    }
    queue.push(job);
    pumpQueue();
  });
}

export async function disposeImageWorkers(): Promise<void> {
  disposeEpoch += 1;
  while (queue.length > 0) {
    const job = queue.shift();
    if (job && !job.settled) {
      job.settled = true;
      cleanupJobTimers(job);
      releaseMemory(job.reservedBytes);
      job.reject(
        new MediaError("MD1005_ABORTED", "runtime", "Workers disposed.", true),
      );
    }
  }
  for (const [id, entry] of activeJobs.entries()) {
    activeJobs.delete(id);
    if (!entry.job.settled) {
      entry.job.settled = true;
      cleanupJobTimers(entry.job);
      releaseMemory(entry.job.reservedBytes);
      entry.job.reject(
        new MediaError("MD1005_ABORTED", "runtime", "Workers disposed.", true),
      );
    }
  }
  const toTerminate = pool.splice(0, pool.length);
  await Promise.all(
    toTerminate.map(async (pw) => {
      if (pw.idleTimer !== null) clearTimeout(pw.idleTimer);
      await pw.handle.terminate();
    }),
  );
}

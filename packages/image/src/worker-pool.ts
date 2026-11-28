import type { TransferListItem } from "node:worker_threads";
import { MediaError } from "./types.js";
import type { MediaRuntimeConfig } from "./types.js";
import {
  runDecodeRgbaWasm,
  runProbeWasm,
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
  readonly resolve: (value: unknown) => void;
  readonly reject: (err: unknown) => void;
  abortHandler?: (() => void) | undefined;
  watchdogTimer?: ReturnType<typeof setTimeout> | undefined;
  settled: boolean;
};

let runtimeConfig: MediaRuntimeConfig = {
  worker: "auto",
  idleTimeoutMs: 30_000,
};
let nextJobId = 1;
let workersDisabledByCsp = false;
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

function getMaxWorkers(): number {
  if (
    typeof runtimeConfig.maxWorkers === "number" &&
    runtimeConfig.maxWorkers >= 1
  ) {
    return runtimeConfig.maxWorkers;
  }
  const hw =
    typeof globalThis.navigator !== "undefined" &&
    typeof globalThis.navigator.hardwareConcurrency === "number"
      ? globalThis.navigator.hardwareConcurrency
      : 2;
  return Math.min(4, Math.max(1, hw));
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

  const wt = await import("node:worker_threads");
  const url =
    runtimeConfig.workerUrl instanceof URL
      ? runtimeConfig.workerUrl
      : new URL("./worker/node-worker.js", import.meta.url);
  const nw = new wt.Worker(url);
  const handle: WorkerHandle = {
    postMessage: (msg, transfer) =>
      nw.postMessage(msg, transfer as readonly TransferListItem[]),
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
    const entry = activeJobs.get(resp.jobId);
    if (!entry) return;
    activeJobs.delete(resp.jobId);
    pw.busy = false;
    pw.activeJobId = null;
    scheduleIdle(pw);
    cleanupJobTimers(entry.job);
    if (!entry.job.settled) {
      entry.job.settled = true;
      if (resp.type === "result") {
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
  pool.push(pw);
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
    if (pool.length < getMaxWorkers()) {
      const job = queue.shift();
      if (!job) return;
      void spawnWorker()
        .then((pw) => {
          if (job.settled) {
            scheduleIdle(pw);
            return;
          }
          dispatchToWorker(pw, job);
        })
        .catch(() => {
          workersDisabledByCsp = true;
          if (!job.settled) {
            void runInProcess(job.req, job.signal)
              .then((res) => {
                if (!job.settled) {
                  job.settled = true;
                  cleanupJobTimers(job);
                  job.resolve(res);
                }
              })
              .catch((err) => {
                if (!job.settled) {
                  job.settled = true;
                  cleanupJobTimers(job);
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

  if (job.signal) {
    job.abortHandler = () => {
      pw.handle.postMessage({ type: "cancel", jobId: job.jobId });
      job.watchdogTimer = setTimeout(() => {
        if (!job.settled) {
          job.settled = true;
          activeJobs.delete(job.jobId);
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
    };
    job.signal.addEventListener("abort", job.abortHandler, { once: true });
  }

  pw.handle.postMessage(job.req, job.transfer);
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
  return undefined;
}

export async function dispatchImageJob<T>(
  buildReq: (jobId: number) => ImageWorkerRequest,
  options?: {
    readonly worker?: boolean | "auto" | undefined;
    readonly signal?: AbortSignal | undefined;
    readonly transfer?: readonly Transferable[] | undefined;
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

  const useWorker =
    options?.worker === true ||
    !(
      options?.worker === false ||
      runtimeConfig.worker === false ||
      workersDisabledByCsp
    );

  if (!useWorker) {
    return (await runInProcess(req, options?.signal)) as T;
  }

  return new Promise<T>((resolve, reject) => {
    const job: PendingJob = {
      jobId,
      req,
      transfer: options?.transfer ?? [],
      signal: options?.signal,
      resolve: resolve as (v: unknown) => void,
      reject,
      settled: false,
    };
    queue.push(job);
    pumpQueue();
  });
}

export async function disposeImageWorkers(): Promise<void> {
  while (queue.length > 0) {
    const job = queue.shift();
    if (job && !job.settled) {
      job.settled = true;
      cleanupJobTimers(job);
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

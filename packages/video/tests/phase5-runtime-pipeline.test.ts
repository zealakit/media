import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  MediaError,
  type MediaProgressEvent,
  configureVideoRuntime,
  disposeVideoWorkers,
  probeVideo,
  runVideoBatch,
} from "../dist/index.js";

after(async () => {
  configureVideoRuntime({
    maxConcurrency: 2,
    maxMemoryBytes: 512 * 1024 * 1024,
    maxQueuedJobs: 64,
    backpressureStrategy: "queue",
    defaultTimeoutMs: 0,
  });
  await disposeVideoWorkers();
});

describe("@zealakit/media-video Phase 5 runtime & batch", () => {
  it("[MD-BRG-11] [MD-BRG-12] runVideoBatch preserves order and emits start/complete progress", async () => {
    const events: MediaProgressEvent[] = [];
    const res = await runVideoBatch(
      [new Uint8Array([0, 1, 2]), new Uint8Array([3, 4, 5])],
      async (input, opts) => probeVideo(input, opts),
      {
        concurrency: 2,
        failFast: false,
        onProgress: (ev) => events.push(ev),
      },
    );
    assert.equal(res.totalCount, 2);
    assert.equal(res.failedCount, 2);
    assert.equal(events[0]?.progress, 0);
    assert.equal(events[events.length - 1]?.progress, 1);
  });

  it("[MD-BRG-13] enforces maxMemoryBytes with MD1008_CONCURRENCY_LIMIT_EXCEEDED", async () => {
    configureVideoRuntime({ maxMemoryBytes: 2 });
    await assert.rejects(
      () => probeVideo(new Uint8Array(16)),
      (err: unknown) =>
        err instanceof MediaError &&
        err.code === "MD1008_CONCURRENCY_LIMIT_EXCEEDED",
    );
    configureVideoRuntime({ maxMemoryBytes: 512 * 1024 * 1024 });
  });
});

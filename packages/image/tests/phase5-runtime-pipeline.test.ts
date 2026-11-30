import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  MediaError,
  type MediaProgressEvent,
  configureImageRuntime,
  disposeImageWorkers,
  probeImage,
  runImageBatch,
  runImagePipeline,
} from "../dist/index.js";

const MINIMAL_1X1_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44,
  0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d,
  0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42,
  0x60, 0x82,
]);

after(async () => {
  configureImageRuntime({
    worker: "auto",
    maxMemoryBytes: 512 * 1024 * 1024,
    maxQueuedJobs: 64,
    backpressureStrategy: "queue",
    defaultTimeoutMs: 0,
  });
  await disposeImageWorkers();
});

describe("@zealakit/media-image Phase 5 runtime, pipeline & batch", () => {
  it("[MD-BRG-11] runImagePipeline fuses transform steps and emits progress", async () => {
    const events: MediaProgressEvent[] = [];
    const res = await runImagePipeline(MINIMAL_1X1_PNG, {
      worker: false,
      steps: [
        { op: "orient" },
        { op: "resize", options: { width: 8, height: 8, fit: "exact" } },
        { op: "encode", format: "webp", quality: 80 },
      ],
      onProgress: (ev) => events.push(ev),
    });

    assert.equal(res.format, "webp");
    assert.equal(res.width, 8);
    assert.equal(res.height, 8);
    assert.ok(events.length >= 2);
    assert.equal(events[0]?.progress, 0);
    assert.equal(events[events.length - 1]?.progress, 1);
  });

  it("[MD-BRG-11] [MD-BRG-12] runImageBatch preserves index order and handles continueOnError & failFast", async () => {
    const res = await runImageBatch(
      [MINIMAL_1X1_PNG, new Uint8Array([1, 2, 3]), MINIMAL_1X1_PNG],
      {
        worker: false,
        format: "png",
        concurrency: 2,
        failFast: false,
      },
    );
    assert.equal(res.totalCount, 3);
    assert.equal(res.succeededCount, 2);
    assert.equal(res.failedCount, 1);
    assert.equal(res.results[0]?.ok, true);
    assert.equal(res.results[1]?.ok, false);
    assert.equal(res.results[2]?.ok, true);

    const aborted = new AbortController();
    aborted.abort();
    const abortedBatch = await runImageBatch([MINIMAL_1X1_PNG], {
      worker: false,
      format: "png",
      signal: aborted.signal,
    });
    assert.equal(abortedBatch.failedCount, 1);
    assert.equal(abortedBatch.results[0]?.ok, false);
    if (abortedBatch.results[0] && !abortedBatch.results[0].ok) {
      assert.equal(abortedBatch.results[0].error.code, "MD1005_ABORTED");
    }
  });

  it("[MD-BRG-13] EC-MED-43: enforces maxMemoryBytes backpressure with MD1008_CONCURRENCY_LIMIT_EXCEEDED", async () => {
    configureImageRuntime({
      worker: false,
      maxMemoryBytes: 10,
    });
    await assert.rejects(
      () => probeImage(MINIMAL_1X1_PNG, { worker: false }),
      (err: unknown) =>
        err instanceof MediaError &&
        err.code === "MD1008_CONCURRENCY_LIMIT_EXCEEDED",
    );
    configureImageRuntime({
      worker: "auto",
      maxMemoryBytes: 512 * 1024 * 1024,
    });
  });
});

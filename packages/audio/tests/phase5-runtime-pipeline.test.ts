import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  MediaError,
  type MediaProgressEvent,
  configureAudioRuntime,
  disposeAudioWorkers,
  probeAudio,
  runAudioBatch,
  runAudioPipeline,
} from "../dist/index.js";

function makeTestWav(): Uint8Array {
  const sampleRate = 16000;
  const totalSamples = 3200;
  const buf = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i += 1)
      view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, totalSamples * 2, true);
  for (let i = 0; i < totalSamples; i += 1) {
    view.setInt16(44 + i * 2, Math.round(Math.sin(i * 0.1) * 12000), true);
  }
  return new Uint8Array(buf);
}

after(async () => {
  configureAudioRuntime({
    maxConcurrency: 2,
    maxMemoryBytes: 512 * 1024 * 1024,
    maxQueuedJobs: 64,
    backpressureStrategy: "queue",
    defaultTimeoutMs: 0,
  });
  await disposeAudioWorkers();
});

describe("@zealakit/media-audio Phase 5 runtime, pipeline & batch", () => {
  it("[MD-BRG-11] [MD-BRG-12] runAudioPipeline chains steps and emits progress", async () => {
    const wav = makeTestWav();
    const events: MediaProgressEvent[] = [];
    const res = await runAudioPipeline(
      wav,
      [
        { op: "trimSilence", options: { mode: "edges" } },
        { op: "normalize", options: { targetLufs: -16 } },
        {
          op: "convert",
          options: { format: "wav", sampleRate: 16000, channels: 1 },
        },
      ],
      { onProgress: (ev) => events.push(ev) },
    );
    assert.equal(res.format, "wav");
    assert.equal(res.sampleRate, 16000);
    assert.equal(events[0]?.progress, 0);
    assert.equal(events[events.length - 1]?.progress, 1);
  });

  it("[MD-BRG-11] runAudioBatch processes items with bounded concurrency", async () => {
    const wav = makeTestWav();
    const batch = await runAudioBatch(
      [wav, wav],
      async (input, opts) => probeAudio(input, opts),
      { concurrency: 2 },
    );
    assert.equal(batch.totalCount, 2);
    assert.equal(batch.succeededCount, 2);
  });

  it("[MD-BRG-13] enforces maxMemoryBytes with MD1008_CONCURRENCY_LIMIT_EXCEEDED", async () => {
    configureAudioRuntime({ maxMemoryBytes: 8 });
    await assert.rejects(
      () => probeAudio(makeTestWav()),
      (err: unknown) =>
        err instanceof MediaError &&
        err.code === "MD1008_CONCURRENCY_LIMIT_EXCEEDED",
    );
    configureAudioRuntime({ maxMemoryBytes: 512 * 1024 * 1024 });
  });
});

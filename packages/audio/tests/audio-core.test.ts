import assert from "node:assert/strict";
import { after, describe, test } from "node:test";

import {
  MediaError,
  computeWaveformPeaks,
  convertAudio,
  detectSilence,
  disposeAudioWorkers,
  probeAudio,
  registerAudioEncoderAdapter,
  splitAudioForStt,
  trimSilence,
} from "../dist/index.js";

after(async () => {
  registerAudioEncoderAdapter(null);
  await disposeAudioWorkers();
});

function makeSineWav(
  sampleRate: number,
  segments: readonly {
    readonly freqHz: number;
    readonly durationMs: number;
    readonly amplitude: number;
  }[],
): Uint8Array {
  const totalSamples = segments.reduce(
    (acc, s) => acc + Math.floor((sampleRate * s.durationMs) / 1000),
    0,
  );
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
  let cursor = 0;
  for (const seg of segments) {
    const n = Math.floor((sampleRate * seg.durationMs) / 1000);
    for (let i = 0; i < n; i += 1, cursor += 1) {
      const sample =
        Math.sin((2 * Math.PI * seg.freqHz * i) / sampleRate) * seg.amplitude;
      view.setInt16(
        44 + cursor * 2,
        Math.max(-32767, Math.min(32767, Math.round(sample * 32767))),
        true,
      );
    }
  }
  return new Uint8Array(buf);
}

describe("@zealakit/media-audio core pipeline", () => {
  test("probeAudio, convertAudio, detectSilence, trimSilence, splitAudioForStt, and computeWaveformPeaks", async () => {
    const wav = makeSineWav(16_000, [
      { freqHz: 440, durationMs: 1000, amplitude: 0.5 },
      { freqHz: 0, durationMs: 1200, amplitude: 0.0 },
      { freqHz: 440, durationMs: 1000, amplitude: 0.5 },
    ]);

    const probe = await probeAudio(wav);
    assert.equal(probe.format, "wav");
    assert.equal(probe.sampleRate, 16_000);
    assert.ok(probe.durationMs > 3000);

    await assert.rejects(
      () =>
        convertAudio(wav, {
          format: "ogg",
          sampleRate: 16_000,
          channels: 1,
        }),
      (err: unknown) =>
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "MD1002_UNSUPPORTED_FORMAT",
    );

    const wavConverted = await convertAudio(wav, {
      format: "wav",
      sampleRate: 16_000,
      channels: 1,
    });
    assert.equal(wavConverted.format, "wav");
    assert.ok(wavConverted.byteLength > 32);

    const silence = await detectSilence(wav);
    assert.equal(silence.silenceSegments.length, 1);
    assert.equal(silence.speechSegments.length, 2);

    const trimmed = await trimSilence(wav, {
      mode: "all",
      maxInternalSilenceMs: 200,
    });
    assert.ok(trimmed.durationMs < probe.durationMs);

    const stt = await splitAudioForStt(wav, {
      maxChunkDurationMs: 2500,
      lookbackWindowMs: 1500,
    });
    assert.equal(stt.format, "wav");
    assert.equal(stt.sampleRate, 16_000);
    assert.equal(stt.channels, 1);
    assert.equal(stt.chunks.length, 2);

    const peaks = await computeWaveformPeaks(wav, { buckets: 64 });
    assert.equal(peaks.buckets, 64);
    assert.equal(peaks.mins.length, 64);
    assert.equal(peaks.maxs.length, 64);
    assert.equal(peaks.rms.length, 64);
  });

  test("MP3 encoding requires AudioEncoderAdapter and succeeds when registered", async () => {
    const wav = makeSineWav(16_000, [
      { freqHz: 440, durationMs: 200, amplitude: 0.5 },
    ]);
    await assert.rejects(
      async () => convertAudio(wav, { format: "mp3" }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD4003_ENCODER_UNAVAILABLE",
    );

    registerAudioEncoderAdapter({
      format: "mp3",
      async encodePcm(pcm) {
        return new Uint8Array([0xff, 0xfb, 0x90, 0x00, pcm.length & 0xff]);
      },
    });
    const res = await convertAudio(wav, { format: "mp3" });
    assert.equal(res.format, "mp3");
    assert.equal(res.byteLength, 5);
    registerAudioEncoderAdapter(null);
  });

  test("EC-MED-14 pooled Node Buffer & EC-MED-09 AbortSignal", async () => {
    const wav = makeSineWav(16_000, [
      { freqHz: 440, durationMs: 200, amplitude: 0.5 },
    ]);
    const pool = Buffer.allocUnsafe(wav.byteLength + 512);
    pool.set(wav, 128);
    const sub = pool.subarray(128, 128 + wav.byteLength);
    const probe = await probeAudio(sub);
    assert.equal(probe.format, "wav");

    const ac = new AbortController();
    ac.abort();
    await assert.rejects(
      async () => probeAudio(wav, { signal: ac.signal }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD1005_ABORTED",
    );
  });
});

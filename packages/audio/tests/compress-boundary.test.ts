import assert from "node:assert/strict";
import { after, describe, test } from "node:test";

import {
  compressAudio,
  disposeAudioWorkers,
  probeAudio,
} from "../dist/index.js";

after(async () => {
  await disposeAudioWorkers();
});

function buildSineWav(
  sampleRate: number,
  channels: number,
  frames: number,
): Uint8Array {
  const bytesPerSample = 2;
  const dataBytes = frames * channels * bytesPerSample;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);
  u8.set(new TextEncoder().encode("RIFF"), 0);
  view.setUint32(4, 36 + dataBytes, true);
  u8.set(new TextEncoder().encode("WAVEfmt "), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  u8.set(new TextEncoder().encode("data"), 36);
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < frames * channels; i += 1) {
    view.setInt16(44 + i * 2, Math.round(Math.sin(i * 0.1) * 12000), true);
  }
  return u8;
}

describe("@zealakit/media-audio downscale-only & security boundary", () => {
  test("48kHz stereo downsamples to 16kHz mono 8-bit under voice-low", async () => {
    const src = buildSineWav(48_000, 2, 4800);
    const res = await compressAudio(src, { preset: "voice-low" });
    assert.equal(res.sampleRate, 16_000);
    assert.equal(res.channels, 1);
    assert.equal(res.upscalePrevented, false);
    assert.equal(res.status, "compressed");
    assert.ok(res.outputBytes < res.originalBytes);
  });

  test("16kHz mono never upsamples or upmixes when 48kHz stereo is requested", async () => {
    const src = buildSineWav(16_000, 1, 1600);
    const res = await compressAudio(src, {
      targetSampleRate: 48_000,
      targetChannels: 2,
      bitDepth: 16,
    });
    assert.equal(res.sampleRate, 16_000);
    assert.equal(res.channels, 1);
    assert.equal(res.upscalePrevented, true);
    assert.equal(res.status, "skipped_no_upscale");
    assert.equal(res.outputBytes, src.byteLength);
  });

  test("rejects spoofed PNG magic bytes disguised as audio", async () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0, 0, 0, 0,
    ]);
    await assert.rejects(
      () => probeAudio(png),
      /MD1002_UNSUPPORTED_FORMAT|supported audio/i,
    );
  });

  test("rejects unsupported audio compression output format instead of silently outputting WAV", async () => {
    const src = buildSineWav(16_000, 1, 1600);
    await assert.rejects(
      () =>
        compressAudio(src, {
          format: "mp3" as unknown as "wav",
        }),
      /MD1002_UNSUPPORTED_FORMAT|unsupported audio compression output format/i,
    );
  });
});

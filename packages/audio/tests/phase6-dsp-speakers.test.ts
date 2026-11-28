import assert from "node:assert/strict";
import { after, describe, test } from "node:test";

import {
  detectSpeakerHints,
  disposeAudioWorkers,
  measureLoudness,
  normalizeAudio,
  splitAudioStreamForStt,
} from "../dist/index.js";

after(async () => {
  await disposeAudioWorkers();
});

function makeSineWav(
  freqHz: number,
  amp: number,
  durSec: number,
  sr: number,
): Uint8Array {
  const n = Math.floor(durSec * sr);
  const buf = new ArrayBuffer(44 + n * 2);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) bytes[off + i] = s.charCodeAt(i);
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + n * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.sin((2 * Math.PI * freqHz * i) / sr) * amp;
    view.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return bytes;
}

describe("@zealakit/media-audio Phase 6 EBU R128, speaker hints, and streaming STT", () => {
  test("[EC-MED-30][EC-MED-31][EC-MED-32] measureLoudness, normalizeAudio, detectSpeakerHints, and splitAudioStreamForStt", async () => {
    const wav = makeSineWav(180, 0.05, 1.0, 16000);
    const m1 = await measureLoudness(wav);
    assert.ok(m1.integratedLufs < -20);

    await assert.rejects(
      () => normalizeAudio(wav, { targetLufs: 3 }),
      (err: unknown) =>
        err instanceof Error &&
        "code" in err &&
        err.code === "MD4005_INVALID_LOUDNESS_TARGET",
    );

    const norm = await normalizeAudio(wav, {
      targetLufs: -16,
      truePeakLimitDb: -1,
      highPassHz: 80,
    });
    assert.ok(Math.abs(norm.measurement.integratedLufs - -16) < 2.5);

    const hints = await detectSpeakerHints(norm.data);
    assert.ok(hints.length >= 1);
    assert.equal(hints[0]?.speakerId, "S1");

    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(norm.data.subarray(0, 1024));
        c.enqueue(norm.data.subarray(1024));
        c.close();
      },
    });
    const chunks = [];
    for await (const ch of splitAudioStreamForStt(stream)) {
      chunks.push(ch);
    }
    assert.ok(chunks.length >= 1);
  });
});

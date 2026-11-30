import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  analyzeAudioSegments,
  disposeAudioWorkers,
  enhanceSpeech,
  getAudioCapabilities,
  probeAudio,
  registerAudioCodecAdapter,
  runAudioPipeline,
} from "../dist/index.js";

after(async () => {
  registerAudioCodecAdapter(null);
  await disposeAudioWorkers();
});

function makeSpeechAndSilenceWav(): Uint8Array {
  const sr = 16000;
  const seg1 = Math.floor(sr * 0.4); // 400ms speech
  const sil = Math.floor(sr * 0.6); // 600ms silence
  const seg2 = Math.floor(sr * 0.4); // 400ms quiet speech
  const total = seg1 + sil + seg2;
  const buf = new ArrayBuffer(44 + total * 2);
  const dv = new DataView(buf);
  const w = (off: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) dv.setUint8(off + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  dv.setUint32(4, 36 + total * 2, true);
  w(8, "WAVEfmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  w(36, "data");
  dv.setUint32(40, total * 2, true);
  for (let i = 0; i < seg1; i += 1) {
    dv.setInt16(44 + i * 2, Math.round(Math.sin(i * 0.08) * 14000), true);
  }
  for (let i = 0; i < seg2; i += 1) {
    dv.setInt16(
      44 + (seg1 + sil + i) * 2,
      Math.round(Math.sin(i * 0.12) * 3000),
      true,
    );
  }
  return new Uint8Array(buf);
}

function makeMinimalFlacHeader(): Uint8Array {
  const buf = new Uint8Array(42);
  buf.set([0x66, 0x4c, 0x61, 0x43, 0x80, 0x00, 0x00, 0x22], 0); // fLaC + STREAMINFO
  // 44100 Hz (0x0AC44), 2 ch (1), 16-bit (15), 44100 samples
  buf[18] = 0x0a;
  buf[19] = 0xc4;
  buf[20] = 0x42; // (4 << 4) | (1 << 1) | 0
  buf[21] = 0xf0; // (15 << 4)
  buf[24] = 0xac;
  buf[25] = 0x44;
  return buf;
}

describe("@zealakit/media-audio Phase 5 features", () => {
  it("[MD-AUD-10] getAudioCapabilities, registerAudioCodecAdapter & FLAC probe", async () => {
    registerAudioCodecAdapter({ formats: ["aac"] });
    const caps = await getAudioCapabilities();
    assert.ok(caps.nativeDecodeFormats.includes("flac"));
    assert.ok(caps.nativeDecodeFormats.includes("webm"));
    assert.deepEqual(caps.customAdapterFormats, ["aac"]);

    const flac = await probeAudio(makeMinimalFlacHeader());
    assert.equal(flac.format, "flac");
    assert.equal(flac.codec, "flac");
    assert.equal(flac.sampleRate, 44100);
    assert.equal(flac.channels, 2);
  });

  it("[MD-AUD-11] EC-MED-43: enhanceSpeech levels utterances with true-peak ceiling and pipeline support", async () => {
    const wav = makeSpeechAndSilenceWav();
    const res = await enhanceSpeech(wav, {
      targetLufs: -16,
      maxSegmentGainDb: 12,
      maxTruePeakDbtp: -1.0,
      format: "wav",
    });
    assert.equal(res.format, "wav");
    assert.ok(res.leveledSegmentCount >= 1);
    assert.ok(res.measurement.truePeakDbtp <= -0.9);

    const piped = await runAudioPipeline(wav, [
      { op: "enhanceSpeech", options: { targetLufs: -16 } },
      {
        op: "convert",
        options: { format: "wav", sampleRate: 16000, channels: 1 },
      },
    ]);
    assert.equal(piped.format, "wav");
    assert.equal(piped.sampleRate, 16000);
  });

  it("[MD-AUD-12] analyzeAudioSegments emits monotonic tagged segments with loudness & SNR", async () => {
    const wav = makeSpeechAndSilenceWav();
    const segRes = await analyzeAudioSegments(wav, {
      thresholdDb: -35,
      minSilenceDurationMs: 250,
    });
    assert.ok(segRes.durationMs > 1000);
    assert.ok(segRes.segments.length >= 2);
    assert.ok(segRes.segments.some((s) => s.kind === "speech"));
    assert.ok(segRes.segments.some((s) => s.kind === "silence"));
    for (let i = 1; i < segRes.segments.length; i += 1) {
      const curr = segRes.segments[i];
      const prev = segRes.segments[i - 1];
      assert.ok(curr && prev && curr.startMs >= prev.endMs - 1);
    }
  });
});

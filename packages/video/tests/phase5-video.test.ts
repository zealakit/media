import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  buildVideoContactSheet,
  disposeVideoWorkers,
  evaluateFrameQuality,
  extractVideoFrames,
  probeVideo,
  registerVideoCodecAdapter,
  validateSubtitles,
} from "../dist/index.js";

after(async () => {
  registerVideoCodecAdapter(null);
  await disposeVideoWorkers();
});

function makeSolidRgba(w: number, h: number, val: number): Uint8Array {
  const buf = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    buf[i * 4] = val;
    buf[i * 4 + 1] = val;
    buf[i * 4 + 2] = val;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

function makeSharpCheckerRgba(w: number, h: number): Uint8Array {
  const buf = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const v = (x + y) % 2 === 0 ? 240 : 16;
      const idx = (y * w + x) * 4;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function makeMinimalMp4(): Uint8Array {
  const box = (type: string, body: Uint8Array): Uint8Array => {
    const out = new Uint8Array(8 + body.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, out.length);
    for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
    out.set(body, 8);
    return out;
  };
  const ftyp = box(
    "ftyp",
    Uint8Array.from([
      0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 1, 0x69, 0x73, 0x6f, 0x6d,
    ]),
  );
  const mvhdBody = new Uint8Array(100);
  const mvhdDv = new DataView(mvhdBody.buffer);
  mvhdDv.setUint32(12, 1000);
  mvhdDv.setUint32(16, 2000);
  const mvhd = box("mvhd", mvhdBody);
  const moov = box("moov", mvhd);
  const mdat = box("mdat", new Uint8Array(8));
  const out = new Uint8Array(ftyp.length + moov.length + mdat.length);
  out.set(ftyp, 0);
  out.set(moov, ftyp.length);
  out.set(mdat, ftyp.length + moov.length);
  return out;
}

describe("@zealakit/media-video Phase 5 features", () => {
  it("[MD-VID-13] EC-MED-39: validateSubtitles detects overlaps/inverted/out-of-bounds and auto-resolves", () => {
    const res = validateSubtitles(
      [
        { startMs: 0, endMs: 1500, text: "First" },
        { startMs: 1200, endMs: 2500, text: "Overlapping" },
        { startMs: 2600, endMs: 4200, text: "Past EOF" },
      ],
      { durationMs: 3500, minCueDurationMs: 200, autoResolveOverlaps: true },
    );
    assert.equal(res.valid, false);
    assert.ok(res.issues.some((i) => i.kind === "overlap"));
    assert.ok(res.issues.some((i) => i.kind === "out-of-bounds"));
    const c0 = res.resolvedCues[0];
    const c1 = res.resolvedCues[1];
    const c2 = res.resolvedCues[2];
    assert.ok(c0 && c1 && c2);
    assert.ok(c0.endMs <= c1.startMs);
    assert.ok(c2.endMs <= 3500);
  });

  it("[MD-VID-14] EC-MED-40: evaluateFrameQuality & qualityFilter drop black frames and buildVideoContactSheet works", async () => {
    const black = makeSolidRgba(16, 16, 0);
    const sharp = makeSharpCheckerRgba(16, 16);
    const blackMetrics = await evaluateFrameQuality(black, 16, 16);
    const sharpMetrics = await evaluateFrameQuality(sharp, 16, 16);
    assert.equal(blackMetrics.isBlackFrame, true);
    assert.equal(sharpMetrics.isBlackFrame, false);
    assert.ok(sharpMetrics.sharpness > blackMetrics.sharpness);

    registerVideoCodecAdapter({
      decodeFrames: async () => [
        {
          index: 0,
          timestampMs: 0,
          width: 16,
          height: 16,
          format: "raw-rgba",
          data: black,
          byteLength: black.byteLength,
        },
        {
          index: 1,
          timestampMs: 1000,
          width: 16,
          height: 16,
          format: "raw-rgba",
          data: sharp,
          byteLength: sharp.byteLength,
        },
      ],
    });

    const mp4 = makeMinimalMp4();
    const filtered = await extractVideoFrames(mp4, {
      strategy: "uniform",
      count: 2,
      format: "raw-rgba",
      qualityFilter: { skipBlackFrames: true, skipBlurryFrames: true },
    });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0]?.timestampMs, 1000);

    const sheet = await buildVideoContactSheet(mp4, {
      count: 2,
      columns: 2,
      cellMaxDimension: 32,
      showTimestamps: true,
      qualityFilter: { skipBlackFrames: true, skipBlurryFrames: true },
    });
    assert.equal(sheet.format, "webp");
    assert.equal(sheet.tiles.length, 1);
    assert.ok(sheet.byteLength > 0);
  });

  it("[MD-VID-15] probeVideo v2 returns subtitleTracks and chapters arrays", async () => {
    const mp4 = makeMinimalMp4();
    const probe = await probeVideo(mp4);
    assert.equal(probe.container, "mp4");
    assert.ok(Array.isArray(probe.subtitleTracks));
    assert.ok(Array.isArray(probe.chapters));
  });
});

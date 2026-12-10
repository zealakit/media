import assert from "node:assert/strict";
import { after, describe, test } from "node:test";

import {
  compressVideo,
  disposeVideoWorkers,
  probeVideo,
  registerVideoCodecAdapter,
} from "../dist/index.js";

after(async () => {
  registerVideoCodecAdapter(null);
  await disposeVideoWorkers();
});

function makeBox(fourcc: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.byteLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.byteLength, false);
  out.set(new TextEncoder().encode(fourcc), 4);
  out.set(payload, 8);
  return out;
}

function concatBytes(...parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}

function buildSyntheticMp4(width: number, height: number): Uint8Array {
  const ftyp = makeBox(
    "ftyp",
    new TextEncoder().encode("isom\x00\x00\x02\x00isom"),
  );
  const mvhd = makeBox("mvhd", new Uint8Array(100));
  const mvhdView = new DataView(mvhd.buffer, 8);
  mvhdView.setUint32(12, 1000, false);
  mvhdView.setUint32(16, 1000, false);

  const tkhdPayload = new Uint8Array(84);
  const tkhdView = new DataView(tkhdPayload.buffer);
  tkhdView.setUint32(12, 1, false);
  tkhdView.setUint32(76, width << 16, false);
  tkhdView.setUint32(80, height << 16, false);
  const tkhd = makeBox("tkhd", tkhdPayload);

  const hdlrPayload = new Uint8Array(24);
  hdlrPayload.set(new TextEncoder().encode("vide"), 8);
  const hdlr = makeBox("hdlr", hdlrPayload);

  const mdhdPayload = new Uint8Array(24);
  new DataView(mdhdPayload.buffer).setUint32(12, 1000, false);
  new DataView(mdhdPayload.buffer).setUint32(16, 1000, false);
  const mdhd = makeBox("mdhd", mdhdPayload);

  const avc1Payload = new Uint8Array(78);
  new DataView(avc1Payload.buffer).setUint16(24, width, false);
  new DataView(avc1Payload.buffer).setUint16(26, height, false);
  const stsdPayload = concatBytes(
    new Uint8Array([0, 0, 0, 0, 0, 0, 0, 1]),
    makeBox("avc1", avc1Payload),
  );
  const stsd = makeBox("stsd", stsdPayload);
  const stts = makeBox(
    "stts",
    new Uint8Array([0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 3, 232]),
  );
  const stsc = makeBox(
    "stsc",
    new Uint8Array([
      0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1,
    ]),
  );
  const stsz = makeBox(
    "stsz",
    new Uint8Array([0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 1]),
  );
  const stco = makeBox(
    "stco",
    new Uint8Array([0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]),
  );
  const stbl = makeBox("stbl", concatBytes(stsd, stts, stsc, stsz, stco));
  const minf = makeBox("minf", stbl);
  const mdia = makeBox("mdia", concatBytes(mdhd, hdlr, minf));
  const trak = makeBox("trak", concatBytes(tkhd, mdia));
  const moov = makeBox("moov", concatBytes(mvhd, trak));
  const mdat = makeBox("mdat", new Uint8Array([0, 0, 0, 1]));
  return concatBytes(ftyp, moov, mdat);
}

describe("@zealakit/media-video downscale-only & security boundary", () => {
  test("360p -> 720p triggers skipped_no_upscale without requiring WebCodecs", async () => {
    const mp4_360 = buildSyntheticMp4(640, 360);
    const res = await compressVideo(mp4_360, { preset: "720p" });
    assert.equal(res.status, "skipped_no_upscale");
    assert.equal(res.upscalePrevented, true);
    assert.equal(res.transcoded, false);
    assert.equal(res.width, 640);
    assert.equal(res.height, 360);
    assert.equal(res.outputBytes, mp4_360.byteLength);
    assert.equal(res.mimeType, "video/mp4");
  });

  test("ignores non-positive targetFps in video compression planning", async () => {
    const mp4_360 = buildSyntheticMp4(640, 360);
    const res = await compressVideo(mp4_360, {
      preset: "720p",
      targetFps: -5,
    });
    assert.equal(res.status, "skipped_no_upscale");
    assert.ok(
      res.targetFps === undefined ||
        (Number.isFinite(res.targetFps) && res.targetFps > 0),
    );
  });

  test("720p -> 480p and 360p compute even downscaled targets and invoke adapter", async () => {
    const mp4_720 = buildSyntheticMp4(1280, 720);
    let seenPlanWidth = 0;
    let seenPlanHeight = 0;
    registerVideoCodecAdapter({
      decodeFrames: async () => [],
      compressVideo: async (_input, plan) => {
        seenPlanWidth = plan.targetWidth;
        seenPlanHeight = plan.targetHeight;
        return {
          data: new Uint8Array([1, 2, 3]),
          bytes: new Uint8Array([1, 2, 3]),
          mimeType: "video/mp4",
          width: plan.targetWidth,
          height: plan.targetHeight,
          originalWidth: plan.sourceWidth,
          originalHeight: plan.sourceHeight,
          originalBytes: mp4_720.byteLength,
          outputBytes: 3,
          byteLength: 3,
          targetBitrateBps: plan.targetBitrateBps,
          status: "compressed",
          upscalePrevented: plan.upscalePrevented,
          transcoded: true,
        };
      },
    });
    const res480 = await compressVideo(mp4_720, { preset: "480p" });
    assert.equal(res480.width, 852);
    assert.equal(res480.height, 480);
    assert.equal(seenPlanWidth % 2, 0);
    assert.equal(seenPlanHeight % 2, 0);

    const res360 = await compressVideo(mp4_720, { preset: "360p" });
    assert.equal(res360.width, 640);
    assert.equal(res360.height, 360);
    registerVideoCodecAdapter(null);
  });

  test("rejects spoofed PNG magic bytes disguised as video", async () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0, 0, 0, 0,
    ]);
    await assert.rejects(
      () => probeVideo(png),
      /MD1002_UNSUPPORTED_FORMAT|supported video/i,
    );
  });
});

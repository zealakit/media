import assert from "node:assert/strict";
import { after, describe, test } from "node:test";

import {
  MediaError,
  disposeVideoWorkers,
  getVideoCapabilities,
  probeVideo,
  registerVideoCodecAdapter,
  trimVideo,
} from "../dist/index.js";

after(async () => {
  registerVideoCodecAdapter(null);
  await disposeVideoWorkers();
});

function makeBox(fourcc: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.byteLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.byteLength, false);
  for (let i = 0; i < 4; i++) out[4 + i] = fourcc.charCodeAt(i);
  out.set(payload, 8);
  return out;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.byteLength, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}

function buildTinyMp4(encrypted = false): Uint8Array {
  const ftyp = makeBox(
    "ftyp",
    new TextEncoder().encode("isom\x00\x00\x02\x00isom"),
  );
  const mdatPayload = new Uint8Array(20).fill(0x22);
  const mdat = makeBox("mdat", mdatPayload);

  const mvhd = new Uint8Array(96);
  new DataView(mvhd.buffer).setUint32(12, 1000, false);
  new DataView(mvhd.buffer).setUint32(16, 2000, false);

  const tkhd = new Uint8Array(84);
  new DataView(tkhd.buffer).setUint32(12, 1, false);
  new DataView(tkhd.buffer).setUint32(20, 2000, false);
  new DataView(tkhd.buffer).setUint32(76, 320 << 16, false);
  new DataView(tkhd.buffer).setUint32(80, 240 << 16, false);

  const mdhd = new Uint8Array(24);
  new DataView(mdhd.buffer).setUint32(12, 1000, false);
  new DataView(mdhd.buffer).setUint32(16, 2000, false);

  const hdlr = new Uint8Array(24);
  hdlr.set(new TextEncoder().encode("vide"), 8);

  const entry = new Uint8Array(78);
  new DataView(entry.buffer).setUint16(24, 320, false);
  new DataView(entry.buffer).setUint16(26, 240, false);
  const stsdHdr = new Uint8Array(8);
  new DataView(stsdHdr.buffer).setUint32(4, 1, false);
  const stsd = makeBox(
    "stsd",
    concatBytes([stsdHdr, makeBox(encrypted ? "encv" : "avc1", entry)]),
  );

  const stts = new Uint8Array(16);
  new DataView(stts.buffer).setUint32(4, 1, false);
  new DataView(stts.buffer).setUint32(8, 2, false);
  new DataView(stts.buffer).setUint32(12, 1000, false);

  const stss = new Uint8Array(16);
  new DataView(stss.buffer).setUint32(4, 2, false);
  new DataView(stss.buffer).setUint32(8, 1, false);
  new DataView(stss.buffer).setUint32(12, 2, false);

  const stsc = new Uint8Array(20);
  new DataView(stsc.buffer).setUint32(4, 1, false);
  new DataView(stsc.buffer).setUint32(8, 1, false);
  new DataView(stsc.buffer).setUint32(12, 2, false);
  new DataView(stsc.buffer).setUint32(16, 1, false);

  const stsz = new Uint8Array(12);
  new DataView(stsz.buffer).setUint32(4, 10, false);
  new DataView(stsz.buffer).setUint32(8, 2, false);

  const stco = new Uint8Array(12);
  new DataView(stco.buffer).setUint32(4, 1, false);
  new DataView(stco.buffer).setUint32(8, ftyp.byteLength + 8, false);

  const stbl = makeBox(
    "stbl",
    concatBytes([
      stsd,
      makeBox("stts", stts),
      makeBox("stss", stss),
      makeBox("stsc", stsc),
      makeBox("stsz", stsz),
      makeBox("stco", stco),
    ]),
  );
  const mdia = makeBox(
    "mdia",
    concatBytes([
      makeBox("mdhd", mdhd),
      makeBox("hdlr", hdlr),
      makeBox("minf", stbl),
    ]),
  );
  const trak = makeBox("trak", concatBytes([makeBox("tkhd", tkhd), mdia]));
  const moov = makeBox("moov", concatBytes([makeBox("mvhd", mvhd), trak]));
  return concatBytes([ftyp, mdat, moov]);
}

describe("@zealakit/media-video core & WebCodecs fallback", () => {
  test("EC-MED-08 enforces Uint8Array cap while streaming >256MB synthetic Blob.slice", async () => {
    const mp4 = buildTinyMp4(false);
    await assert.rejects(
      async () => probeVideo(mp4, { limits: { maxInputBytes: 64 } }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD1003_INPUT_TOO_LARGE",
    );

    // Sparse mock Blob > 256 MB simulated size with moov at tail
    const mdatEnd = new TextDecoder("latin1").decode(mp4).indexOf("moov") - 4;
    const mockBlob = {
      size: 300 * 1024 * 1024,
      type: "video/mp4",
      slice(start = 0, end = 65536) {
        const chunk = start === 0 ? mp4.slice(0, mdatEnd) : mp4.slice(mdatEnd);
        return {
          async arrayBuffer() {
            return chunk.buffer.slice(
              chunk.byteOffset,
              chunk.byteOffset + Math.min(chunk.byteLength, end - start),
            );
          },
        };
      },
      async arrayBuffer() {
        return mp4.buffer.slice(
          mp4.byteOffset,
          mp4.byteOffset + mp4.byteLength,
        );
      },
    } as unknown as Blob;

    const probed = await probeVideo(mockBlob);
    assert.equal(probed.width, 320);
    assert.equal(probed.height, 240);
    assert.equal(probed.durationMs, 2000);
  });

  test("EC-MED-12/13 accurate trim without WebCodecs throws MD3004, falls back with fallbackToKeyframe, and works with adapter", async () => {
    const mp4 = buildTinyMp4(false);
    const caps = await getVideoCapabilities();
    assert.equal(caps.keyframeTrimSupported, true);

    await assert.rejects(
      async () => trimVideo(mp4, { startMs: 0, endMs: 1000, mode: "accurate" }),
      (err: unknown) =>
        err instanceof MediaError &&
        err.code === "MD3004_WEBCODECS_UNAVAILABLE",
    );

    const fallbackRes = await trimVideo(mp4, {
      startMs: 0,
      endMs: 1000,
      mode: "accurate",
      fallbackToKeyframe: true,
    });
    assert.equal(fallbackRes.modeUsed, "keyframe");

    registerVideoCodecAdapter({
      async decodeFrames() {
        return [];
      },
      async transcodeRange(_input, _probe, opts) {
        return {
          data: mp4,
          container: "mp4",
          modeUsed: "accurate",
          actualStartMs: opts.startMs,
          actualEndMs: opts.endMs,
          durationMs: opts.endMs - opts.startMs,
          byteLength: mp4.byteLength,
        };
      },
    });
    const adapted = await trimVideo(mp4, {
      startMs: 100,
      endMs: 900,
      mode: "accurate",
    });
    assert.equal(adapted.modeUsed, "accurate");
    registerVideoCodecAdapter(null);
  });

  test("EC-MED-04 encrypted MP4 throws MD3002_ENCRYPTED_MEDIA and invalid range throws MD3005", async () => {
    const encMp4 = buildTinyMp4(true);
    await assert.rejects(
      async () => probeVideo(encMp4),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD3002_ENCRYPTED_MEDIA",
    );

    const mp4 = buildTinyMp4(false);
    await assert.rejects(
      async () => trimVideo(mp4, { startMs: 1500, endMs: 500 }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD3005_INVALID_TRIM_RANGE",
    );
  });
});

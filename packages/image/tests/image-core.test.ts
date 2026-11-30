import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";
import {
  MediaError,
  convertImage,
  disposeImageWorkers,
  initImageWasm,
  probeImage,
  resizeImage,
  stripImageMetadata,
  transformImage,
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
  await disposeImageWorkers();
});

describe("@zealakit/media-image core & edge cases", () => {
  it("[MD-ABI-05] EC-MED-01: rejects empty/short buffers with MD1001_EMPTY_OR_TRUNCATED", async () => {
    await assert.rejects(
      () => probeImage(new Uint8Array(0), { worker: false }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD1001_EMPTY_OR_TRUNCATED",
    );
    await assert.rejects(
      () => probeImage(new Uint8Array(11), { worker: false }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD1001_EMPTY_OR_TRUNCATED",
    );
  });

  it("[MD-ABI-05] EC-MED-02/16: rejects SVG & unknown bytes", async () => {
    const svg = new TextEncoder().encode(
      "<svg><script>alert(1)</script></svg>",
    );
    await assert.rejects(
      () => probeImage(svg, { worker: false }),
      (err: unknown) =>
        err instanceof MediaError &&
        err.code === "MD2002_VECTOR_SVG_NOT_ALLOWED",
    );
    const garbage = new TextEncoder().encode("NOT_A_VALID_IMAGE_HEADER_BYTES");
    await assert.rejects(
      () => probeImage(garbage, { worker: false }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD1002_UNSUPPORTED_FORMAT",
    );
  });

  it("[MD-ABI-06] EC-MED-07: forged 100000x100000 PNG rejects MD2001_DIMENSIONS_EXCEEDED quickly", async () => {
    const fake = new Uint8Array(33);
    fake.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const dv = new DataView(fake.buffer);
    dv.setUint32(8, 13, false);
    fake.set([0x49, 0x48, 0x44, 0x52], 12);
    dv.setUint32(16, 100_000, false);
    dv.setUint32(20, 100_000, false);
    fake[24] = 8;
    fake[25] = 6;
    const t0 = performance.now();
    await assert.rejects(
      () => probeImage(fake, { worker: false }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD2001_DIMENSIONS_EXCEEDED",
    );
    assert.ok(performance.now() - t0 < 200);
  });

  it("[MD-BRG-05] EC-MED-09: pre-aborted AbortSignal rejects with MD1005_ABORTED", async () => {
    const ac = new AbortController();
    ac.abort();
    await assert.rejects(
      () =>
        transformImage(MINIMAL_1X1_PNG, {
          format: "webp",
          signal: ac.signal,
        }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD1005_ABORTED",
    );
  });

  it("[MD-ABI-04] EC-MED-14: pooled Buffer subarray transforms exact bytes cleanly", async () => {
    const slab = Buffer.allocUnsafe(8192);
    const offset = 256;
    slab.set(MINIMAL_1X1_PNG, offset);
    const view = slab.subarray(offset, offset + MINIMAL_1X1_PNG.length);
    const res = await resizeImage(view, {
      width: 4,
      height: 4,
      fit: "exact",
      format: "webp",
      worker: false,
    });
    assert.equal(res.width, 4);
    assert.equal(res.height, 4);
    assert.equal(res.format, "webp");
  });

  it("[MD-BRG-02] EC-MED-15: explicit initImageWasm(wasmBuffer) + worker:false parity", async () => {
    const wasmPath = path.join(process.cwd(), "wasm", "media_image_wasm.wasm");
    const wasmBytes = readFileSync(wasmPath);
    await initImageWasm(wasmBytes);
    const probe = await probeImage(MINIMAL_1X1_PNG, { worker: false });
    assert.equal(probe.format, "png");
    assert.equal(probe.width, 1);
    assert.equal(probe.height, 1);
  });

  it("[MD-IMG-05] non-AVIF worker transforms succeed without loading AVIF module", async () => {
    const jpegRes = await convertImage(MINIMAL_1X1_PNG, "jpeg", {
      quality: 85,
      worker: true,
    });
    assert.equal(jpegRes.format, "jpeg");
    const stripped = await stripImageMetadata(jpegRes.data, { worker: false });
    assert.equal(stripped.format, "jpeg");
  });
});

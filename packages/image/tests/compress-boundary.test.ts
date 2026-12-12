import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import {
  compressImage,
  disposeImageWorkers,
  resizeImage,
} from "../dist/index.js";

after(async () => {
  await disposeImageWorkers();
});

async function makeSolidPng(
  width: number,
  height: number,
): Promise<Uint8Array> {
  // Build minimal uncompressed RGBA PNG via Wasm transformImage from 1x1 PNG?
  // Even simpler: 1x1 PNG upscaled once with explicit withoutEnlargement: false!
  const ONE_BY_ONE_PNG = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
    0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0xf0,
    0x1f, 0x00, 0x05, 0x00, 0x01, 0xff, 0x89, 0x99, 0x3d, 0x1d, 0x00, 0x00,
    0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  const res = await resizeImage(ONE_BY_ONE_PNG, {
    width,
    height,
    fit: "exact",
    format: "png",
  });
  return res.data;
}

describe("@zealakit/media-image downscale-only & boundary guards", () => {
  it("clamps single-axis upscale (800x600 -> 1000x400) when withoutEnlargement is true", async () => {
    const src = await makeSolidPng(80, 60);
    const res = await resizeImage(src, {
      width: 100,
      height: 40,
      fit: "exact",
      withoutEnlargement: true,
      format: "png",
    });
    assert.ok(res.width <= 80, `width ${res.width} must not exceed 80`);
    assert.ok(res.height <= 40, `height ${res.height} must not exceed 40`);
  });

  it("compressImage never upscales 100x100 when target is 1000x1000", async () => {
    const src = await makeSolidPng(100, 100);
    const res = await compressImage(src, {
      maxWidth: 1000,
      maxHeight: 1000,
      format: "png",
    });
    assert.equal(res.width, 100);
    assert.equal(res.height, 100);
    assert.equal(res.upscalePrevented, true);
    assert.equal(res.status, "skipped_no_upscale");
    assert.equal(res.metadataStripped, false);
  });

  it("compressImage reports metadataStripped true when re-encoding", async () => {
    const src = await makeSolidPng(100, 100);
    const res = await compressImage(src, {
      maxWidth: 50,
      maxHeight: 50,
      format: "jpeg",
    });
    assert.equal(res.status, "compressed");
    assert.equal(res.metadataStripped, true);
  });

  it("rejects extreme resize target dimensions (100000x100000)", async () => {
    const src = await makeSolidPng(8, 8);
    await assert.rejects(
      () =>
        resizeImage(src, {
          width: 100_000,
          height: 100_000,
          fit: "exact",
        }),
      /MD2001_DIMENSIONS_EXCEEDED|dimensions/i,
    );
  });
});

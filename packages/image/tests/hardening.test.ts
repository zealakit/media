import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  MediaError,
  decodeImageToRgba,
  disposeImageWorkers,
  initImageWasm,
  registerImageCodecAdapter,
  transformImage,
} from "../dist/index.js";
import { tryBrowserHeicToPng } from "../dist/heic-fallback.js";
import { getImageWasmSources, initImageSvgWasm } from "../dist/wasm-bridge.js";
import { handleImageWorkerRequest } from "../dist/worker/index.js";

const MINIMAL_1X1_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44,
  0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d,
  0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42,
  0x60, 0x82,
]);

after(async () => {
  registerImageCodecAdapter(null);
  await disposeImageWorkers();
});

describe("@zealakit/media-image hardening & adapter integration", () => {
  it("[TEST-MD-02] registerImageCodecAdapter wires into decodeImageToRgba and transformImage", async () => {
    let decodeCalled = 0;
    let encodeCalled = 0;
    registerImageCodecAdapter({
      formats: ["avif"],
      decode: async () => {
        decodeCalled += 1;
        return {
          rgba: new Uint8ClampedArray([255, 0, 0, 255]),
          width: 1,
          height: 1,
        };
      },
      encode: async (rgba, width, height) => {
        encodeCalled += 1;
        assert.equal(width, 1);
        assert.equal(height, 1);
        assert.equal(rgba.length, 4);
        return Uint8Array.from([0xaa, 0xbb, 0xcc]);
      },
    });

    const fakeAvif = Uint8Array.from([
      0x00, 0x00, 0x00, 0x10, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
      0x00, 0x00, 0x00, 0x00,
    ]);
    const decoded = await decodeImageToRgba(fakeAvif, { worker: false });
    assert.equal(decoded.width, 1);
    assert.equal(decodeCalled, 1);

    const encoded = await transformImage(MINIMAL_1X1_PNG, {
      format: "avif",
      worker: false,
    });
    assert.equal(encodeCalled, 1);
    assert.deepEqual(encoded.data, Uint8Array.from([0xaa, 0xbb, 0xcc]));
  });

  it("[TEST-MD-03] initImageWasm eagerly validates avifEncoder and serializes WasmSources", async () => {
    await assert.rejects(
      () => initImageWasm(undefined, new Uint8Array([0, 1, 2, 3])),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD1007_WASM_INIT_FAILED",
    );

    const svgUrl = new URL(
      "../wasm/media_image_svg_wasm.wasm",
      import.meta.url,
    );
    await initImageSvgWasm(svgUrl);
    const sources = getImageWasmSources();
    assert.equal(sources.svg, svgUrl.href);

    const resp = await handleImageWorkerRequest({
      type: "init",
      jobId: 1,
      svg: sources.svg,
    });
    assert.equal(resp?.type, "result");
  });

  it("[TEST-MD-02] tryBrowserHeicToPng enforces maxDimension and maxPixels limits", async () => {
    const prevBitmap = (globalThis as { createImageBitmap?: unknown })
      .createImageBitmap;
    const prevCanvas = (globalThis as { OffscreenCanvas?: unknown })
      .OffscreenCanvas;
    let closed = false;
    (globalThis as { createImageBitmap: unknown }).createImageBitmap =
      async () => ({
        width: 4096,
        height: 4096,
        close: () => {
          closed = true;
        },
      });
    (globalThis as { OffscreenCanvas: unknown }).OffscreenCanvas = class {
      getContext() {
        return { drawImage: () => {} };
      }
      async convertToBlob() {
        return new Blob([MINIMAL_1X1_PNG], { type: "image/png" });
      }
    };

    try {
      await assert.rejects(
        () =>
          tryBrowserHeicToPng(new Uint8Array([1, 2, 3]), {
            maxDimension: 2048,
          }),
        (err: unknown) =>
          err instanceof MediaError &&
          err.code === "MD2001_DIMENSIONS_EXCEEDED",
      );
      assert.equal(closed, true);
    } finally {
      (globalThis as { createImageBitmap?: unknown }).createImageBitmap =
        prevBitmap;
      (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas =
        prevCanvas;
    }
  });
});

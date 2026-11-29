import assert from "node:assert/strict";
import { after, describe, test } from "node:test";

import {
  compositeImageGrid,
  decodeImageToRgba,
  disposeImageWorkers,
  probeImageStream,
  redactImageRegions,
  transformImage,
} from "../dist/index.js";
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toMcpTools,
} from "../dist/tools/index.js";

after(async () => {
  await disposeImageWorkers();
});

// Minimal 1x1 PNG
const TINY_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44,
  0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d,
  0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42,
  0x60, 0x82,
]);

describe("@zealakit/media-image Phase 6 adjustments, redaction, grid, and ReadableStream", () => {
  test("[EC-MED-26][EC-MED-27] probeImageStream, adjustments, redactImageRegions, compositeImageGrid, and tools", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(TINY_PNG.subarray(0, 20));
        controller.enqueue(TINY_PNG.subarray(20));
        controller.close();
      },
    });
    const probed = await probeImageStream(stream);
    assert.equal(probed.format, "png");
    assert.equal(probed.width, 1);
    assert.equal(probed.height, 1);

    const adjusted = await transformImage(TINY_PNG, {
      adjustments: { brightness: 0.5, contrast: 0.15, grayscale: true },
      format: "png",
    });
    assert.equal(adjusted.width, 1);
    const adjustedRgba = await decodeImageToRgba(adjusted.data);
    assert.ok(
      (adjustedRgba.rgba[0] ?? 0) >= 100,
      `expected brightness adjustment to raise R channel, got ${adjustedRgba.rgba[0]}`,
    );

    const redacted = await redactImageRegions(
      TINY_PNG,
      [{ unit: "ratio", x: 0, y: 0, width: 0.5, height: 0.5, mode: "solid" }],
      { format: "png" },
    );
    assert.equal(redacted.metadataStripped, true);
    assert.equal(redacted.redactedCount, 1);

    const grid = await compositeImageGrid([TINY_PNG, TINY_PNG], {
      columns: 2,
      tileWidthPx: 32,
      tileHeightPx: 32,
      format: "png",
    });
    assert.equal(grid.tileCount, 2);
    assert.equal(grid.tiles.length, 2);

    assert.equal(MEDIA_IMAGE_TOOL_DEFINITIONS.length, 5);
    const mcp = toMcpTools(MEDIA_IMAGE_TOOL_DEFINITIONS);
    assert.equal(mcp.length, 5);

    const store = new Map<string, Uint8Array>([["img-1", TINY_PNG]]);
    const exec = createMediaToolExecutor({
      getBytes: async (ref) => {
        const b = store.get(ref);
        if (!b) throw new Error(`Missing ${ref}`);
        return b;
      },
      putBytes: async (b) => {
        const id = `out-${store.size + 1}`;
        store.set(id, b);
        return id;
      },
    });
    const gridToolRes = await exec.execute("media_image_composite_grid", {
      fileRefs: ["img-1", "img-1"],
      columns: 2,
      format: "png",
    });
    assert.equal(gridToolRes.ok, true);

    const transformToolRes = await exec.execute("media_image_transform", {
      fileRef: "img-1",
      format: "png",
      adjustments: { brightness: 0.5, contrast: 0.2, saturation: -0.5 },
    });
    assert.equal(transformToolRes.ok, true);
    if (transformToolRes.ok) {
      const outBytes = store.get(String(transformToolRes.data["outputRef"]));
      assert.ok(outBytes !== undefined);
      const toolRgba = await decodeImageToRgba(outBytes);
      assert.ok(
        (toolRgba.rgba[0] ?? 0) >= 100,
        `expected tool adjustments to raise R channel, got ${toolRgba.rgba[0]}`,
      );
    }
  });
});

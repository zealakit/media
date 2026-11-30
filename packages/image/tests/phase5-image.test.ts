import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  MediaError,
  analyzeImage,
  compareImageFingerprints,
  disposeImageWorkers,
  probeImage,
  rasterizeVector,
  redactImageRegions,
  transformImage,
} from "../dist/index.js";

const SAMPLE_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44,
  0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d,
  0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42,
  0x60, 0x82,
]);

const SAFE_SVG = new TextEncoder().encode(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect x="4" y="4" width="56" height="56" fill="#ff0000"/><circle cx="32" cy="32" r="16" fill="#00ff00"/></svg>`,
);

const UNSAFE_SVG = new TextEncoder().encode(
  `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><script>alert(1)</script></svg>`,
);

after(async () => {
  await disposeImageWorkers();
});

describe("@zealakit/media-image Phase 5 features", () => {
  it("[MD-IMG-12] [MD-IMG-15] selective metadata policy + standardized verification", async () => {
    const res = await transformImage(SAMPLE_PNG, {
      worker: false,
      resize: { width: 16, height: 16, fit: "exact" },
      format: "webp",
      metadata: {
        stripAll: false,
        stripSensitive: true,
        retainFields: ["copyright", "orientation"],
      },
    });
    assert.ok(res.verification);
    assert.equal(res.verification.outputWidth, 16);
    assert.equal(res.verification.outputHeight, 16);
    assert.equal(res.verification.gpsStripped, true);
    assert.deepEqual(res.verification.retainedMetadataFields, [
      "copyright",
      "orientation",
    ]);
  });

  it("[MD-IMG-13] analyzeImage extracts palette, ThumbHash/LQIP, and perceptual fingerprints", async () => {
    const base = await transformImage(SAMPLE_PNG, {
      worker: false,
      resize: { width: 32, height: 32, fit: "exact" },
      format: "png",
    });
    const analysis = await analyzeImage(base.data, {
      worker: false,
      paletteMaxColors: 4,
      placeholderKind: "both",
    });
    assert.equal(analysis.width, 32);
    assert.equal(analysis.height, 32);
    assert.ok(analysis.palette.length >= 1);
    assert.ok(analysis.placeholder.thumbhashBase64);
    assert.ok(
      analysis.placeholder.data && analysis.placeholder.data.byteLength > 0,
    );
    assert.equal(analysis.fingerprints.dhash64.length, 16);
    assert.equal(analysis.fingerprints.phash64.length, 16);

    const cmp = compareImageFingerprints(
      analysis.fingerprints,
      analysis.fingerprints,
    );
    assert.equal(cmp.dhashDistance, 0);
    assert.equal(cmp.phashDistance, 0);
    assert.equal(cmp.similarity, 1);

    assert.throws(
      () =>
        compareImageFingerprints(
          { dhash64: "not-hex!", phash64: "0000000000000000" },
          analysis.fingerprints,
        ),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD1006_INVALID_TOOL_ARGS",
    );
  });

  it("[MD-IMG-14] EC-MED-36: rasterizeVector handles safe SVG while transformImage keeps blocking SVG", async () => {
    await assert.rejects(
      () => probeImage(SAFE_SVG, { worker: false }),
      (err: unknown) =>
        err instanceof MediaError &&
        err.code === "MD2002_VECTOR_SVG_NOT_ALLOWED",
    );

    const raster = await rasterizeVector(SAFE_SVG, {
      worker: false,
      width: 64,
      height: 64,
      format: "png",
    });
    assert.equal(raster.format, "png");
    assert.equal(raster.width, 64);
    assert.equal(raster.height, 64);
    assert.ok(raster.verification?.metadataStripped);

    await assert.rejects(
      () => rasterizeVector(UNSAFE_SVG, { worker: false }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD2008_SVG_RASTERIZE_UNSAFE",
    );
  });

  it("[MD-IMG-14] EC-MED-42: polygon/ellipse redaction masks work and reject <3 vertices with MD2009", async () => {
    const base = await transformImage(SAMPLE_PNG, {
      worker: false,
      resize: { width: 32, height: 32, fit: "exact" },
      format: "png",
    });
    const ok = await redactImageRegions(
      base.data,
      [
        {
          x: 0,
          y: 0,
          width: 32,
          height: 32,
          mode: "solid",
          colorRgba: [255, 0, 0, 255],
          mask: {
            shape: "polygon",
            unit: "px",
            points: [
              { x: 4, y: 4 },
              { x: 28, y: 4 },
              { x: 16, y: 28 },
            ],
          },
        },
      ],
      { worker: false, format: "png" },
    );
    assert.equal(ok.redactedCount, 1);
    assert.equal(ok.verification?.redactionVerified, true);

    await assert.rejects(
      () =>
        redactImageRegions(
          base.data,
          [
            {
              x: 0,
              y: 0,
              width: 10,
              height: 10,
              mask: {
                shape: "polygon",
                points: [
                  { x: 1, y: 1 },
                  { x: 5, y: 5 },
                ],
              },
            },
          ],
          { worker: false },
        ),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD2009_INVALID_MASK_POLYGON",
    );
  });
});

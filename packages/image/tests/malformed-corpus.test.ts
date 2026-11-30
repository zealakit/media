import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  MediaError,
  disposeImageWorkers,
  probeImage,
  rasterizeVector,
  transformImage,
} from "../dist/index.js";

after(async () => {
  await disposeImageWorkers();
});

describe("@zealakit/media-image malformed & hostile corpus", () => {
  it("EC-MED-36 / EC-MED-37: rejects hostile SVG payloads with MD2008_SVG_RASTERIZE_UNSAFE", async () => {
    const payloads = [
      `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>x</div></foreignObject></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg" onload="fetch('https://evil.test')"></svg>`,
      `<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg>&xxe;</svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.test/x.png"/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/svg+xml;base64,PHN2Zz4="/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><iframe src="about:blank"></iframe></svg>`,
    ];
    for (const xml of payloads) {
      await assert.rejects(
        () => rasterizeVector(new TextEncoder().encode(xml), { worker: false }),
        (err: unknown) =>
          err instanceof MediaError &&
          err.code === "MD2008_SVG_RASTERIZE_UNSAFE",
      );
    }
  });

  it("handles truncated & corrupt magic-byte payloads deterministically", async () => {
    const corrupt = [
      new Uint8Array(0),
      new Uint8Array([0xff, 0xd8, 0xff]),
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      new TextEncoder().encode("not-an-image"),
    ];
    for (const buf of corrupt) {
      await assert.rejects(
        () => probeImage(buf, { worker: false }),
        (err: unknown) => err instanceof MediaError,
      );
      await assert.rejects(
        () => transformImage(buf, { worker: false, format: "webp" }),
        (err: unknown) => err instanceof MediaError,
      );
    }
  });
});

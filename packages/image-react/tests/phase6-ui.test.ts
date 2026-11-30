import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { ImageRedactionBox } from "../dist/index.js";

describe("@zealakit/media-image-react Phase 6 ImageRedactionBox", () => {
  test("renders ImageRedactionBox with data-redaction-mode", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    flushSync(() => {
      root.render(
        createElement(ImageRedactionBox, {
          regions: [
            {
              unit: "ratio",
              x: 0.1,
              y: 0.2,
              width: 0.3,
              height: 0.2,
              mode: "pixelate",
            },
          ],
        }),
      );
    });

    const box = container.querySelector('[data-slot="image-redaction-box"]');
    assert.ok(box);
    assert.equal(box.getAttribute("data-redaction-count"), "1");
    const reg = container.querySelector('[data-slot="image-redaction-region"]');
    assert.ok(reg);
    assert.equal(reg.getAttribute("data-redaction-mode"), "pixelate");

    root.unmount();
    container.remove();
  });
});

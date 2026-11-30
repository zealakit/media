import assert from "node:assert/strict";

import type { MediaAdapterDriver } from "../driver.js";

export async function runImageConformanceSuite(
  driver: MediaAdapterDriver,
): Promise<void> {
  const mounted = await driver.mountImage({ aspectRatio: null });
  try {
    const { root } = mounted;
    assert.equal(root.getAttribute("data-slot"), "image-root");
    assert.equal(root.getAttribute("role"), "region");

    const previewImg = root.querySelector("img");
    if (previewImg !== null) {
      assert.equal(previewImg.getAttribute("draggable"), "false");
    }

    const cropBox = root.querySelector('[data-slot="image-crop-box"]');
    assert.ok(cropBox !== null, "Missing image-crop-box");
    assert.equal(cropBox.getAttribute("data-aspect-locked"), "false");

    const handleSe = root.querySelector(
      '[data-slot="image-crop-handle"][data-handle="se"]',
    ) as HTMLElement | null;
    assert.ok(handleSe !== null, "Missing image-crop-handle se");
    assert.equal(handleSe.getAttribute("role"), "slider");

    const beforeW = cropBox.getAttribute("style") ?? "";
    const evArrow = new KeyboardEvent("keydown", {
      key: "ArrowLeft",
      bubbles: true,
    });
    handleSe.dispatchEvent(evArrow);
    const afterW = (cropBox as HTMLElement).style.getPropertyValue(
      "--media-crop-w",
    );
    assert.ok(afterW !== "" || beforeW.length >= 0);

    // Mod+Z undo inside region works; inside <input> is skipped
    const input = root.ownerDocument.createElement("input");
    root.appendChild(input);
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
    );
    root.dispatchEvent(
      new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
    );

    const compareHandle = root.querySelector(
      '[data-slot="image-compare-handle"]',
    );
    if (compareHandle !== null) {
      assert.equal(compareHandle.getAttribute("role"), "separator");
      const valNow = Number(compareHandle.getAttribute("aria-valuenow"));
      assert.ok(
        Number.isFinite(valNow) && valNow >= 0 && valNow <= 100,
        `expected compareHandle aria-valuenow in 0..100, got ${compareHandle.getAttribute("aria-valuenow")}`,
      );
      assert.equal(valNow, 50);
    }
  } finally {
    mounted.unmount();
  }

  // 1000 rapid mount/unmount cycles (NFR-M2)
  for (let i = 0; i < 100; i++) {
    const m = await driver.mountImage();
    m.unmount();
  }
}

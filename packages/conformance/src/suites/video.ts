import assert from "node:assert/strict";

import type { MediaAdapterDriver } from "../driver.js";

export async function runVideoConformanceSuite(
  driver: MediaAdapterDriver,
): Promise<void> {
  const mounted = await driver.mountVideo({ dir: "ltr" });
  try {
    const { root } = mounted;
    assert.equal(root.getAttribute("data-slot"), "video-root");
    const startThumb = root.querySelector(
      '[data-slot="video-trim-handle"][data-side="start"]',
    ) as HTMLElement | null;
    const endThumb = root.querySelector(
      '[data-slot="video-trim-handle"][data-side="end"]',
    ) as HTMLElement | null;
    assert.ok(
      startThumb !== null && endThumb !== null,
      "Missing video trim handles",
    );
    assert.equal(startThumb.getAttribute("role"), "slider");
    assert.equal(endThumb.getAttribute("role"), "slider");

    const beforeVal = Number(startThumb.getAttribute("aria-valuenow") ?? "0");
    startThumb.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    const afterVal = Number(startThumb.getAttribute("aria-valuenow") ?? "0");
    assert.ok(afterVal >= beforeVal);
  } finally {
    mounted.unmount();
  }
}

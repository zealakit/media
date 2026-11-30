import assert from "node:assert/strict";

import type { MediaAdapterDriver } from "../driver.js";

export async function runAudioConformanceSuite(
  driver: MediaAdapterDriver,
): Promise<void> {
  const mounted = await driver.mountAudio({ dir: "ltr" });
  try {
    const { root } = mounted;
    assert.equal(root.getAttribute("data-slot"), "audio-root");
    const startThumb = root.querySelector(
      '[data-slot="audio-trim-handle"][data-side="start"]',
    ) as HTMLElement | null;
    const endThumb = root.querySelector(
      '[data-slot="audio-trim-handle"][data-side="end"]',
    ) as HTMLElement | null;
    assert.ok(
      startThumb !== null && endThumb !== null,
      "Missing audio trim handles",
    );
    assert.equal(startThumb.getAttribute("role"), "slider");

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

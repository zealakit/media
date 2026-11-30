import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { VideoSegmentTrack } from "../dist/index.js";

describe("@zealakit/media-video-react Phase 6 VideoSegmentTrack", () => {
  test("renders kept and removed video segments", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    flushSync(() => {
      root.render(
        createElement(VideoSegmentTrack, {
          durationMs: 10000,
          segments: [
            { startMs: 0, endMs: 4000, kept: true },
            { startMs: 4000, endMs: 6000, kept: false },
          ],
        }),
      );
    });

    const track = container.querySelector('[data-slot="video-segment-track"]');
    assert.ok(track);
    assert.equal(track.getAttribute("data-segment-count"), "2");
    const items = container.querySelectorAll(
      '[data-slot="video-segment-item"]',
    );
    assert.equal(items.length, 2);
    assert.equal(items[0]?.getAttribute("data-segment-kept"), "true");
    assert.equal(items[1]?.getAttribute("data-segment-kept"), "false");

    root.unmount();
    container.remove();
  });
});

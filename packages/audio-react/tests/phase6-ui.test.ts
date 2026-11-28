import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { AudioWaveform } from "../dist/index.js";

describe("@zealakit/media-audio-react Phase 6 AudioWaveform speaker turns", () => {
  test("renders data-speaker-turn markers on AudioWaveform", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    flushSync(() => {
      root.render(
        createElement(AudioWaveform, {
          durationMs: 4000,
          speakerHints: [
            {
              speakerId: "S1",
              startMs: 0,
              endMs: 1800,
              confidence: 0.85,
              pitchHz: 140,
            },
            {
              speakerId: "S2",
              startMs: 2000,
              endMs: 3900,
              confidence: 0.88,
              pitchHz: 215,
            },
          ],
        }),
      );
    });

    const markers = container.querySelectorAll(
      '[data-slot="audio-speaker-turn"]',
    );
    assert.equal(markers.length, 2);
    assert.equal(markers[0]?.getAttribute("data-speaker-turn"), "S1");
    assert.equal(markers[1]?.getAttribute("data-speaker-turn"), "S2");

    root.unmount();
    container.remove();
  });
});

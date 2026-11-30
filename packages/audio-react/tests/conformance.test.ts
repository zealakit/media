import { describe, test } from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import {
  runAudioConformanceSuite,
  type MediaAdapterDriver,
} from "@zealakit/media-conformance";

import { AudioRoot, AudioTrimHandle, AudioWaveform } from "../dist/index.js";

const reactDriver: MediaAdapterDriver = {
  name: "react",
  async mountImage() {
    throw new Error("not used");
  },
  async mountVideo() {
    throw new Error("not used");
  },
  async mountAudio(opts) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    flushSync(() => {
      root.render(
        createElement(
          AudioRoot,
          {
            durationMs: 10000,
            trimStartMs: 1000,
            trimEndMs: 8000,
            dir: opts?.dir,
          },
          createElement(
            AudioWaveform,
            null,
            createElement(AudioTrimHandle, { side: "start" }),
            createElement(AudioTrimHandle, { side: "end" }),
          ),
        ),
      );
    });
    const mountedRoot = container.firstElementChild as HTMLElement;
    return {
      root: mountedRoot,
      unmount() {
        flushSync(() => root.unmount());
        container.remove();
      },
    };
  },
};

describe("@zealakit/media-audio-react conformance", () => {
  test("passes shared audio conformance suite", async () => {
    await runAudioConformanceSuite(reactDriver);
  });
});

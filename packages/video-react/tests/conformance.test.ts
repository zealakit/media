import { describe, test } from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import {
  runVideoConformanceSuite,
  type MediaAdapterDriver,
} from "@zealakit/media-conformance";

import { VideoRoot, VideoTrimHandle, VideoTrimmer } from "../dist/index.js";

const reactDriver: MediaAdapterDriver = {
  name: "react",
  async mountImage() {
    throw new Error("not used");
  },
  async mountVideo(opts) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    flushSync(() => {
      root.render(
        createElement(
          VideoRoot,
          {
            durationMs: 10000,
            trimStartMs: 1000,
            trimEndMs: 8000,
            dir: opts?.dir,
          },
          createElement(
            VideoTrimmer,
            null,
            createElement(VideoTrimHandle, { side: "start" }),
            createElement(VideoTrimHandle, { side: "end" }),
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
  async mountAudio() {
    throw new Error("not used");
  },
};

describe("@zealakit/media-video-react conformance", () => {
  test("passes shared video conformance suite", async () => {
    await runVideoConformanceSuite(reactDriver);
  });
});

import { describe, test } from "node:test";

import {
  runVideoConformanceSuite,
  type MediaAdapterDriver,
} from "@zealakit/media-conformance";

import { createVideoTrimmer } from "../dist/index.js";

const vanillaDriver: MediaAdapterDriver = {
  name: "vanilla",
  async mountImage() {
    throw new Error("not used");
  },
  async mountVideo(opts) {
    const root = document.createElement("div");
    if (opts?.dir) root.setAttribute("dir", opts.dir);
    const trimmer = document.createElement("div");
    trimmer.setAttribute("data-slot", "video-trimmer");
    const start = document.createElement("button");
    start.setAttribute("data-slot", "video-trim-handle");
    start.setAttribute("data-side", "start");
    const end = document.createElement("button");
    end.setAttribute("data-slot", "video-trim-handle");
    end.setAttribute("data-side", "end");
    trimmer.append(start, end);
    root.appendChild(trimmer);
    document.body.appendChild(root);

    const inst = createVideoTrimmer(root, { durationMs: 10_000 });
    return {
      root,
      unmount() {
        inst.destroy();
        root.remove();
      },
    };
  },
  async mountAudio() {
    throw new Error("not used");
  },
};

describe("@zealakit/media-video-vanilla conformance", () => {
  test("passes shared video conformance suite", async () => {
    await runVideoConformanceSuite(vanillaDriver);
  });
});

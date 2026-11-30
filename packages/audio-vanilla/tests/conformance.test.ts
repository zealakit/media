import { describe, test } from "node:test";

import {
  runAudioConformanceSuite,
  type MediaAdapterDriver,
} from "@zealakit/media-conformance";

import { createAudioTrimmer } from "../dist/index.js";

const vanillaDriver: MediaAdapterDriver = {
  name: "vanilla",
  async mountImage() {
    throw new Error("not used");
  },
  async mountVideo() {
    throw new Error("not used");
  },
  async mountAudio(opts) {
    const root = document.createElement("div");
    if (opts?.dir) root.setAttribute("dir", opts.dir);
    const waveform = document.createElement("div");
    waveform.setAttribute("data-slot", "audio-waveform");
    const startHandle = document.createElement("button");
    startHandle.setAttribute("data-slot", "audio-trim-handle");
    startHandle.setAttribute("data-side", "start");
    const endHandle = document.createElement("button");
    endHandle.setAttribute("data-slot", "audio-trim-handle");
    endHandle.setAttribute("data-side", "end");
    waveform.appendChild(startHandle);
    waveform.appendChild(endHandle);
    root.appendChild(waveform);
    document.body.appendChild(root);

    const inst = createAudioTrimmer(root, {
      durationMs: 10000,
      trimStartMs: 1000,
      trimEndMs: 8000,
    });
    return {
      root,
      unmount() {
        inst.destroy();
        root.remove();
      },
    };
  },
};

describe("@zealakit/media-audio-vanilla conformance", () => {
  test("passes shared audio conformance suite", async () => {
    await runAudioConformanceSuite(vanillaDriver);
  });
});

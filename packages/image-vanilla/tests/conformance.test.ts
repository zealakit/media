import { describe, test } from "node:test";

import {
  runImageConformanceSuite,
  type MediaAdapterDriver,
} from "@zealakit/media-conformance";

import { createImageStudio } from "../dist/index.js";

const vanillaDriver: MediaAdapterDriver = {
  name: "vanilla",
  async mountImage(opts) {
    const root = document.createElement("div");
    if (opts?.dir) root.setAttribute("dir", opts.dir);
    const img = document.createElement("img");
    root.appendChild(img);
    const cropBox = document.createElement("div");
    cropBox.setAttribute("data-slot", "image-crop-box");
    for (const h of ["nw", "n", "ne", "e", "se", "s", "sw", "w"]) {
      const btn = document.createElement("button");
      btn.setAttribute("data-slot", "image-crop-handle");
      btn.setAttribute("data-handle", h);
      cropBox.appendChild(btn);
    }
    root.appendChild(cropBox);
    const compare = document.createElement("div");
    compare.setAttribute("data-slot", "image-compare-handle");
    root.appendChild(compare);
    document.body.appendChild(root);

    const inst = createImageStudio(root, { aspectRatio: opts?.aspectRatio });
    return {
      root,
      unmount() {
        inst.destroy();
        root.remove();
      },
    };
  },
  async mountVideo() {
    throw new Error("not used");
  },
  async mountAudio() {
    throw new Error("not used");
  },
};

describe("@zealakit/media-image-vanilla conformance", () => {
  test("passes shared image conformance suite", async () => {
    await runImageConformanceSuite(vanillaDriver);
  });
});

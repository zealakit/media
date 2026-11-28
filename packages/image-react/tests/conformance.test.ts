import { describe, test } from "node:test";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import {
  runImageConformanceSuite,
  type MediaAdapterDriver,
} from "@zealakit/media-conformance";

import {
  ImageCompareHandle,
  ImageCropBox,
  ImageCropHandle,
  ImageRoot,
} from "../dist/index.js";

const reactDriver: MediaAdapterDriver = {
  name: "react",
  async mountImage(opts) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    flushSync(() => {
      root.render(
        createElement(
          ImageRoot,
          { aspectRatio: opts?.aspectRatio, dir: opts?.dir },
          createElement("img", { draggable: "false" }),
          createElement(
            ImageCropBox,
            null,
            ...(["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const).map(
              (handle) =>
                createElement(ImageCropHandle, { key: handle, handle }),
            ),
          ),
          createElement(ImageCompareHandle, null),
        ),
      );
    });
    const mountedRoot = container.firstElementChild as HTMLElement;
    await new Promise((r) => setTimeout(r, 0));
    return {
      root: mountedRoot,
      unmount() {
        flushSync(() => root.unmount());
        container.remove();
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

describe("@zealakit/media-image-react conformance", () => {
  test("passes shared image conformance suite", async () => {
    await runImageConformanceSuite(reactDriver);
  });
});

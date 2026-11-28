import { describe, test } from "node:test";
import { createApp, h } from "vue";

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

const vueDriver: MediaAdapterDriver = {
  name: "vue",
  async mountImage(opts) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const app = createApp({
      render() {
        return h(
          ImageRoot,
          { aspectRatio: opts?.aspectRatio ?? null, dir: opts?.dir },
          {
            default: () => [
              h("img", { draggable: "false" }),
              h(ImageCropBox, null, {
                default: () =>
                  (["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const).map(
                    (handle) => h(ImageCropHandle, { key: handle, handle }),
                  ),
              }),
              h(ImageCompareHandle),
            ],
          },
        );
      },
    });
    app.mount(host);
    const mountedRoot = host.firstElementChild as HTMLElement;
    return {
      root: mountedRoot,
      unmount() {
        app.unmount();
        host.remove();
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

describe("@zealakit/media-image-vue conformance", () => {
  test("passes shared image conformance suite", async () => {
    await runImageConformanceSuite(vueDriver);
  });
});

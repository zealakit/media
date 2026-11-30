import { describe, test } from "node:test";
import { createRawSnippet, mount, unmount } from "svelte";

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

const svelteDriver: MediaAdapterDriver = {
  name: "svelte",
  async mountImage(opts) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const handles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
    const comp = mount(ImageRoot, {
      target: host,
      props: {
        aspectRatio: opts?.aspectRatio ?? null,
        dir: opts?.dir,
        children: createRawSnippet(() => ({
          render: () => `<div data-svelte-inner></div>`,
          setup: (innerTarget) => {
            const img = document.createElement("img");
            img.setAttribute("draggable", "false");
            innerTarget.appendChild(img);
            const cropBoxComp = mount(ImageCropBox, {
              target: innerTarget,
              props: {
                children: createRawSnippet(() => ({
                  render: () => `<span data-handles></span>`,
                  setup: (hTarget) => {
                    const mountedHandles = handles.map((handle) =>
                      mount(ImageCropHandle, {
                        target: hTarget,
                        props: { handle },
                      }),
                    );
                    return () => {
                      for (const m of mountedHandles) void unmount(m);
                    };
                  },
                })),
              },
            });
            const cmpComp = mount(ImageCompareHandle, {
              target: innerTarget,
              props: {},
            });
            return () => {
              void unmount(cmpComp);
              void unmount(cropBoxComp);
            };
          },
        })),
      },
    });
    const mountedRoot = host.firstElementChild as HTMLElement;
    return {
      root: mountedRoot,
      unmount() {
        void unmount(comp);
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

describe("@zealakit/media-image-svelte conformance", () => {
  test("passes shared image conformance suite", async () => {
    await runImageConformanceSuite(svelteDriver);
  });
});

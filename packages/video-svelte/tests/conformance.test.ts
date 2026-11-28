import { describe, test } from "node:test";
import { createRawSnippet, mount, unmount } from "svelte";

import {
  runVideoConformanceSuite,
  type MediaAdapterDriver,
} from "@zealakit/media-conformance";

import { VideoRoot, VideoTrimHandle, VideoTrimmer } from "../dist/index.js";

const svelteDriver: MediaAdapterDriver = {
  name: "svelte",
  async mountImage() {
    throw new Error("not used");
  },
  async mountVideo(opts) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const comp = mount(VideoRoot, {
      target: host,
      props: {
        durationMs: 10000,
        trimStartMs: 1000,
        trimEndMs: 8000,
        dir: opts?.dir,
        children: createRawSnippet(() => ({
          render: () => `<div data-svelte-inner></div>`,
          setup: (innerTarget) => {
            const trimmerComp = mount(VideoTrimmer, {
              target: innerTarget,
              props: {
                children: createRawSnippet(() => ({
                  render: () => `<span data-handles></span>`,
                  setup: (hTarget) => {
                    const startComp = mount(VideoTrimHandle, {
                      target: hTarget,
                      props: { side: "start" },
                    });
                    const endComp = mount(VideoTrimHandle, {
                      target: hTarget,
                      props: { side: "end" },
                    });
                    return () => {
                      void unmount(startComp);
                      void unmount(endComp);
                    };
                  },
                })),
              },
            });
            return () => {
              void unmount(trimmerComp);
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
  async mountAudio() {
    throw new Error("not used");
  },
};

describe("@zealakit/media-video-svelte conformance", () => {
  test("passes shared video conformance suite", async () => {
    await runVideoConformanceSuite(svelteDriver);
  });
});

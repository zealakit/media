import { describe, test } from "node:test";
import { createRawSnippet, mount, unmount } from "svelte";

import {
  runAudioConformanceSuite,
  type MediaAdapterDriver,
} from "@zealakit/media-conformance";

import { AudioRoot, AudioTrimHandle, AudioWaveform } from "../dist/index.js";

const svelteDriver: MediaAdapterDriver = {
  name: "svelte",
  async mountImage() {
    throw new Error("not used");
  },
  async mountVideo() {
    throw new Error("not used");
  },
  async mountAudio(opts) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const comp = mount(AudioRoot, {
      target: host,
      props: {
        durationMs: 10000,
        trimStartMs: 1000,
        trimEndMs: 8000,
        dir: opts?.dir,
        children: createRawSnippet(() => ({
          render: () => `<div data-svelte-inner></div>`,
          setup: (innerTarget) => {
            const wfComp = mount(AudioWaveform, {
              target: innerTarget,
              props: {
                children: createRawSnippet(() => ({
                  render: () => `<span data-handles></span>`,
                  setup: (hTarget) => {
                    const startComp = mount(AudioTrimHandle, {
                      target: hTarget,
                      props: { side: "start" },
                    });
                    const endComp = mount(AudioTrimHandle, {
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
              void unmount(wfComp);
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
};

describe("@zealakit/media-audio-svelte conformance", () => {
  test("passes shared audio conformance suite", async () => {
    await runAudioConformanceSuite(svelteDriver);
  });
});

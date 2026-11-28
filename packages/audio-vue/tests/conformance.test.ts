import { describe, test } from "node:test";
import { createApp, h } from "vue";

import {
  runAudioConformanceSuite,
  type MediaAdapterDriver,
} from "@zealakit/media-conformance";

import { AudioRoot, AudioTrimHandle, AudioWaveform } from "../dist/index.js";

const vueDriver: MediaAdapterDriver = {
  name: "vue",
  async mountImage() {
    throw new Error("not used");
  },
  async mountVideo() {
    throw new Error("not used");
  },
  async mountAudio(opts) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const app = createApp({
      render() {
        return h(
          AudioRoot,
          {
            durationMs: 10000,
            trimStartMs: 1000,
            trimEndMs: 8000,
            dir: opts?.dir,
          },
          {
            default: () =>
              h(AudioWaveform, null, {
                default: () => [
                  h(AudioTrimHandle, { side: "start" }),
                  h(AudioTrimHandle, { side: "end" }),
                ],
              }),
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
};

describe("@zealakit/media-audio-vue conformance", () => {
  test("passes shared audio conformance suite", async () => {
    await runAudioConformanceSuite(vueDriver);
  });
});

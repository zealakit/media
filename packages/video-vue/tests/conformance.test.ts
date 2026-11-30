import { describe, test } from "node:test";
import { createApp, h } from "vue";

import {
  runVideoConformanceSuite,
  type MediaAdapterDriver,
} from "@zealakit/media-conformance";

import { VideoRoot, VideoTrimHandle, VideoTrimmer } from "../dist/index.js";

const vueDriver: MediaAdapterDriver = {
  name: "vue",
  async mountImage() {
    throw new Error("not used");
  },
  async mountVideo(opts) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const app = createApp({
      render() {
        return h(
          VideoRoot,
          {
            durationMs: 10000,
            trimStartMs: 1000,
            trimEndMs: 8000,
            dir: opts?.dir,
          },
          {
            default: () =>
              h(VideoTrimmer, null, {
                default: () => [
                  h(VideoTrimHandle, { side: "start" }),
                  h(VideoTrimHandle, { side: "end" }),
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
  async mountAudio() {
    throw new Error("not used");
  },
};

describe("@zealakit/media-video-vue conformance", () => {
  test("passes shared video conformance suite", async () => {
    await runVideoConformanceSuite(vueDriver);
  });
});

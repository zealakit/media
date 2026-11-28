import "./styles.css";
import { createApp, h } from "vue";
import {
  AudioRoot,
  AudioTrimHandle,
  AudioWaveform,
} from "@zealakit/media-audio-vue";
import {
  ImageCompareHandle,
  ImageCropBox,
  ImageCropHandle,
  ImageRoot,
} from "@zealakit/media-image-vue";
import {
  VideoRoot,
  VideoTrimHandle,
  VideoTrimmer,
} from "@zealakit/media-video-vue";

const App = {
  render() {
    return h("main", [
      h("h1", "@zealakit/media — Vue 3 Headless Studio"),
      h("section", { class: "panel" }, [
        h("h2", "Image Studio"),
        h(ImageRoot, null, {
          default: () => [
            h(ImageCropBox, null, {
              default: () => [
                h(ImageCropHandle, { handle: "nw" }),
                h(ImageCropHandle, { handle: "se" }),
              ],
            }),
            h(ImageCompareHandle),
          ],
        }),
      ]),
      h("section", { class: "panel" }, [
        h("h2", "Video Trimmer"),
        h(
          VideoRoot,
          { durationMs: 12000, trimStartMs: 1000, trimEndMs: 9000 },
          {
            default: () =>
              h(VideoTrimmer, null, {
                default: () => [
                  h(
                    VideoTrimHandle,
                    { side: "start" },
                    { default: () => "Start" },
                  ),
                  h(VideoTrimHandle, { side: "end" }, { default: () => "End" }),
                ],
              }),
          },
        ),
      ]),
      h("section", { class: "panel" }, [
        h("h2", "Audio Trimmer"),
        h(
          AudioRoot,
          { durationMs: 12000, trimStartMs: 1000, trimEndMs: 8000 },
          {
            default: () =>
              h(AudioWaveform, null, {
                default: () => [
                  h(
                    AudioTrimHandle,
                    { side: "start" },
                    { default: () => "Start" },
                  ),
                  h(AudioTrimHandle, { side: "end" }, { default: () => "End" }),
                ],
              }),
          },
        ),
      ]),
    ]);
  },
};

createApp(App).mount("#app");

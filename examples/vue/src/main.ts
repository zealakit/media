import "./styles.css";
import {
  createApp,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import {
  computeWaveformPeaks,
  measureLoudness,
  normalizeAudio,
  probeAudio,
  registerAudioContainerDecoder,
} from "@zealakit/media-audio";
import {
  AudioRoot,
  AudioTrimHandle,
  AudioWaveform,
} from "@zealakit/media-audio-vue";
import {
  optimizeImageForAi,
  probeImage,
  redactImageRegions,
  transformImage,
} from "@zealakit/media-image";
import {
  ImageCompareHandle,
  ImageCropBox,
  ImageCropHandle,
  ImageRedactionBox,
  ImageRoot,
} from "@zealakit/media-image-vue";
import {
  assignAudioToVideo,
  demuxAudioTrack,
  probeVideo,
  trimVideo,
  type AssignAudioFit,
  type AssignAudioMode,
} from "@zealakit/media-video";
import {
  VideoRoot,
  VideoSegmentTrack,
  VideoTrimHandle,
  VideoTrimmer,
} from "@zealakit/media-video-vue";
import {
  decodeAudioContainerToWav,
  downloadBytes,
  formatBytes,
  formatMs,
  generateStudioTestCardPng,
} from "../../shared/studio-helpers.js";

const App = defineComponent({
  setup() {
    const tab = ref<"image" | "video" | "audio">("image");
    const imgBytes = ref<Uint8Array>(new Uint8Array(0));
    const imgOrigUrl = ref("");
    const imgOutUrl = ref("");
    const imgOutBytes = ref<Uint8Array | null>(null);
    const imgStatus = ref("Loading studio test card…");
    const comparePos = ref(50);
    const brightness = ref(0);
    const contrast = ref(0);
    const saturation = ref(0);
    const sharpen = ref(0);
    const grayscale = ref(false);
    const imgFormat = ref<"webp" | "jpeg" | "png">("webp");
    const stageWrapRef = ref<HTMLElement | null>(null);
    let compareObs: MutationObserver | null = null;
    let transformSeq = 0;
    let transformTimer: ReturnType<typeof setTimeout> | null = null;

    const vidBytes = ref<Uint8Array>(new Uint8Array(0));
    const vidOutUrl = ref("");
    const vidDuration = ref(30024);
    const vidStatus = ref("Loading _sample/sample_video.mp4…");

    const audBytes = ref<Uint8Array>(new Uint8Array(0));
    const audOutUrl = ref("");
    const audDuration = ref(30022);
    const audStatus = ref("Loading _sample/sample_audio.mp4…");
    const waveCanvas = ref<HTMLCanvasElement | null>(null);

    onMounted(async () => {
      registerAudioContainerDecoder(decodeAudioContainerToWav);

      const card = await generateStudioTestCardPng();
      imgBytes.value = card;
      imgOrigUrl.value = URL.createObjectURL(
        new Blob([card.slice().buffer], { type: "image/png" }),
      );
      const imgMeta = await probeImage(card);
      imgStatus.value = `Studio Test Card: ${imgMeta.width}x${imgMeta.height} (${formatBytes(imgMeta.byteLength)})`;

      const vResp = await fetch("/__samples/sample-video.mp4");
      const vBuf = new Uint8Array(await vResp.arrayBuffer());
      vidBytes.value = vBuf;
      const vMeta = await probeVideo(vBuf);
      vidDuration.value = vMeta.durationMs;
      vidStatus.value = `sample_video.mp4: ${vMeta.width}x${vMeta.height} @ ${vMeta.fps.toFixed(0)}fps · ${vMeta.keyframeTimestampsMs.length} keyframes`;

      const aResp = await fetch("/__samples/sample-audio.mp4");
      const aBuf = new Uint8Array(await aResp.arrayBuffer());
      audBytes.value = aBuf;
      const aMeta = await probeAudio(aBuf);
      audDuration.value = aMeta.durationMs;
      const [peaks, loud] = await Promise.all([
        computeWaveformPeaks(aBuf, { buckets: 160 }),
        measureLoudness(aBuf),
      ]);
      const c = waveCanvas.value;
      if (c) {
        const ctx = c.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#0a0f17";
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.fillStyle = "#7aa2ff";
          const mid = c.height / 2;
          const bw = c.width / peaks.buckets;
          for (let i = 0; i < peaks.buckets; i += 1) {
            const p = Math.max(
              Math.abs(peaks.mins[i] ?? 0),
              Math.abs(peaks.maxs[i] ?? 0),
            );
            const bh = Math.max(2, p * (c.height * 0.85));
            ctx.fillRect(i * bw, mid - bh / 2, Math.max(1.5, bw - 1), bh);
          }
        }
      }
      audStatus.value = `sample_audio.mp4: ${aMeta.sampleRate} Hz · ${loud.integratedLufs.toFixed(1)} LUFS`;

      const handleEl = stageWrapRef.value?.querySelector(
        '[data-slot="image-compare-handle"]',
      );
      if (handleEl) {
        compareObs = new MutationObserver(() => {
          const val = Number(handleEl.getAttribute("aria-valuenow"));
          if (Number.isFinite(val)) comparePos.value = val;
        });
        compareObs.observe(handleEl, {
          attributes: true,
          attributeFilter: ["aria-valuenow"],
        });
      }
    });

    onBeforeUnmount(() => {
      compareObs?.disconnect();
      if (transformTimer) clearTimeout(transformTimer);
    });

    async function runImageTransform() {
      if (imgBytes.value.byteLength === 0) return;
      const seq = ++transformSeq;
      imgStatus.value = "Running SIMD image pipeline…";
      const res = await transformImage(imgBytes.value, {
        format: imgFormat.value,
        quality: 85,
        adjustments: {
          brightness: brightness.value,
          contrast: contrast.value,
          saturation: saturation.value,
          sharpen: sharpen.value,
          grayscale: grayscale.value,
        },
      });
      if (seq !== transformSeq) return;
      imgOutBytes.value = res.data;
      imgOutUrl.value = URL.createObjectURL(
        new Blob([res.data.slice().buffer], { type: res.mimeType }),
      );
      imgStatus.value = `Rendered ${res.width}x${res.height} ${res.format.toUpperCase()} (${formatBytes(res.byteLength)})`;
    }

    watch([brightness, contrast, saturation, sharpen, grayscale], () => {
      if (imgBytes.value.byteLength === 0) return;
      if (transformTimer) clearTimeout(transformTimer);
      transformTimer = setTimeout(() => {
        void runImageTransform();
      }, 150);
    });

    async function runImageRedact() {
      const res = await redactImageRegions(
        imgBytes.value,
        [
          {
            x: 0.05,
            y: 0.2,
            width: 0.44,
            height: 0.35,
            unit: "ratio",
            mode: "pixelate",
            blockSizePx: 14,
          },
        ],
        { format: "webp" },
      );
      imgOutBytes.value = res.data;
      imgOutUrl.value = URL.createObjectURL(
        new Blob([res.data.slice().buffer], { type: res.mimeType }),
      );
      imgStatus.value = `Redacted PII: ${formatBytes(res.byteLength)}`;
    }

    async function runImageAi() {
      const res = await optimizeImageForAi(imgBytes.value, {
        maxLongEdge: 768,
        preset: "vision-high",
      });
      imgOutBytes.value = res.data;
      imgOutUrl.value = URL.createObjectURL(
        new Blob([res.data.slice().buffer], { type: res.mimeType }),
      );
      imgStatus.value = `AI Vision Ready: Q${res.qualityUsed} (${formatBytes(res.byteLength)})`;
    }

    async function runTrimVideo() {
      const res = await trimVideo(vidBytes.value, { startMs: 0, endMs: 8000 });
      vidOutUrl.value = URL.createObjectURL(
        new Blob([res.data.slice().buffer], { type: "video/mp4" }),
      );
      vidStatus.value = `Trimmed MP4: ${formatMs(res.durationMs)} (${formatBytes(res.byteLength)})`;
    }

    async function runDemux() {
      const res = await demuxAudioTrack(vidBytes.value, { trackIndex: 0 });
      downloadBytes(res.data, "vue-demuxed.m4a", "audio/mp4");
      vidStatus.value = `Demuxed AAC track (${formatBytes(res.byteLength)})`;
    }

    const assignMode = ref<AssignAudioMode>("replace");
    const assignFit = ref<AssignAudioFit>("trim-audio");
    const assignAudBytes = ref<Uint8Array | null>(null);

    async function runAssignAudio() {
      const audioSrc = assignAudBytes.value ?? audBytes.value;
      if (vidBytes.value.byteLength === 0 || audioSrc.byteLength === 0) return;
      vidStatus.value = "Assigning audio to video…";
      try {
        const res = await assignAudioToVideo(vidBytes.value, audioSrc, {
          mode: assignMode.value,
          fit: assignFit.value,
        });
        if (vidOutUrl.value.startsWith("blob:")) {
          URL.revokeObjectURL(vidOutUrl.value);
        }
        vidOutUrl.value = URL.createObjectURL(
          new Blob([res.data.slice().buffer], { type: "video/mp4" }),
        );
        vidStatus.value = `Assigned audio (${assignMode.value}, ${assignFit.value}): ${res.audioTrackCount} track(s) · ${formatMs(res.durationMs)} (${formatBytes(res.byteLength)})`;
      } catch (e) {
        vidStatus.value = `Assign audio failed: ${String(e)}`;
      }
    }

    async function runNormalizeAudio() {
      const res = await normalizeAudio(audBytes.value, {
        targetLufs: -16,
        highPassHz: 80,
        format: "wav",
      });
      audOutUrl.value = URL.createObjectURL(
        new Blob([res.data.slice().buffer], { type: "audio/wav" }),
      );
      audStatus.value = `Normalized WAV: ${res.measurement.integratedLufs.toFixed(1)} LUFS (${formatBytes(res.byteLength)})`;
    }

    return () =>
      h("main", { class: "studio-shell" }, [
        h("header", { class: "masthead" }, [
          h("div", {}, [
            h("p", { class: "eyebrow" }, [
              "@zealakit/media · Vue 3 Pure Render Functions",
            ]),
            h("h1", {}, ["Media Studio Showcase"]),
            h("p", { class: "lede" }, [
              "Pure .ts defineComponent + h() adapters with _sample/sample_video.mp4 and _sample/sample_audio.mp4.",
            ]),
          ]),
          h("div", { class: "tab-bar" }, [
            h(
              "button",
              {
                type: "button",
                "data-active": String(tab.value === "image"),
                onClick: () => {
                  tab.value = "image";
                },
              },
              "Image Studio",
            ),
            h(
              "button",
              {
                type: "button",
                "data-active": String(tab.value === "video"),
                onClick: () => {
                  tab.value = "video";
                },
              },
              "Video Studio",
            ),
            h(
              "button",
              {
                type: "button",
                "data-active": String(tab.value === "audio"),
                onClick: () => {
                  tab.value = "audio";
                },
              },
              "Audio Studio",
            ),
          ]),
        ]),

        tab.value === "image"
          ? h("section", { class: "studio-grid" }, [
              h("div", { class: "panel", ref: stageWrapRef }, [
                h("h2", {}, "Interactive Crop & Compare"),
                h(
                  ImageRoot,
                  { class: "image-stage" },
                  {
                    default: () => [
                      imgOrigUrl.value
                        ? h("img", { src: imgOrigUrl.value, alt: "Original" })
                        : null,
                      imgOutUrl.value
                        ? h("img", {
                            src: imgOutUrl.value,
                            alt: "Output",
                            style: {
                              clipPath: `inset(0 0 0 ${Math.round(comparePos.value)}%)`,
                            },
                          })
                        : null,
                      imgOutUrl.value
                        ? h(
                            "span",
                            { class: "compare-badge compare-badge-left" },
                            "Original",
                          )
                        : null,
                      imgOutUrl.value
                        ? h(
                            "span",
                            { class: "compare-badge compare-badge-right" },
                            "Adjusted",
                          )
                        : null,
                      h(ImageCropBox, null, {
                        default: () => [
                          h(ImageCropHandle, { handle: "nw" }),
                          h(ImageCropHandle, { handle: "se" }),
                        ],
                      }),
                      h(ImageCompareHandle),
                      h(ImageRedactionBox, { regions: [] }),
                    ],
                  },
                ),
                h("div", { class: "status-banner" }, imgStatus.value),
              ]),
              h("aside", { class: "panel" }, [
                h("div", { class: "control-group" }, [
                  h("h3", {}, "SIMD Adjustments"),
                  ...[
                    ["Brightness", -0.6, 0.6, 0.05, brightness] as const,
                    ["Contrast", -0.6, 0.6, 0.05, contrast] as const,
                    ["Saturation", -1, 1, 0.05, saturation] as const,
                    ["Sharpen", 0, 1, 0.1, sharpen] as const,
                  ].map(([label, min, max, step, model]) =>
                    h("label", { class: "slider-row" }, [
                      h("span", {}, label),
                      h("input", {
                        type: "range",
                        min,
                        max,
                        step,
                        value: model.value,
                        onInput: (e: Event) => {
                          model.value = Number(
                            (e.target as HTMLInputElement).value,
                          );
                        },
                      }),
                      h("span", {}, model.value.toFixed(2)),
                    ]),
                  ),
                  h("div", { class: "toolbar-row" }, [
                    h(
                      "button",
                      {
                        type: "button",
                        "data-active": String(grayscale.value),
                        onClick: () => {
                          grayscale.value = !grayscale.value;
                        },
                      },
                      "Grayscale",
                    ),
                    h(
                      "select",
                      {
                        value: imgFormat.value,
                        onChange: (e: Event) => {
                          imgFormat.value = (e.target as HTMLSelectElement)
                            .value as "webp" | "jpeg" | "png";
                        },
                      },
                      [
                        h("option", { value: "webp" }, "WebP"),
                        h("option", { value: "jpeg" }, "JPEG"),
                        h("option", { value: "png" }, "PNG"),
                      ],
                    ),
                  ]),
                ]),
                h("div", { class: "control-group" }, [
                  h("h3", {}, "Wasm Operations"),
                  h("div", { class: "toolbar-row" }, [
                    h(
                      "button",
                      {
                        type: "button",
                        class: "btn-primary",
                        onClick: () => void runImageTransform(),
                      },
                      "Apply Wasm Transform",
                    ),
                    h(
                      "button",
                      { type: "button", onClick: () => void runImageRedact() },
                      "Redact PII",
                    ),
                    h(
                      "button",
                      { type: "button", onClick: () => void runImageAi() },
                      "Optimize AI",
                    ),
                  ]),
                ]),
              ]),
            ])
          : tab.value === "video"
            ? h("section", { class: "studio-grid" }, [
                h("div", { class: "panel" }, [
                  h("h2", {}, "Video Trimmer (sample_video.mp4)"),
                  h("video", {
                    class: "media-player",
                    src: "/__samples/sample-video.mp4",
                    controls: true,
                    playsinline: true,
                  }),
                  h(
                    VideoRoot,
                    {
                      durationMs: vidDuration.value,
                      trimStartMs: 0,
                      trimEndMs: 8000,
                    },
                    {
                      default: () => [
                        h(
                          VideoTrimmer,
                          { class: "timeline-track" },
                          {
                            default: () => [
                              h(VideoTrimHandle, {
                                side: "start",
                              }),
                              h(VideoTrimHandle, {
                                side: "end",
                              }),
                            ],
                          },
                        ),
                        h(VideoSegmentTrack, {
                          durationMs: vidDuration.value,
                          segments: [{ startMs: 0, endMs: 8000, kept: true }],
                        }),
                      ],
                    },
                  ),
                  h("div", { class: "status-banner" }, vidStatus.value),
                  vidOutUrl.value
                    ? h("video", {
                        class: "media-player",
                        src: vidOutUrl.value,
                        controls: true,
                        style: { marginTop: "12px" },
                      })
                    : null,
                ]),
                h("aside", { class: "panel" }, [
                  h("h3", {}, "MP4 Operations"),
                  h("div", { class: "toolbar-row" }, [
                    h(
                      "button",
                      {
                        type: "button",
                        class: "btn-primary",
                        onClick: () => void runTrimVideo(),
                      },
                      "Trim 0-8s MP4",
                    ),
                    h(
                      "button",
                      { type: "button", onClick: () => void runDemux() },
                      "Demux Audio",
                    ),
                  ]),
                  h(
                    "h3",
                    { style: { marginTop: "16px" } },
                    "Assign / Replace Audio",
                  ),
                  h("div", { class: "toolbar-row" }, [
                    h(
                      "select",
                      {
                        value: assignMode.value,
                        onChange: (e: Event) => {
                          assignMode.value = (e.target as HTMLSelectElement)
                            .value as AssignAudioMode;
                        },
                      },
                      [
                        h("option", { value: "replace" }, "Replace Audio"),
                        h("option", { value: "add" }, "Add Audio Track"),
                      ],
                    ),
                    h(
                      "select",
                      {
                        value: assignFit.value,
                        onChange: (e: Event) => {
                          assignFit.value = (e.target as HTMLSelectElement)
                            .value as AssignAudioFit;
                        },
                      },
                      [
                        h("option", { value: "trim-audio" }, "Trim Audio"),
                        h("option", { value: "loop-audio" }, "Loop Audio"),
                        h("option", { value: "shortest" }, "Shortest"),
                        h("option", { value: "keep-all" }, "Keep All"),
                      ],
                    ),
                  ]),
                  h(
                    "div",
                    { class: "toolbar-row", style: { marginTop: "8px" } },
                    [
                      h("input", {
                        type: "file",
                        accept: "audio/*,video/mp4",
                        onChange: async (e: Event) => {
                          const f = (e.target as HTMLInputElement).files?.[0];
                          if (f) {
                            assignAudBytes.value = new Uint8Array(
                              await f.arrayBuffer(),
                            );
                            vidStatus.value = `Loaded audio source: ${f.name}`;
                          }
                        },
                      }),
                      h(
                        "button",
                        {
                          type: "button",
                          onClick: () => void runAssignAudio(),
                        },
                        "Assign Audio to Video",
                      ),
                    ],
                  ),
                ]),
              ])
            : h("section", { class: "studio-grid" }, [
                h("div", { class: "panel" }, [
                  h("h2", {}, "Audio Waveform & Loudness (sample_audio.mp4)"),
                  h("audio", {
                    class: "media-player",
                    src: "/__samples/sample-audio.mp4",
                    controls: true,
                    style: { marginBottom: "12px" },
                  }),
                  h(
                    AudioRoot,
                    {
                      durationMs: audDuration.value,
                      trimStartMs: 0,
                      trimEndMs: 15000,
                    },
                    {
                      default: () =>
                        h(
                          AudioWaveform,
                          {
                            class: "timeline-track",
                            style: { height: "112px" },
                            durationMs: audDuration.value,
                          },
                          {
                            default: () => [
                              h("canvas", {
                                ref: waveCanvas,
                                class: "waveform-canvas",
                                width: 720,
                                height: 112,
                              }),
                              h(AudioTrimHandle, {
                                side: "start",
                                style: { left: "0%" },
                              }),
                              h(AudioTrimHandle, {
                                side: "end",
                                style: { left: "50%" },
                              }),
                            ],
                          },
                        ),
                    },
                  ),
                  h("div", { class: "status-banner" }, audStatus.value),
                  audOutUrl.value
                    ? h("audio", {
                        class: "media-player",
                        src: audOutUrl.value,
                        controls: true,
                        style: { marginTop: "12px" },
                      })
                    : null,
                ]),
                h("aside", { class: "panel" }, [
                  h("h3", {}, "DSP Pipeline"),
                  h("div", { class: "toolbar-row" }, [
                    h(
                      "button",
                      {
                        type: "button",
                        class: "btn-primary",
                        onClick: () => void runNormalizeAudio(),
                      },
                      "Normalize -16 LUFS",
                    ),
                  ]),
                ]),
              ]),
      ]);
  },
});

createApp(App).mount("#app");

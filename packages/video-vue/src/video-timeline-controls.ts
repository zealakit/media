import { defineComponent, h, type PropType } from "vue";
import type { VideoChapterMarker } from "@zealakit/media-ui-core";

export const VideoTimelineRuler = defineComponent({
  name: "VideoTimelineRuler",
  props: {
    durationMs: { type: Number, default: 0 },
    stepMs: { type: Number, default: 1000 },
  },
  setup(props, { attrs, slots }) {
    return () =>
      h(
        "div",
        {
          ...attrs,
          role: "presentation",
          "data-slot": "video-timeline-ruler",
          "data-duration-ms": props.durationMs,
          style: { "--media-ruler-step": `${props.stepMs}ms` },
        },
        slots.default ? slots.default() : undefined,
      );
  },
});

export const VideoScrubber = defineComponent({
  name: "VideoScrubber",
  props: {
    currentTimeMs: { type: Number, default: 0 },
    durationMs: { type: Number, default: 0 },
    dragging: { type: Boolean, default: false },
  },
  setup(props, { attrs, slots }) {
    return () => {
      const pct =
        props.durationMs > 0
          ? Math.max(
              0,
              Math.min(100, (props.currentTimeMs / props.durationMs) * 100),
            )
          : 0;
      return h(
        "div",
        {
          ...attrs,
          role: "slider",
          tabindex: 0,
          "aria-label": "Video playhead scrubber",
          "aria-valuemin": 0,
          "aria-valuemax": Math.round(props.durationMs),
          "aria-valuenow": Math.round(props.currentTimeMs),
          "data-slot": "video-scrubber",
          "data-dragging": props.dragging ? "true" : "false",
          style: { "--media-playhead": `${pct}%` },
        },
        slots.default ? slots.default() : undefined,
      );
    };
  },
});

export const VideoChapterMarkers = defineComponent({
  name: "VideoChapterMarkers",
  props: {
    chapters: {
      type: Array as PropType<readonly VideoChapterMarker[]>,
      required: true,
    },
    activeChapterIndex: { type: Number, default: -1 },
  },
  emits: ["select"],
  setup(props, { attrs, emit, slots }) {
    return () =>
      h(
        "div",
        {
          ...attrs,
          role: "group",
          "aria-label": "Video chapters",
          "data-slot": "video-chapter-markers",
          "data-chapter-count": props.chapters.length,
        },
        slots.default
          ? slots.default({ chapters: props.chapters })
          : props.chapters.map((ch, idx) =>
              h(
                "button",
                {
                  key: ch.index,
                  type: "button",
                  "data-slot": "video-chapter-marker",
                  "data-chapter-active":
                    props.activeChapterIndex === idx ? "true" : "false",
                  onClick: () => emit("select", idx),
                },
                ch.title,
              ),
            ),
      );
  },
});

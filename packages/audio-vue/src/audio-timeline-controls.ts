import { defineComponent, h, type PropType } from "vue";
import type { AudioSegmentNavItem } from "@zealakit/media-ui-core";

export const AudioTimeRuler = defineComponent({
  name: "AudioTimeRuler",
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
          "data-slot": "audio-time-ruler",
          "data-duration-ms": props.durationMs,
          style: { "--media-ruler-step": `${props.stepMs}ms` },
        },
        slots.default ? slots.default() : undefined,
      );
  },
});

export const AudioPlayhead = defineComponent({
  name: "AudioPlayhead",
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
          "aria-label": "Audio playhead",
          "aria-valuemin": 0,
          "aria-valuemax": Math.round(props.durationMs),
          "aria-valuenow": Math.round(props.currentTimeMs),
          "data-slot": "audio-playhead",
          "data-dragging": props.dragging ? "true" : "false",
          style: { "--media-playhead": `${pct}%` },
        },
        slots.default ? slots.default() : undefined,
      );
    };
  },
});

export const AudioSegmentNav = defineComponent({
  name: "AudioSegmentNav",
  props: {
    segments: {
      type: Array as PropType<readonly AudioSegmentNavItem[]>,
      required: true,
    },
    activeSegmentIndex: { type: Number, default: -1 },
  },
  emits: ["select"],
  setup(props, { attrs, emit, slots }) {
    return () =>
      h(
        "div",
        {
          ...attrs,
          role: "group",
          "aria-label": "Audio segments",
          "data-slot": "audio-segment-nav",
          "data-segment-count": props.segments.length,
        },
        slots.default
          ? slots.default({ segments: props.segments })
          : props.segments.map((seg, idx) =>
              h(
                "button",
                {
                  key: seg.index,
                  type: "button",
                  "data-slot": "audio-segment-item",
                  "data-segment-kind": seg.kind,
                  "data-active":
                    props.activeSegmentIndex === idx ? "true" : "false",
                  onClick: () => emit("select", idx),
                },
                seg.kind,
              ),
            ),
      );
  },
});

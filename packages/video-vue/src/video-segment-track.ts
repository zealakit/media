import { defineComponent, h, type PropType } from "vue";
import type { VideoTimeSegment } from "@zealakit/media-video";

export type VideoSegmentItem = VideoTimeSegment & {
  readonly kept?: boolean | undefined;
};

export const VideoSegmentTrack = defineComponent({
  name: "VideoSegmentTrack",
  props: {
    segments: {
      type: Array as PropType<readonly VideoSegmentItem[]>,
      required: true,
    },
    durationMs: {
      type: Number,
      required: true,
    },
  },
  setup(props, { attrs, slots }) {
    return () => {
      const dur = Math.max(1, props.durationMs);
      return h(
        "div",
        {
          ...attrs,
          "data-slot": "video-segment-track",
          "data-segment-count": props.segments.length,
        },
        slots.default
          ? slots.default({ segments: props.segments })
          : props.segments.map((seg, idx) =>
              h("div", {
                key: idx,
                "data-slot": "video-segment-item",
                "data-segment-kept": String(seg.kept ?? true),
                style: {
                  position: "absolute",
                  left: `${(seg.startMs / dur) * 100}%`,
                  width: `${Math.max(0, ((seg.endMs - seg.startMs) / dur) * 100)}%`,
                },
              }),
            ),
      );
    };
  },
});

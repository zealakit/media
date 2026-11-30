import { defineComponent, h, type PropType } from "vue";
import type { ImageMaskRegion } from "@zealakit/media-ui-core";

export const ImageMaskOverlay = defineComponent({
  name: "ImageMaskOverlay",
  props: {
    masks: {
      type: Array as PropType<readonly ImageMaskRegion[]>,
      required: true,
    },
    selectedMaskId: {
      type: String as PropType<string | null>,
      default: null,
    },
    compareMode: {
      type: String as PropType<"split" | "side-by-side" | "onion-skin">,
      default: "split",
    },
  },
  setup(props, { attrs, slots }) {
    return () =>
      h(
        "div",
        {
          ...attrs,
          role: "group",
          "data-slot": "image-mask-overlay",
          "data-mask-count": props.masks.length,
          "data-compare-mode": props.compareMode,
        },
        slots.default
          ? slots.default({ masks: props.masks })
          : props.masks.map((mask) =>
              h("div", {
                key: mask.id,
                "data-slot": "image-mask-region",
                "data-shape": mask.shape,
                "data-mode": mask.mode,
                "data-selected":
                  props.selectedMaskId === mask.id ? "true" : "false",
              }),
            ),
      );
  },
});

export const ImageMaskVertex = defineComponent({
  name: "ImageMaskVertex",
  props: {
    maskId: { type: String, required: true },
    vertexIndex: { type: Number, required: true },
    x: { type: Number, required: true },
    y: { type: Number, required: true },
  },
  setup(props, { attrs, slots }) {
    return () =>
      h(
        "div",
        {
          ...attrs,
          role: "slider",
          tabindex: 0,
          "aria-label": `Mask ${props.maskId} vertex ${props.vertexIndex + 1}`,
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": Math.round(props.x * 100),
          "data-slot": "image-mask-vertex",
          "data-mask-id": props.maskId,
          "data-vertex-index": props.vertexIndex,
          style: {
            position: "absolute",
            left: `${props.x * 100}%`,
            top: `${props.y * 100}%`,
          },
        },
        slots.default ? slots.default() : undefined,
      );
  },
});

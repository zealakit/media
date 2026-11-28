import { defineComponent, h, type PropType } from "vue";
import type { ImageRedactionRegion } from "@zealakit/media-image";

export const ImageRedactionBox = defineComponent({
  name: "ImageRedactionBox",
  props: {
    regions: {
      type: Array as PropType<readonly ImageRedactionRegion[]>,
      required: true,
    },
  },
  setup(props, { attrs, slots }) {
    return () =>
      h(
        "div",
        {
          ...attrs,
          "data-slot": "image-redaction-box",
          "data-redaction-count": props.regions.length,
        },
        slots.default
          ? slots.default({ regions: props.regions })
          : props.regions.map((reg, idx) => {
              const suffix = reg.unit === "ratio" ? "%" : "px";
              const mult = reg.unit === "ratio" ? 100 : 1;
              return h("div", {
                key: idx,
                "data-slot": "image-redaction-region",
                "data-redaction-mode": reg.mode ?? "blur",
                style: {
                  position: "absolute",
                  left: `${reg.x * mult}${suffix}`,
                  top: `${reg.y * mult}${suffix}`,
                  width: `${reg.width * mult}${suffix}`,
                  height: `${reg.height * mult}${suffix}`,
                },
              });
            }),
      );
  },
});

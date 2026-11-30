import {
  cloneVNode,
  defineComponent,
  h,
  inject,
  isVNode,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  type InjectionKey,
  type PropType,
  type VNode,
} from "vue";
import { MediaError } from "@zealakit/media-image";
import {
  createImageController,
  type CropHandleId,
  type ImageController,
} from "@zealakit/media-ui-core";

export type ImageVueContext = {
  readonly controller: ImageController;
  readonly getRootElement: () => HTMLElement | null;
};

const IMAGE_CTX_KEY: InjectionKey<ImageVueContext> = Symbol(
  "zealakit-media-image-ctx",
);

function useImageCtx(): ImageVueContext {
  const ctx = inject(IMAGE_CTX_KEY, null);
  if (ctx === null) {
    throw new MediaError(
      "MD5001_MISSING_CONTEXT",
      "ui",
      "Image primitives must be rendered inside ImageRoot.",
      false,
    );
  }
  return ctx;
}

function renderAsChild(
  asChild: boolean | undefined,
  tag: "div" | "button",
  props: Record<string, unknown>,
  slotFn: (() => VNode[]) | undefined,
): VNode {
  const children = slotFn ? slotFn() : [];
  if (asChild === true) {
    const first = children[0];
    if (children.length !== 1 || !isVNode(first)) {
      throw new MediaError(
        "MD5002_INVALID_AS_CHILD",
        "ui",
        "asChild requires a single valid VNode child.",
        false,
      );
    }
    return cloneVNode(first, props);
  }
  return h(tag, props, children);
}

export const ImageRoot = defineComponent({
  name: "ImageRoot",
  props: {
    asChild: { type: Boolean, default: false },
    aspectRatio: { type: Number as PropType<number | null>, default: null },
  },
  setup(props, { slots, attrs }) {
    const rootEl = ref<HTMLElement | null>(null);
    const controller = createImageController({
      aspectRatio: props.aspectRatio,
    });
    const status = ref(controller.store.getSnapshot().status);
    let unbind: (() => void) | null = null;
    const unsub = controller.store.subscribe(() => {
      status.value = controller.store.getSnapshot().status;
    });

    onMounted(() => {
      if (rootEl.value !== null) {
        const img = rootEl.value.querySelector("img");
        if (img !== null) img.setAttribute("draggable", "false");
        unbind = controller.bindRegion(rootEl.value);
      }
    });
    onBeforeUnmount(() => {
      unsub();
      unbind?.();
      controller.destroy();
    });

    provide(IMAGE_CTX_KEY, {
      controller,
      getRootElement: () => rootEl.value,
    });

    return () =>
      renderAsChild(
        props.asChild,
        "div",
        {
          ...attrs,
          ref: (el: unknown) => {
            rootEl.value = el instanceof HTMLElement ? el : null;
          },
          "data-slot": "image-root",
          "data-state": status.value,
          role: (attrs["role"] as string | undefined) ?? "region",
        },
        slots.default,
      );
  },
});

export const ImageCropBox = defineComponent({
  name: "ImageCropBox",
  props: {
    asChild: { type: Boolean, default: false },
  },
  setup(props, { slots, attrs }) {
    const { controller } = useImageCtx();
    const state = ref(controller.store.getSnapshot());
    const unsub = controller.store.subscribe(() => {
      state.value = controller.store.getSnapshot();
    });
    onBeforeUnmount(unsub);

    return () =>
      renderAsChild(
        props.asChild,
        "div",
        {
          ...attrs,
          "data-slot": "image-crop-box",
          "data-aspect-locked":
            state.value.aspectRatio !== null ? "true" : "false",
          style: {
            left: `${state.value.crop.x * 100}%`,
            top: `${state.value.crop.y * 100}%`,
            width: `${state.value.crop.width * 100}%`,
            height: `${state.value.crop.height * 100}%`,
          },
        },
        slots.default,
      );
  },
});

export const ImageCropHandle = defineComponent({
  name: "ImageCropHandle",
  props: {
    handle: { type: String as PropType<CropHandleId>, required: true },
    asChild: { type: Boolean, default: false },
  },
  setup(props, { slots, attrs }) {
    const { controller, getRootElement } = useImageCtx();
    const elRef = ref<HTMLElement | null>(null);
    const widthPct = ref(
      Math.round(controller.store.getSnapshot().crop.width * 100),
    );
    let unbind: (() => void) | null = null;
    const unsub = controller.store.subscribe(() => {
      widthPct.value = Math.round(
        controller.store.getSnapshot().crop.width * 100,
      );
    });

    onMounted(() => {
      if (elRef.value !== null) {
        unbind = controller.bindCropHandle(elRef.value, props.handle, () => {
          const r = getRootElement()?.getBoundingClientRect();
          return {
            left: r?.left ?? 0,
            top: r?.top ?? 0,
            width: r && r.width > 0 ? r.width : 100,
            height: r && r.height > 0 ? r.height : 100,
          };
        });
      }
    });
    onBeforeUnmount(() => {
      unsub();
      unbind?.();
    });

    return () =>
      renderAsChild(
        props.asChild,
        "button",
        {
          ...attrs,
          ref: (el: unknown) => {
            elRef.value = el instanceof HTMLElement ? el : null;
          },
          type: "button",
          role: "slider",
          tabindex: 0,
          "data-slot": "image-crop-handle",
          "data-handle": props.handle,
          "aria-label": `Crop handle ${props.handle}`,
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": widthPct.value,
        },
        slots.default,
      );
  },
});

export const ImageCompareHandle = defineComponent({
  name: "ImageCompareHandle",
  props: {
    asChild: { type: Boolean, default: false },
  },
  setup(props, { slots, attrs }) {
    const { controller, getRootElement } = useImageCtx();
    const elRef = ref<HTMLElement | null>(null);
    const comparePct = ref(
      Math.round(controller.store.getSnapshot().comparePosition),
    );
    let unbind: (() => void) | null = null;
    const unsub = controller.store.subscribe(() => {
      comparePct.value = Math.round(
        controller.store.getSnapshot().comparePosition,
      );
    });

    onMounted(() => {
      if (elRef.value !== null) {
        unbind = controller.bindCompareHandle(elRef.value, () => {
          const r = getRootElement()?.getBoundingClientRect();
          return {
            left: r?.left ?? 0,
            width: r && r.width > 0 ? r.width : 100,
          };
        });
      }
    });
    onBeforeUnmount(() => {
      unsub();
      unbind?.();
    });

    return () => {
      const attrStyle =
        typeof attrs["style"] === "object" && attrs["style"] !== null
          ? (attrs["style"] as Record<string, unknown>)
          : {};
      return renderAsChild(
        props.asChild,
        "div",
        {
          ...attrs,
          ref: (el: unknown) => {
            elRef.value = el instanceof HTMLElement ? el : null;
          },
          role: "separator",
          tabindex: 0,
          "data-slot": "image-compare-handle",
          "aria-label": "Compare split",
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": comparePct.value,
          style: { left: `${comparePct.value}%`, ...attrStyle },
        },
        slots.default,
      );
    };
  },
});

export { ImageRedactionBox } from "./image-redaction-box.js";
export { ImageMaskOverlay, ImageMaskVertex } from "./image-mask-overlay.js";

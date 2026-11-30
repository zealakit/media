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
import { MediaError } from "@zealakit/media-video";
import {
  createVideoController,
  type VideoController,
} from "@zealakit/media-ui-core";

export type VideoVueContext = {
  readonly controller: VideoController;
  readonly getTrimmerElement: () => HTMLElement | null;
};

const VIDEO_CTX_KEY: InjectionKey<VideoVueContext> = Symbol(
  "zealakit-media-video-ctx",
);

function useVideoCtx(): VideoVueContext {
  const ctx = inject(VIDEO_CTX_KEY, null);
  if (ctx === null) {
    throw new MediaError(
      "MD5001_MISSING_CONTEXT",
      "ui",
      "Video primitives must be rendered inside VideoRoot.",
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

export const VideoRoot = defineComponent({
  name: "VideoRoot",
  props: {
    asChild: { type: Boolean, default: false },
    durationMs: { type: Number, default: 10000 },
    trimStartMs: { type: Number, default: 0 },
    trimEndMs: { type: Number, default: 10000 },
  },
  setup(props, { slots, attrs }) {
    const rootEl = ref<HTMLElement | null>(null);
    const controller = createVideoController({
      durationMs: props.durationMs,
      trimStartMs: props.trimStartMs,
      trimEndMs: props.trimEndMs,
    });
    const status = ref(controller.store.getSnapshot().status);
    let unbind: (() => void) | null = null;
    const unsub = controller.store.subscribe(() => {
      status.value = controller.store.getSnapshot().status;
    });

    onMounted(() => {
      if (rootEl.value !== null) unbind = controller.bindRegion(rootEl.value);
    });
    onBeforeUnmount(() => {
      unsub();
      unbind?.();
      controller.destroy();
    });

    provide(VIDEO_CTX_KEY, {
      controller,
      getTrimmerElement: () =>
        (rootEl.value?.querySelector(
          '[data-slot="video-trimmer"]',
        ) as HTMLElement | null) ?? rootEl.value,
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
          "data-slot": "video-root",
          "data-state": status.value,
          role: (attrs["role"] as string | undefined) ?? "region",
        },
        slots.default,
      );
  },
});

export const VideoTrimmer = defineComponent({
  name: "VideoTrimmer",
  props: { asChild: { type: Boolean, default: false } },
  setup(props, { slots, attrs }) {
    return () =>
      renderAsChild(
        props.asChild,
        "div",
        { ...attrs, "data-slot": "video-trimmer" },
        slots.default,
      );
  },
});

export const VideoTrimHandle = defineComponent({
  name: "VideoTrimHandle",
  props: {
    side: { type: String as PropType<"start" | "end">, required: true },
    asChild: { type: Boolean, default: false },
  },
  setup(props, { slots, attrs }) {
    const { controller, getTrimmerElement } = useVideoCtx();
    const elRef = ref<HTMLElement | null>(null);
    const snap = ref(controller.store.getSnapshot());
    let unbind: (() => void) | null = null;
    const unsub = controller.store.subscribe(() => {
      snap.value = controller.store.getSnapshot();
    });

    onMounted(() => {
      if (elRef.value !== null) {
        unbind = controller.bindTrimHandle(elRef.value, props.side, () => {
          const r = getTrimmerElement()?.getBoundingClientRect();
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
      const s = snap.value;
      const val = props.side === "start" ? s.trimStartMs : s.trimEndMs;
      const min = props.side === "start" ? 0 : s.trimStartMs;
      const max = props.side === "start" ? s.trimEndMs : s.durationMs;
      const pct = (val / Math.max(1, s.durationMs)) * 100;
      const attrStyle =
        typeof attrs["style"] === "object" && attrs["style"] !== null
          ? (attrs["style"] as Record<string, unknown>)
          : {};
      return renderAsChild(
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
          "data-slot": "video-trim-handle",
          "data-side": props.side,
          "aria-label": `Trim ${props.side}`,
          "aria-valuemin": min,
          "aria-valuemax": max,
          "aria-valuenow": val,
          style: { left: `${pct}%`, ...attrStyle },
        },
        slots.default,
      );
    };
  },
});

export {
  VideoSegmentTrack,
  type VideoSegmentItem,
} from "./video-segment-track.js";
export {
  VideoChapterMarkers,
  VideoScrubber,
  VideoTimelineRuler,
} from "./video-timeline-controls.js";

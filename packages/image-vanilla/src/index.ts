import {
  MediaError,
  transformImage,
  type ImageTransformOptions,
  type ImageTransformResult,
  type MediaInput,
} from "@zealakit/media-image";
import {
  createImageController,
  type CropHandleId,
  type ImageController,
  type NormalizedRect,
} from "@zealakit/media-ui-core";

export type ImageStudioOptions = {
  readonly source?: MediaInput | undefined;
  readonly aspectRatio?: number | null | undefined;
  readonly initialCrop?: NormalizedRect | undefined;
  readonly onExport?: ((result: ImageTransformResult) => void) | undefined;
  readonly onError?: ((error: MediaError) => void) | undefined;
};

export type ImageStudioInstance = {
  readonly controller: ImageController;
  readonly setSource: (input: MediaInput | null) => Promise<void>;
  readonly exportImage: (
    options?: ImageTransformOptions,
  ) => Promise<ImageTransformResult>;
  readonly destroy: () => void;
};

export function createImageStudio(
  root: HTMLElement,
  options?: ImageStudioOptions,
): ImageStudioInstance {
  const controller = createImageController({
    aspectRatio: options?.aspectRatio,
    initialCrop: options?.initialCrop,
  });

  const ac = new AbortController();
  const cleanups: (() => void)[] = [];
  let currentSource: MediaInput | null = options?.source ?? null;

  root.setAttribute("data-slot", "image-root");
  root.setAttribute("role", "region");
  root.setAttribute("tabindex", root.getAttribute("tabindex") ?? "0");
  cleanups.push(controller.bindRegion(root));

  const previewImg = root.querySelector("img");
  if (previewImg !== null) {
    previewImg.setAttribute("draggable", "false");
  }

  const cropBox = root.querySelector(
    '[data-slot="image-crop-box"]',
  ) as HTMLElement | null;
  const getBoxBounds = () => {
    const r = root.getBoundingClientRect();
    return {
      left: r.left,
      top: r.top,
      width: r.width > 0 ? r.width : 100,
      height: r.height > 0 ? r.height : 100,
    };
  };

  const handles = root.querySelectorAll('[data-slot="image-crop-handle"]');
  for (const h of handles) {
    const el = h as HTMLElement;
    const handleId = (el.getAttribute("data-handle") ?? "se") as CropHandleId;
    el.setAttribute("role", "slider");
    el.setAttribute("tabindex", el.getAttribute("tabindex") ?? "0");
    cleanups.push(controller.bindCropHandle(el, handleId, getBoxBounds));
  }

  const compareHandle = root.querySelector(
    '[data-slot="image-compare-handle"]',
  ) as HTMLElement | null;
  if (compareHandle !== null) {
    compareHandle.setAttribute("role", "separator");
    compareHandle.setAttribute("aria-valuemin", "0");
    compareHandle.setAttribute("aria-valuemax", "100");
    compareHandle.setAttribute(
      "tabindex",
      compareHandle.getAttribute("tabindex") ?? "0",
    );
    cleanups.push(
      controller.bindCompareHandle(compareHandle, () => {
        const r = root.getBoundingClientRect();
        return { left: r.left, width: r.width > 0 ? r.width : 100 };
      }),
    );
  }

  const syncDom = () => {
    const st = controller.store.getSnapshot();
    root.setAttribute("data-state", st.status);
    root.style.setProperty("--media-display-width", `${st.displayWidth}px`);
    root.style.setProperty("--media-display-height", `${st.displayHeight}px`);
    const maskEl = root.querySelector(
      '[data-slot="image-mask-overlay"]',
    ) as HTMLElement | null;
    if (maskEl) {
      maskEl.setAttribute("data-compare-mode", st.compareMode);
      maskEl.setAttribute("data-mask-count", String(st.masks.length));
      maskEl.style.setProperty("--media-zoom", String(st.zoom));
      maskEl.style.setProperty("--media-pan-x", `${st.panX}px`);
      maskEl.style.setProperty("--media-pan-y", `${st.panY}px`);
    }
    if (cropBox !== null) {
      cropBox.setAttribute(
        "data-aspect-locked",
        st.aspectRatio !== null ? "true" : "false",
      );
      cropBox.setAttribute(
        "data-dragging",
        st.draggingTarget !== null ? "true" : "false",
      );
      cropBox.style.setProperty("--media-crop-x", String(st.crop.x));
      cropBox.style.setProperty("--media-crop-y", String(st.crop.y));
      cropBox.style.setProperty("--media-crop-w", String(st.crop.width));
      cropBox.style.setProperty("--media-crop-h", String(st.crop.height));
    }
    if (compareHandle !== null) {
      compareHandle.setAttribute("aria-valuenow", String(st.comparePosition));
      compareHandle.style.setProperty(
        "--media-compare-pos",
        `${st.comparePosition}%`,
      );
    }
  };

  syncDom();
  const unsub = controller.store.subscribe(syncDom);

  return {
    controller,
    async setSource(input: MediaInput | null): Promise<void> {
      currentSource = input;
      if (input === null) {
        controller.previewManager.replaceUrl(null);
        return;
      }
      if (typeof Blob !== "undefined" && input instanceof Blob) {
        controller.setPreviewBlob(input);
      }
    },
    async exportImage(
      exportOpts?: ImageTransformOptions,
    ): Promise<ImageTransformResult> {
      if (currentSource === null) {
        const err = new MediaError(
          "MD1001_EMPTY_OR_TRUNCATED",
          "image",
          "No image source.",
          true,
        );
        options?.onError?.(err);
        throw err;
      }
      const st = controller.store.getSnapshot();
      const result = await transformImage(currentSource, {
        ...exportOpts,
        rotate: st.rotateDegrees % 360,
        flipHorizontal: st.flipHorizontal,
        flipVertical: st.flipVertical,
      });
      options?.onExport?.(result);
      return result;
    },
    destroy(): void {
      ac.abort();
      unsub();
      for (const fn of cleanups) {
        fn();
      }
      controller.destroy();
    },
  };
}

export {
  attachImageRedactionBox,
  type ImageVanillaRedactionOptions,
} from "./image-redaction-box.js";

export function attachImageMaskOverlay(
  el: HTMLElement,
  controller: ImageController,
): () => void {
  const unsub = controller.store.subscribe((state) => {
    el.setAttribute("role", "group");
    el.setAttribute("data-slot", "image-mask-overlay");
    el.setAttribute("data-compare-mode", state.compareMode);
    el.setAttribute("data-mask-count", String(state.masks.length));
    el.style.setProperty("--media-zoom", String(state.zoom));
    el.style.setProperty("--media-pan-x", `${state.panX}px`);
    el.style.setProperty("--media-pan-y", `${state.panY}px`);
  });
  return unsub;
}

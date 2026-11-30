"use client";

import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import {
  createImageController,
  type CropHandleId,
  type ImageController,
  type ImageStudioState,
} from "@zealakit/media-ui-core";

import { Slot } from "./as-child.js";
import { ImageContext, useImageContext } from "./context.js";

export type ImageRootProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly aspectRatio?: number | null | undefined;
  readonly controller?: ImageController | undefined;
  readonly children?: ReactNode | undefined;
};

export function ImageRoot({
  asChild,
  aspectRatio,
  controller: externalController,
  children,
  ...rest
}: ImageRootProps) {
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null);
  const [internalController] = useState(() =>
    createImageController({ aspectRatio }),
  );
  const controller = externalController ?? internalController;
  useEffect(() => {
    if (aspectRatio !== undefined) {
      controller.setAspectRatio(aspectRatio);
    }
  }, [controller, aspectRatio]);
  const state = useSyncExternalStore(
    controller.store.subscribe,
    controller.store.getSnapshot,
    controller.store.getSnapshot,
  );

  useEffect(() => {
    if (rootEl === null) return;
    const img = rootEl.querySelector("img");
    if (img !== null) img.setAttribute("draggable", "false");
    return controller.bindRegion(rootEl);
  }, [controller, rootEl]);

  useEffect(() => {
    return () => {
      if (externalController === undefined) {
        controller.destroy();
      }
    };
  }, [controller, externalController]);

  const ctx = useMemo(
    () => ({ controller, getRootElement: () => rootEl }),
    [controller, rootEl],
  );

  return (
    <ImageContext.Provider value={ctx}>
      <Slot
        {...rest}
        asChild={asChild}
        defaultTag="div"
        onNode={setRootEl}
        data-slot="image-root"
        data-state={state.status}
        slotRole="region"
      >
        {children}
      </Slot>
    </ImageContext.Provider>
  );
}

export type ImageCropBoxProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly children?: ReactNode | undefined;
};

export function ImageCropBox({
  asChild,
  children,
  style,
  ...rest
}: ImageCropBoxProps) {
  const { controller } = useImageContext();
  const state = useSyncExternalStore(
    controller.store.subscribe,
    controller.store.getSnapshot,
    controller.store.getSnapshot,
  );
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      data-slot="image-crop-box"
      data-aspect-locked={state.aspectRatio !== null ? "true" : "false"}
      style={{
        ...style,
        left: `${state.crop.x * 100}%`,
        top: `${state.crop.y * 100}%`,
        width: `${state.crop.width * 100}%`,
        height: `${state.crop.height * 100}%`,
      }}
    >
      {children}
    </Slot>
  );
}

export type ImageCropHandleProps = HTMLAttributes<HTMLButtonElement> & {
  readonly handle: CropHandleId;
  readonly asChild?: boolean | undefined;
  readonly children?: ReactNode | undefined;
};

export function ImageCropHandle({
  handle,
  asChild,
  children,
  ...rest
}: ImageCropHandleProps) {
  const { controller, getRootElement } = useImageContext();
  const [el, setEl] = useState<HTMLButtonElement | null>(null);
  const state = useSyncExternalStore(
    controller.store.subscribe,
    controller.store.getSnapshot,
    controller.store.getSnapshot,
  );

  useEffect(() => {
    if (el === null) return;
    return controller.bindCropHandle(el, handle, () => {
      const root = getRootElement();
      const r = root?.getBoundingClientRect();
      return {
        left: r?.left ?? 0,
        top: r?.top ?? 0,
        width: r && r.width > 0 ? r.width : 100,
        height: r && r.height > 0 ? r.height : 100,
      };
    });
  }, [controller, el, getRootElement, handle]);

  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="button"
      onNode={setEl}
      type="button"
      slotRole="slider"
      tabIndex={rest.tabIndex ?? 0}
      data-slot="image-crop-handle"
      data-handle={handle}
      aria-label={rest["aria-label"] ?? `Crop handle ${handle}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(state.crop.width * 100)}
    >
      {children}
    </Slot>
  );
}

export type ImageCompareHandleProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly children?: ReactNode | undefined;
};

export function ImageCompareHandle({
  asChild,
  children,
  style,
  ...rest
}: ImageCompareHandleProps) {
  const { controller, getRootElement } = useImageContext();
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const state = useSyncExternalStore(
    controller.store.subscribe,
    controller.store.getSnapshot,
    controller.store.getSnapshot,
  );

  useEffect(() => {
    if (el === null) return;
    return controller.bindCompareHandle(el, () => {
      const root = getRootElement();
      const r = root?.getBoundingClientRect();
      return { left: r?.left ?? 0, width: r && r.width > 0 ? r.width : 100 };
    });
  }, [controller, el, getRootElement]);

  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      onNode={setEl}
      slotRole="separator"
      tabIndex={rest.tabIndex ?? 0}
      data-slot="image-compare-handle"
      aria-label={rest["aria-label"] ?? "Compare split"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(state.comparePosition)}
      style={{ left: `${state.comparePosition}%`, ...style }}
    >
      {children}
    </Slot>
  );
}

export function useImageState(): ImageStudioState {
  const { controller } = useImageContext();
  return useSyncExternalStore(
    controller.store.subscribe,
    controller.store.getSnapshot,
    controller.store.getSnapshot,
  );
}

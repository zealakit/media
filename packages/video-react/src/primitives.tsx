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
  createVideoController,
  type VideoController,
  type VideoTrimmerState,
} from "@zealakit/media-ui-core";

import { Slot } from "./as-child.js";
import { VideoContext, useVideoContext } from "./context.js";

export type VideoRootProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly durationMs?: number | undefined;
  readonly trimStartMs?: number | undefined;
  readonly trimEndMs?: number | undefined;
  readonly controller?: VideoController | undefined;
  readonly children?: ReactNode | undefined;
};

export function VideoRoot({
  asChild,
  durationMs,
  trimStartMs,
  trimEndMs,
  controller: externalController,
  children,
  ...rest
}: VideoRootProps) {
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null);
  const controller = useMemo(
    () =>
      externalController ??
      createVideoController({ durationMs, trimStartMs, trimEndMs }),
    [externalController, durationMs, trimStartMs, trimEndMs],
  );
  const state = useSyncExternalStore(
    controller.store.subscribe,
    controller.store.getSnapshot,
    controller.store.getSnapshot,
  );

  useEffect(() => {
    if (rootEl === null) return;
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
    () => ({
      controller,
      getTrimmerElement: () =>
        (rootEl?.querySelector(
          '[data-slot="video-trimmer"]',
        ) as HTMLElement | null) ?? rootEl,
    }),
    [controller, rootEl],
  );

  return (
    <VideoContext.Provider value={ctx}>
      <Slot
        {...rest}
        asChild={asChild}
        defaultTag="div"
        onNode={setRootEl}
        data-slot="video-root"
        data-state={state.status}
        slotRole="region"
      >
        {children}
      </Slot>
    </VideoContext.Provider>
  );
}

export type VideoTrimmerProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly children?: ReactNode | undefined;
};

export function VideoTrimmer({
  asChild,
  children,
  ...rest
}: VideoTrimmerProps) {
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      data-slot="video-trimmer"
    >
      {children}
    </Slot>
  );
}

export type VideoTrimHandleProps = HTMLAttributes<HTMLButtonElement> & {
  readonly side: "start" | "end";
  readonly asChild?: boolean | undefined;
  readonly children?: ReactNode | undefined;
};

export function VideoTrimHandle({
  side,
  asChild,
  children,
  ...rest
}: VideoTrimHandleProps) {
  const { controller, getTrimmerElement } = useVideoContext();
  const [el, setEl] = useState<HTMLButtonElement | null>(null);
  const state = useSyncExternalStore(
    controller.store.subscribe,
    controller.store.getSnapshot,
    controller.store.getSnapshot,
  );

  useEffect(() => {
    if (el === null) return;
    return controller.bindTrimHandle(el, side, () => {
      const trimmer = getTrimmerElement();
      const r = trimmer?.getBoundingClientRect();
      return { left: r?.left ?? 0, width: r && r.width > 0 ? r.width : 100 };
    });
  }, [controller, el, getTrimmerElement, side]);

  const val = side === "start" ? state.trimStartMs : state.trimEndMs;
  const min = side === "start" ? 0 : state.trimStartMs;
  const max = side === "start" ? state.trimEndMs : state.durationMs;

  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="button"
      onNode={setEl}
      type="button"
      slotRole="slider"
      tabIndex={rest.tabIndex ?? 0}
      data-slot="video-trim-handle"
      data-side={side}
      aria-label={rest["aria-label"] ?? `Trim ${side}`}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={val}
    >
      {children}
    </Slot>
  );
}

export function useVideoState(): VideoTrimmerState {
  const { controller } = useVideoContext();
  return useSyncExternalStore(
    controller.store.subscribe,
    controller.store.getSnapshot,
    controller.store.getSnapshot,
  );
}

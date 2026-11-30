"use client";
// oxlint-disable jsx-a11y/prefer-tag-over-role

import {
  useEffect,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import type { VideoChapterMarker } from "@zealakit/media-ui-core";

import { Slot } from "./as-child.js";
import { useVideoContext } from "./context.js";
import { useVideoState } from "./primitives.js";

export type VideoTimelineRulerProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly stepMs?: number | undefined;
  readonly children?: ReactNode | undefined;
};

export function VideoTimelineRuler({
  asChild,
  stepMs = 1000,
  children,
  ...rest
}: VideoTimelineRulerProps) {
  const state = useVideoState();
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      role="presentation"
      data-slot="video-timeline-ruler"
      data-duration-ms={state.durationMs}
      style={{
        ...rest.style,
        ["--media-ruler-step" as string]: `${stepMs}ms`,
      }}
    >
      {children}
    </Slot>
  );
}

export type VideoScrubberProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly children?: ReactNode | undefined;
};

export function VideoScrubber({
  asChild,
  children,
  ...rest
}: VideoScrubberProps) {
  const { controller, getTrimmerElement } = useVideoContext();
  const state = useVideoState();
  const [el, setEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!el) return;
    return controller.bindScrubber(el, () => {
      const track = getTrimmerElement() ?? el.parentElement;
      if (!track) return { left: 0, width: 1 };
      const r = track.getBoundingClientRect();
      return { left: r.left, width: r.width };
    });
  }, [controller, el, getTrimmerElement]);

  const pct =
    state.durationMs > 0
      ? Math.max(
          0,
          Math.min(100, (state.currentTimeMs / state.durationMs) * 100),
        )
      : 0;
  return (
    <Slot
      {...rest}
      ref={setEl}
      asChild={asChild}
      defaultTag="div"
      role="slider"
      tabIndex={0}
      aria-label="Video playhead scrubber"
      aria-valuemin={0}
      aria-valuemax={Math.round(state.durationMs)}
      aria-valuenow={Math.round(state.currentTimeMs)}
      data-slot="video-scrubber"
      data-dragging={state.draggingSide === "scrubber" ? "true" : "false"}
      style={{
        ...rest.style,
        ["--media-playhead" as string]: `${pct}%`,
      }}
    >
      {children}
    </Slot>
  );
}

export type VideoChapterMarkersProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly chapters?: readonly VideoChapterMarker[] | undefined;
  readonly children?: ReactNode | undefined;
};

export function VideoChapterMarkers({
  asChild,
  chapters,
  children,
  ...rest
}: VideoChapterMarkersProps) {
  const { controller } = useVideoContext();
  const state = useVideoState();
  const list = chapters ?? state.chapters;
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      role="group"
      aria-label="Video chapters"
      data-slot="video-chapter-markers"
      data-chapter-count={list.length}
    >
      {children ??
        list.map((ch, idx) => (
          <button
            key={ch.index}
            type="button"
            data-slot="video-chapter-marker"
            data-chapter-active={
              state.activeChapterIndex === idx ? "true" : "false"
            }
            onClick={() => controller.seekToChapter(idx)}
          >
            {ch.title}
          </button>
        ))}
    </Slot>
  );
}

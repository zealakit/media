"use client";
// oxlint-disable jsx-a11y/prefer-tag-over-role

import {
  useEffect,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import type { AudioSegmentNavItem } from "@zealakit/media-ui-core";

import { Slot } from "./as-child.js";
import { useAudioContext } from "./context.js";
import { useAudioState } from "./primitives.js";

export type AudioTimeRulerProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly stepMs?: number | undefined;
  readonly children?: ReactNode | undefined;
};

export function AudioTimeRuler({
  asChild,
  stepMs = 1000,
  children,
  ...rest
}: AudioTimeRulerProps) {
  const state = useAudioState();
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      role="presentation"
      data-slot="audio-time-ruler"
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

export type AudioPlayheadProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly children?: ReactNode | undefined;
};

export function AudioPlayhead({
  asChild,
  children,
  ...rest
}: AudioPlayheadProps) {
  const { controller, getWaveformElement } = useAudioContext();
  const state = useAudioState();
  const [el, setEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!el) return;
    return controller.bindPlayhead(el, () => {
      const wave = getWaveformElement() ?? el.parentElement;
      if (!wave) return { left: 0, width: 1 };
      const r = wave.getBoundingClientRect();
      return { left: r.left, width: r.width };
    });
  }, [controller, el, getWaveformElement]);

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
      aria-label="Audio playhead"
      aria-valuemin={0}
      aria-valuemax={Math.round(state.durationMs)}
      aria-valuenow={Math.round(state.currentTimeMs)}
      data-slot="audio-playhead"
      data-dragging={state.draggingSide === "playhead" ? "true" : "false"}
      style={{
        ...rest.style,
        ["--media-playhead" as string]: `${pct}%`,
      }}
    >
      {children}
    </Slot>
  );
}

export type AudioSegmentNavProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly segments?: readonly AudioSegmentNavItem[] | undefined;
  readonly children?: ReactNode | undefined;
};

export function AudioSegmentNav({
  asChild,
  segments,
  children,
  ...rest
}: AudioSegmentNavProps) {
  const { controller } = useAudioContext();
  const state = useAudioState();
  const list = segments ?? state.taggedSegments;
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      role="group"
      aria-label="Audio segments"
      data-slot="audio-segment-nav"
      data-segment-count={list.length}
    >
      {children ??
        list.map((seg, idx) => (
          <button
            key={seg.index}
            type="button"
            data-slot="audio-segment-item"
            data-segment-kind={seg.kind}
            data-active={state.activeSegmentIndex === idx ? "true" : "false"}
            onClick={() => controller.selectSegment(idx)}
          >
            {seg.kind}
          </button>
        ))}
    </Slot>
  );
}

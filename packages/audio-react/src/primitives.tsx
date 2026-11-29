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
  createAudioController,
  type AudioController,
  type AudioTrimmerState,
} from "@zealakit/media-ui-core";

import type { SpeakerHint } from "@zealakit/media-audio";

import { Slot } from "./as-child.js";
import { AudioContext, useAudioContext } from "./context.js";

export type AudioRootProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly durationMs?: number | undefined;
  readonly trimStartMs?: number | undefined;
  readonly trimEndMs?: number | undefined;
  readonly controller?: AudioController | undefined;
  readonly children?: ReactNode | undefined;
};

export function AudioRoot({
  asChild,
  durationMs,
  trimStartMs,
  trimEndMs,
  controller: externalController,
  children,
  ...rest
}: AudioRootProps) {
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null);
  const [internalController] = useState(() =>
    createAudioController({ durationMs, trimStartMs, trimEndMs }),
  );
  const controller = externalController ?? internalController;

  useEffect(() => {
    if (externalController !== undefined || durationMs === undefined) return;
    const snap = internalController.store.getSnapshot();
    if (snap.durationMs !== durationMs) {
      const dur = Math.max(0, durationMs);
      const nextStart = Math.max(0, Math.min(dur, snap.trimStartMs));
      const nextEnd = Math.max(
        nextStart,
        Math.min(dur, snap.trimEndMs > 0 ? snap.trimEndMs : dur),
      );
      internalController.store.setState((prev) => ({
        ...prev,
        status: dur > 0 ? "ready" : "idle",
        durationMs: dur,
        trimStartMs: nextStart,
        trimEndMs: nextEnd,
      }));
    }
  }, [externalController, internalController, durationMs]);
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
      getWaveformElement: () =>
        (rootEl?.querySelector(
          '[data-slot="audio-waveform"]',
        ) as HTMLElement | null) ?? rootEl,
    }),
    [controller, rootEl],
  );

  return (
    <AudioContext.Provider value={ctx}>
      <Slot
        {...rest}
        asChild={asChild}
        defaultTag="div"
        onNode={setRootEl}
        data-slot="audio-root"
        data-state={state.status}
        slotRole="region"
      >
        {children}
      </Slot>
    </AudioContext.Provider>
  );
}

export type AudioWaveformProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly speakerHints?: readonly SpeakerHint[] | undefined;
  readonly durationMs?: number | undefined;
  readonly children?: ReactNode | undefined;
};

export function AudioWaveform({
  asChild,
  speakerHints,
  durationMs = 0,
  children,
  ...rest
}: AudioWaveformProps) {
  const dur = Math.max(1, durationMs);
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      data-slot="audio-waveform"
    >
      {children ??
        speakerHints?.map((hint) => (
          <div
            key={`${hint.speakerId}-${hint.startMs}-${hint.endMs}`}
            data-slot="audio-speaker-turn"
            data-speaker-turn={hint.speakerId}
            style={{
              position: "absolute",
              left: `${(hint.startMs / dur) * 100}%`,
              width: `${Math.max(0, ((hint.endMs - hint.startMs) / dur) * 100)}%`,
            }}
          />
        ))}
    </Slot>
  );
}

export type AudioTrimHandleProps = HTMLAttributes<HTMLButtonElement> & {
  readonly side: "start" | "end";
  readonly asChild?: boolean | undefined;
  readonly children?: ReactNode | undefined;
};

export function AudioTrimHandle({
  side,
  asChild,
  children,
  style,
  ...rest
}: AudioTrimHandleProps) {
  const { controller, getWaveformElement } = useAudioContext();
  const [el, setEl] = useState<HTMLButtonElement | null>(null);
  const state = useSyncExternalStore(
    controller.store.subscribe,
    controller.store.getSnapshot,
    controller.store.getSnapshot,
  );

  useEffect(() => {
    if (el === null) return;
    return controller.bindTrimHandle(el, side, () => {
      const wf = getWaveformElement();
      const r = wf?.getBoundingClientRect();
      return { left: r?.left ?? 0, width: r && r.width > 0 ? r.width : 100 };
    });
  }, [controller, el, getWaveformElement, side]);

  const val = side === "start" ? state.trimStartMs : state.trimEndMs;
  const min = side === "start" ? 0 : state.trimStartMs;
  const max = side === "start" ? state.trimEndMs : state.durationMs;
  const pct = (val / Math.max(1, state.durationMs)) * 100;

  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="button"
      onNode={setEl}
      type="button"
      slotRole="slider"
      tabIndex={rest.tabIndex ?? 0}
      data-slot="audio-trim-handle"
      data-side={side}
      aria-label={rest["aria-label"] ?? `Trim ${side}`}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={val}
      style={{ left: `${pct}%`, ...style }}
    >
      {children}
    </Slot>
  );
}

export function useAudioState(): AudioTrimmerState {
  const { controller } = useAudioContext();
  return useSyncExternalStore(
    controller.store.subscribe,
    controller.store.getSnapshot,
    controller.store.getSnapshot,
  );
}

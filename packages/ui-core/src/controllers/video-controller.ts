import { announce, createRegion } from "@zealakit/ui-engine";
import { createDragSession, snapToStep } from "@zealakit/ui-engine/drag";
import { isImeComposing, matchShortcut } from "@zealakit/ui-engine/keyboard";
import { isPrimaryPointer } from "@zealakit/ui-engine/pointer";

import { pointerXToNormalized } from "../crop-geometry.js";
import { createHistoryStack } from "../history.js";
import { createSubscribableStore, type SubscribableStore } from "../store.js";

export type VideoTrimmerState = {
  readonly status:
    | "idle"
    | "ready"
    | "playing"
    | "paused"
    | "exporting"
    | "error";
  readonly durationMs: number;
  readonly trimStartMs: number;
  readonly trimEndMs: number;
  readonly currentTimeMs: number;
  readonly muted: boolean;
  readonly keyframeTimestampsMs: readonly number[];
  readonly draggingSide: "start" | "end" | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly errorMessage: string | null;
};

type VideoTrimSnap = {
  readonly trimStartMs: number;
  readonly trimEndMs: number;
};

export type VideoControllerOptions = {
  readonly durationMs?: number | undefined;
  readonly trimStartMs?: number | undefined;
  readonly trimEndMs?: number | undefined;
  readonly keyframeTimestampsMs?: readonly number[] | undefined;
};

export type VideoController = {
  readonly store: SubscribableStore<VideoTrimmerState>;
  readonly bindRegion: (el: HTMLElement) => () => void;
  readonly bindTrimHandle: (
    el: HTMLElement,
    side: "start" | "end",
    getBounds: () => { readonly left: number; readonly width: number },
  ) => () => void;
  readonly setTrimRange: (startMs: number, endMs: number) => void;
  readonly setCurrentTime: (ms: number) => void;
  readonly toggleMuted: () => void;
  readonly undo: () => boolean;
  readonly redo: () => boolean;
  readonly destroy: () => void;
};

export function createVideoController(
  options?: VideoControllerOptions,
): VideoController {
  const dur = Math.max(0, options?.durationMs ?? 0);
  const initialRange: VideoTrimSnap = {
    trimStartMs: Math.max(0, options?.trimStartMs ?? 0),
    trimEndMs: Math.min(dur, options?.trimEndMs ?? dur),
  };

  const history = createHistoryStack(initialRange, 50);
  const store = createSubscribableStore<VideoTrimmerState>({
    status: dur > 0 ? "ready" : "idle",
    durationMs: dur,
    trimStartMs: initialRange.trimStartMs,
    trimEndMs: initialRange.trimEndMs,
    currentTimeMs: initialRange.trimStartMs,
    muted: false,
    keyframeTimestampsMs: options?.keyframeTimestampsMs ?? [],
    draggingSide: null,
    canUndo: false,
    canRedo: false,
    errorMessage: null,
  });

  const cleanups = new Set<() => void>();

  const clampRange = (
    startMs: number,
    endMs: number,
    totalMs: number,
  ): VideoTrimSnap => {
    const s = Math.max(0, Math.min(totalMs, startMs));
    const e = Math.max(s, Math.min(totalMs, endMs));
    return { trimStartMs: s, trimEndMs: e };
  };

  const sync = (snap: VideoTrimSnap): void => {
    store.setState((prev) => ({
      ...prev,
      trimStartMs: snap.trimStartMs,
      trimEndMs: snap.trimEndMs,
      canUndo: history.canUndo(),
      canRedo: history.canRedo(),
    }));
  };

  const undo = (): boolean => {
    const prev = history.undo();
    if (prev === null) {
      return false;
    }
    sync(prev);
    return true;
  };

  const redo = (): boolean => {
    const next = history.redo();
    if (next === null) {
      return false;
    }
    sync(next);
    return true;
  };

  const bindRegion = (el: HTMLElement): (() => void) => {
    const region = createRegion({ element: el, label: "Video trimmer" });
    const onKeyDown = (e: KeyboardEvent): void => {
      if (isImeComposing(e)) {
        return;
      }
      if (matchShortcut(e, "Mod+Z")) {
        e.preventDefault();
        undo();
      } else if (matchShortcut(e, "Mod+Shift+Z")) {
        e.preventDefault();
        redo();
      }
    };
    el.addEventListener("keydown", onKeyDown);
    const cleanup = (): void => {
      el.removeEventListener("keydown", onKeyDown);
      region.release();
    };
    cleanups.add(cleanup);
    return cleanup;
  };

  const bindTrimHandle = (
    el: HTMLElement,
    side: "start" | "end",
    getBounds: () => { readonly left: number; readonly width: number },
  ): (() => void) => {
    el.setAttribute("draggable", "false");
    const session = createDragSession(el, {
      threshold: 2,
      onPress: (ctx) => isPrimaryPointer(ctx.event),
      onStart: () => {
        store.setState((prev) => ({ ...prev, draggingSide: side }));
      },
      onMove: (ctx) => {
        const isRtl =
          typeof getComputedStyle === "function" &&
          getComputedStyle(el).direction === "rtl";
        const snap = store.getSnapshot();
        const norm = pointerXToNormalized(ctx.point.x, getBounds(), isRtl);
        const rawMs = snapToStep(norm * snap.durationMs, 10);
        const next =
          side === "start"
            ? clampRange(rawMs, snap.trimEndMs, snap.durationMs)
            : clampRange(snap.trimStartMs, rawMs, snap.durationMs);
        store.setState((prev) => ({
          ...prev,
          trimStartMs: next.trimStartMs,
          trimEndMs: next.trimEndMs,
        }));
      },
      onEnd: () => {
        const cur = store.getSnapshot();
        store.setState((prev) => ({ ...prev, draggingSide: null }));
        history.commit({
          trimStartMs: cur.trimStartMs,
          trimEndMs: cur.trimEndMs,
        });
        sync({ trimStartMs: cur.trimStartMs, trimEndMs: cur.trimEndMs });
        announce(`Trim ${side} updated`, { politeness: "polite" });
      },
      onCancel: () => {
        store.setState((prev) => ({ ...prev, draggingSide: null }));
      },
    });

    const onKeyDown = (e: KeyboardEvent): void => {
      if (isImeComposing(e)) {
        return;
      }
      const snap = store.getSnapshot();
      const step = e.shiftKey ? 1000 : 100;
      const delta =
        e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
      if (delta === 0) {
        return;
      }
      e.preventDefault();
      const next =
        side === "start"
          ? clampRange(
              snap.trimStartMs + delta,
              snap.trimEndMs,
              snap.durationMs,
            )
          : clampRange(
              snap.trimStartMs,
              snap.trimEndMs + delta,
              snap.durationMs,
            );
      history.commit(next);
      sync(next);
    };

    el.addEventListener("keydown", onKeyDown);
    const cleanup = (): void => {
      el.removeEventListener("keydown", onKeyDown);
      session.destroy();
    };
    cleanups.add(cleanup);
    return cleanup;
  };

  return {
    store,
    bindRegion,
    bindTrimHandle,
    setTrimRange(startMs: number, endMs: number): void {
      const next = clampRange(startMs, endMs, store.getSnapshot().durationMs);
      history.commit(next);
      sync(next);
    },
    setCurrentTime(ms: number): void {
      const durMs = store.getSnapshot().durationMs;
      store.setState((prev) => ({
        ...prev,
        currentTimeMs: Math.max(0, Math.min(durMs, ms)),
      }));
    },
    toggleMuted(): void {
      store.setState((prev) => ({ ...prev, muted: !prev.muted }));
    },
    undo,
    redo,
    destroy(): void {
      for (const fn of cleanups) {
        fn();
      }
      cleanups.clear();
    },
  };
}

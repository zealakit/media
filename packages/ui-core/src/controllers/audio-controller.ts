import { announce, createRegion } from "@zealakit/ui-engine";
import { createDragSession, snapToStep } from "@zealakit/ui-engine/drag";
import { isImeComposing, matchShortcut } from "@zealakit/ui-engine/keyboard";
import { isPrimaryPointer } from "@zealakit/ui-engine/pointer";

import { pointerXToNormalized } from "../crop-geometry.js";
import { createHistoryStack } from "../history.js";
import { createSubscribableStore, type SubscribableStore } from "../store.js";

export type AudioSegmentNavItem = {
  readonly index: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly kind: "speech" | "silence" | "music-or-noise";
  readonly speakerClusterHint?: string | null | undefined;
};

export type AudioTrimmerState = {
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
  readonly silenceSegments: readonly {
    readonly startMs: number;
    readonly endMs: number;
  }[];
  readonly taggedSegments: readonly AudioSegmentNavItem[];
  readonly activeSegmentIndex: number;
  readonly waveformPeaks: {
    readonly mins: Float32Array;
    readonly maxs: Float32Array;
    readonly rms: Float32Array;
  } | null;
  readonly draggingSide: "start" | "end" | "playhead" | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly errorMessage: string | null;
};

type AudioTrimSnap = {
  readonly trimStartMs: number;
  readonly trimEndMs: number;
};

export type AudioControllerOptions = {
  readonly durationMs?: number | undefined;
  readonly trimStartMs?: number | undefined;
  readonly trimEndMs?: number | undefined;
};

export type AudioController = {
  readonly store: SubscribableStore<AudioTrimmerState>;
  readonly bindRegion: (el: HTMLElement) => () => void;
  readonly bindTrimHandle: (
    el: HTMLElement,
    side: "start" | "end",
    getBounds: () => { readonly left: number; readonly width: number },
  ) => () => void;
  readonly bindPlayhead: (
    el: HTMLElement,
    getBounds: () => { readonly left: number; readonly width: number },
    stepMs?: number,
  ) => () => void;
  readonly setWaveformPeaks: (
    peaks: AudioTrimmerState["waveformPeaks"],
  ) => void;
  readonly setSilenceSegments: (
    segments: AudioTrimmerState["silenceSegments"],
  ) => void;
  readonly setTaggedSegments: (
    segments: readonly AudioSegmentNavItem[],
  ) => void;
  readonly selectSegment: (index: number) => void;
  readonly nextSegment: () => void;
  readonly prevSegment: () => void;
  readonly setCurrentTime: (ms: number) => void;
  readonly setTrimRange: (startMs: number, endMs: number) => void;
  readonly undo: () => boolean;
  readonly redo: () => boolean;
  readonly destroy: () => void;
};

export function createAudioController(
  options?: AudioControllerOptions,
): AudioController {
  const dur = Math.max(0, options?.durationMs ?? 0);
  const initial: AudioTrimSnap = {
    trimStartMs: Math.max(0, options?.trimStartMs ?? 0),
    trimEndMs: Math.min(dur, options?.trimEndMs ?? dur),
  };

  const history = createHistoryStack(initial, 50);
  const store = createSubscribableStore<AudioTrimmerState>({
    status: dur > 0 ? "ready" : "idle",
    durationMs: dur,
    trimStartMs: initial.trimStartMs,
    trimEndMs: initial.trimEndMs,
    currentTimeMs: initial.trimStartMs,
    silenceSegments: [],
    taggedSegments: [],
    activeSegmentIndex: -1,
    waveformPeaks: null,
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
  ): AudioTrimSnap => {
    const s = Math.max(0, Math.min(totalMs, startMs));
    const e = Math.max(s, Math.min(totalMs, endMs));
    return { trimStartMs: s, trimEndMs: e };
  };

  const sync = (snap: AudioTrimSnap): void => {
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
    const region = createRegion({ element: el, label: "Audio trimmer" });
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
        announce(`Audio trim ${side} updated`, { politeness: "polite" });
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

  const bindPlayhead = (
    el: HTMLElement,
    getBounds: () => { readonly left: number; readonly width: number },
    stepMs = 100,
  ): (() => void) => {
    const session = createDragSession(el, {
      threshold: 2,
      onPress: (ctx) => isPrimaryPointer(ctx.event),
      onStart: () => {
        store.setState((prev) => ({ ...prev, draggingSide: "playhead" }));
      },
      onMove: (ctx) => {
        const bounds = getBounds();
        if (bounds.width <= 0) return;
        const isRtl =
          typeof getComputedStyle === "function" &&
          getComputedStyle(el).direction === "rtl";
        const snap = store.getSnapshot();
        const ratio = pointerXToNormalized(ctx.point.x, bounds, isRtl);
        const targetMs = snapToStep(ratio * snap.durationMs, stepMs);
        store.setState((prev) => ({
          ...prev,
          currentTimeMs: Math.max(0, Math.min(prev.durationMs, targetMs)),
        }));
      },
      onEnd: () => {
        store.setState((prev) => ({ ...prev, draggingSide: null }));
        announce(
          `Audio playhead at ${Math.round(store.getSnapshot().currentTimeMs)} ms`,
        );
      },
    });

    const onKeyDown = (e: KeyboardEvent): void => {
      if (isImeComposing(e)) return;
      const snap = store.getSnapshot();
      const step = e.shiftKey ? 1000 : stepMs;
      let nextMs: number | null = null;
      if (e.key === "ArrowRight") nextMs = snap.currentTimeMs + step;
      else if (e.key === "ArrowLeft") nextMs = snap.currentTimeMs - step;
      else if (e.key === "Home") nextMs = 0;
      else if (e.key === "End") nextMs = snap.durationMs;
      if (nextMs === null) return;
      e.preventDefault();
      store.setState((prev) => ({
        ...prev,
        currentTimeMs: Math.max(0, Math.min(prev.durationMs, nextMs)),
      }));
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
    bindPlayhead,
    setWaveformPeaks(waveformPeaks: AudioTrimmerState["waveformPeaks"]): void {
      store.setState((prev) => ({ ...prev, waveformPeaks }));
    },
    setSilenceSegments(
      silenceSegments: AudioTrimmerState["silenceSegments"],
    ): void {
      store.setState((prev) => ({ ...prev, silenceSegments }));
    },
    setTaggedSegments(taggedSegments: readonly AudioSegmentNavItem[]): void {
      store.setState((prev) => ({
        ...prev,
        taggedSegments,
        activeSegmentIndex: taggedSegments.length > 0 ? 0 : -1,
      }));
    },
    selectSegment(index: number): void {
      const snap = store.getSnapshot();
      const seg = snap.taggedSegments[index];
      if (!seg) return;
      store.setState((prev) => ({
        ...prev,
        activeSegmentIndex: index,
        currentTimeMs: Math.max(0, Math.min(prev.durationMs, seg.startMs)),
      }));
      announce(`Selected ${seg.kind} segment ${index + 1}`);
    },
    nextSegment(): void {
      const snap = store.getSnapshot();
      if (snap.taggedSegments.length === 0) return;
      const nextIdx = Math.min(
        snap.taggedSegments.length - 1,
        Math.max(0, snap.activeSegmentIndex + 1),
      );
      const seg = snap.taggedSegments[nextIdx];
      if (!seg) return;
      store.setState((prev) => ({
        ...prev,
        activeSegmentIndex: nextIdx,
        currentTimeMs: Math.max(0, Math.min(prev.durationMs, seg.startMs)),
      }));
    },
    prevSegment(): void {
      const snap = store.getSnapshot();
      if (snap.taggedSegments.length === 0) return;
      const prevIdx = Math.max(0, snap.activeSegmentIndex - 1);
      const seg = snap.taggedSegments[prevIdx];
      if (!seg) return;
      store.setState((prev) => ({
        ...prev,
        activeSegmentIndex: prevIdx,
        currentTimeMs: Math.max(0, Math.min(prev.durationMs, seg.startMs)),
      }));
    },
    setCurrentTime(ms: number): void {
      const durMs = store.getSnapshot().durationMs;
      store.setState((prev) => ({
        ...prev,
        currentTimeMs: Math.max(0, Math.min(durMs, ms)),
      }));
    },
    setTrimRange(startMs: number, endMs: number): void {
      const next = clampRange(startMs, endMs, store.getSnapshot().durationMs);
      history.commit(next);
      sync(next);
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

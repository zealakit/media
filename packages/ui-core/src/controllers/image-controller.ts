import { announce, createRegion } from "@zealakit/ui-engine";
import {
  clampPoint,
  createDragSession,
  snapToStep,
} from "@zealakit/ui-engine/drag";
import {
  handleSeparatorKey,
  isImeComposing,
  matchShortcut,
} from "@zealakit/ui-engine/keyboard";
import { isPrimaryPointer } from "@zealakit/ui-engine/pointer";

import {
  applyHandleDrag,
  clampNormalizedRect,
  pointerXToNormalized,
  rotateRect90Ccw,
  rotateRect90Cw,
  type CropHandleId,
  type NormalizedRect,
} from "../crop-geometry.js";
import { createHistoryStack } from "../history.js";
import {
  clampNormalizedPoint,
  updateMaskVertexPoint,
  type ImageCompareMode,
  type ImageMaskPoint,
  type ImageMaskRegion,
} from "../mask-geometry.js";
import { PreviewManager } from "../preview-manager.js";
import { createSubscribableStore, type SubscribableStore } from "../store.js";

export type ImageStudioState = {
  readonly status: "idle" | "loading" | "ready" | "exporting" | "error";
  readonly displayWidth: number;
  readonly displayHeight: number;
  readonly crop: NormalizedRect;
  readonly aspectRatio: number | null;
  readonly rotateDegrees: number;
  readonly flipHorizontal: boolean;
  readonly flipVertical: boolean;
  readonly comparePosition: number;
  readonly compareMode: ImageCompareMode;
  readonly onionSkinOpacity: number;
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
  readonly masks: readonly ImageMaskRegion[];
  readonly selectedMaskId: string | null;
  readonly watermark: {
    readonly x: number;
    readonly y: number;
    readonly scale: number;
    readonly opacity: number;
  } | null;
  readonly draggingTarget: string | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly previewUrl: string | null;
  readonly errorMessage: string | null;
};

type CommittedSnapshot = {
  readonly crop: NormalizedRect;
  readonly rotateDegrees: number;
  readonly flipHorizontal: boolean;
  readonly flipVertical: boolean;
  readonly comparePosition: number;
  readonly masks: readonly ImageMaskRegion[];
  readonly watermark: ImageStudioState["watermark"];
};

export type ImageControllerOptions = {
  readonly initialCrop?: NormalizedRect | undefined;
  readonly aspectRatio?: number | null | undefined;
  readonly displayWidth?: number | undefined;
  readonly displayHeight?: number | undefined;
};

export type ImageController = {
  readonly store: SubscribableStore<ImageStudioState>;
  readonly previewManager: PreviewManager;
  readonly bindRegion: (el: HTMLElement) => () => void;
  readonly bindCropHandle: (
    el: HTMLElement,
    handle: CropHandleId,
    getBounds: () => {
      readonly left: number;
      readonly top: number;
      readonly width: number;
      readonly height: number;
    },
  ) => () => void;
  readonly bindCompareHandle: (
    el: HTMLElement,
    getBounds: () => { readonly left: number; readonly width: number },
  ) => () => void;
  readonly setAspectRatio: (aspectRatio: number | null) => void;
  readonly rotate90: (dir: "cw" | "ccw") => void;
  readonly toggleFlip: (axis: "horizontal" | "vertical") => void;
  readonly setComparePosition: (pos: number) => void;
  readonly setCompareMode: (
    mode: ImageCompareMode,
    onionSkinOpacity?: number,
  ) => void;
  readonly setZoomPan: (zoom: number, panX: number, panY: number) => void;
  readonly addMask: (mask: ImageMaskRegion) => void;
  readonly updateMaskVertex: (
    maskId: string,
    vertexIndex: number,
    point: ImageMaskPoint,
  ) => void;
  readonly removeMask: (maskId: string) => void;
  readonly selectMask: (maskId: string | null) => void;
  readonly bindMaskVertexHandle: (
    el: HTMLElement,
    maskId: string,
    vertexIndex: number,
    getBounds: () => {
      readonly left: number;
      readonly top: number;
      readonly width: number;
      readonly height: number;
    },
  ) => () => void;
  readonly setPreviewBlob: (blob: Blob) => string | null;
  readonly undo: () => boolean;
  readonly redo: () => boolean;
  readonly reset: () => void;
  readonly destroy: () => void;
};

export function createImageController(
  options?: ImageControllerOptions,
): ImageController {
  const initialCrop = clampNormalizedRect(
    options?.initialCrop ?? { x: 0, y: 0, width: 1, height: 1 },
  );
  const initialCommitted: CommittedSnapshot = {
    crop: initialCrop,
    rotateDegrees: 0,
    flipHorizontal: false,
    flipVertical: false,
    comparePosition: 50,
    masks: [],
    watermark: null,
  };

  const history = createHistoryStack(initialCommitted, 50);
  const previewManager = new PreviewManager();
  const store = createSubscribableStore<ImageStudioState>({
    status: "ready",
    displayWidth: options?.displayWidth ?? 0,
    displayHeight: options?.displayHeight ?? 0,
    crop: initialCommitted.crop,
    aspectRatio: options?.aspectRatio ?? null,
    rotateDegrees: 0,
    flipHorizontal: false,
    flipVertical: false,
    comparePosition: 50,
    compareMode: "split",
    onionSkinOpacity: 0.5,
    zoom: 1,
    panX: 0,
    panY: 0,
    masks: [],
    selectedMaskId: null,
    watermark: null,
    draggingTarget: null,
    canUndo: false,
    canRedo: false,
    previewUrl: null,
    errorMessage: null,
  });

  const cleanups = new Set<() => void>();

  const syncCommitted = (snap: CommittedSnapshot): void => {
    store.setState((prev) => ({
      ...prev,
      ...snap,
      canUndo: history.canUndo(),
      canRedo: history.canRedo(),
    }));
  };

  const commitChange = (
    updater: (cur: CommittedSnapshot) => CommittedSnapshot,
  ): void => {
    const next = updater(history.getState().present);
    history.commit(next);
    syncCommitted(next);
  };

  const undo = (): boolean => {
    const prev = history.undo();
    if (prev === null) {
      return false;
    }
    syncCommitted(prev);
    announce("Undid image edit", { politeness: "polite" });
    return true;
  };

  const redo = (): boolean => {
    const next = history.redo();
    if (next === null) {
      return false;
    }
    syncCommitted(next);
    announce("Redid image edit", { politeness: "polite" });
    return true;
  };

  const bindRegion = (el: HTMLElement): (() => void) => {
    const regionHandle = createRegion({ element: el, label: "Image editor" });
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
      regionHandle.release();
    };
    cleanups.add(cleanup);
    return cleanup;
  };

  const bindCropHandle = (
    el: HTMLElement,
    handle: CropHandleId,
    getBounds: () => {
      readonly left: number;
      readonly top: number;
      readonly width: number;
      readonly height: number;
    },
  ): (() => void) => {
    el.setAttribute("draggable", "false");
    let startCrop = store.getSnapshot().crop;
    let startAspect = store.getSnapshot().aspectRatio;

    const session = createDragSession(el, {
      threshold: 2,
      onPress: (ctx) => isPrimaryPointer(ctx.event),
      onStart: () => {
        const snap = store.getSnapshot();
        startCrop = snap.crop;
        startAspect = snap.aspectRatio;
        store.setState((prev) => ({
          ...prev,
          draggingTarget: `crop-${handle}`,
        }));
      },
      onMove: (ctx) => {
        const bounds = getBounds();
        const dx = bounds.width > 0 ? ctx.delta.x / bounds.width : 0;
        const dy = bounds.height > 0 ? ctx.delta.y / bounds.height : 0;
        const nextCrop = applyHandleDrag(
          startCrop,
          handle,
          dx,
          dy,
          startAspect,
        );
        store.setState((prev) => ({ ...prev, crop: nextCrop }));
      },
      onEnd: () => {
        const finalCrop = store.getSnapshot().crop;
        store.setState((prev) => ({ ...prev, draggingTarget: null }));
        commitChange((cur) => ({ ...cur, crop: finalCrop }));
        announce("Updated crop region", { politeness: "polite" });
      },
      onCancel: () => {
        store.setState((prev) => ({
          ...prev,
          crop: startCrop,
          draggingTarget: null,
        }));
      },
    });

    const onKeyDown = (e: KeyboardEvent): void => {
      if (isImeComposing(e)) {
        return;
      }
      const step = e.shiftKey ? 0.1 : 0.01;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      else return;

      e.preventDefault();
      const cur = store.getSnapshot();
      const nextCrop = applyHandleDrag(
        cur.crop,
        handle,
        dx,
        dy,
        cur.aspectRatio,
      );
      commitChange((snap) => ({ ...snap, crop: nextCrop }));
    };

    el.addEventListener("keydown", onKeyDown);
    const cleanup = (): void => {
      el.removeEventListener("keydown", onKeyDown);
      session.destroy();
    };
    cleanups.add(cleanup);
    return cleanup;
  };

  const bindCompareHandle = (
    el: HTMLElement,
    getBounds: () => { readonly left: number; readonly width: number },
  ): (() => void) => {
    el.setAttribute("draggable", "false");
    const session = createDragSession(el, {
      threshold: 2,
      onPress: (ctx) => isPrimaryPointer(ctx.event),
      onStart: () => {
        store.setState((prev) => ({ ...prev, draggingTarget: "compare" }));
      },
      onMove: (ctx) => {
        const isRtl =
          typeof getComputedStyle === "function" &&
          getComputedStyle(el).direction === "rtl";
        const bounds = getBounds();
        const norm = pointerXToNormalized(ctx.point.x, bounds, isRtl);
        const clamped = clampPoint(
          { x: snapToStep(norm * 100, 1), y: 0 },
          { minX: 0, maxX: 100, minY: 0, maxY: 0 },
        );
        store.setState((prev) => ({ ...prev, comparePosition: clamped.x }));
      },
      onEnd: () => {
        const pos = store.getSnapshot().comparePosition;
        store.setState((prev) => ({ ...prev, draggingTarget: null }));
        commitChange((cur) => ({ ...cur, comparePosition: pos }));
      },
      onCancel: () => {
        store.setState((prev) => ({ ...prev, draggingTarget: null }));
      },
    });

    const onKeyDown = (e: KeyboardEvent): void => {
      if (isImeComposing(e)) {
        return;
      }
      handleSeparatorKey(e, {
        orientation: "horizontal",
        getValue: () => store.getSnapshot().comparePosition,
        min: 0,
        max: 100,
        step: 1,
        largeStep: 10,
        onChange: (nextVal) => {
          commitChange((cur) => ({ ...cur, comparePosition: nextVal }));
        },
      });
    };

    el.addEventListener("keydown", onKeyDown);
    const cleanup = (): void => {
      el.removeEventListener("keydown", onKeyDown);
      session.destroy();
    };
    cleanups.add(cleanup);
    return cleanup;
  };

  const bindMaskVertexHandle = (
    el: HTMLElement,
    maskId: string,
    vertexIndex: number,
    getBounds: () => {
      readonly left: number;
      readonly top: number;
      readonly width: number;
      readonly height: number;
    },
  ): (() => void) => {
    let draftMasks: readonly ImageMaskRegion[] | null = null;
    const session = createDragSession(el, {
      threshold: 2,
      onPress: (ctx) => isPrimaryPointer(ctx.event),
      onStart: () => {
        const snap = store.getSnapshot();
        draftMasks = snap.masks;
        store.setState((prev) => ({
          ...prev,
          selectedMaskId: maskId,
          draggingTarget: `mask:${maskId}:${vertexIndex}`,
        }));
      },
      onMove: (ctx) => {
        const bounds = getBounds();
        if (bounds.width <= 0 || bounds.height <= 0) return;
        const pt = clampPoint(
          {
            x: (ctx.point.x - bounds.left) / bounds.width,
            y: (ctx.point.y - bounds.top) / bounds.height,
          },
          { minX: 0, minY: 0, maxX: 1, maxY: 1 },
        );
        const curMasks = draftMasks ?? store.getSnapshot().masks;
        draftMasks = curMasks.map((m) =>
          m.id === maskId ? updateMaskVertexPoint(m, vertexIndex, pt) : m,
        );
        store.setState((prev) => ({
          ...prev,
          masks: draftMasks ?? prev.masks,
        }));
      },
      onEnd: () => {
        if (draftMasks) {
          const nextMasks = draftMasks;
          draftMasks = null;
          commitChange((cur) => ({ ...cur, masks: nextMasks }));
        }
        store.setState((prev) => ({ ...prev, draggingTarget: null }));
        announce(`Updated mask vertex ${vertexIndex + 1}`);
      },
    });

    const onKeyDown = (e: KeyboardEvent): void => {
      if (isImeComposing(e)) return;
      const step = e.shiftKey ? 0.05 : 0.01;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      else return;
      e.preventDefault();
      commitChange((cur) => ({
        ...cur,
        masks: cur.masks.map((m) => {
          if (m.id !== maskId) return m;
          const pt = m.points[vertexIndex];
          if (!pt) return m;
          return updateMaskVertexPoint(
            m,
            vertexIndex,
            clampNormalizedPoint({ x: pt.x + dx, y: pt.y + dy }),
          );
        }),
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
    previewManager,
    bindRegion,
    bindCropHandle,
    bindCompareHandle,
    bindMaskVertexHandle,
    setAspectRatio(aspectRatio: number | null): void {
      store.setState((prev) => ({
        ...prev,
        aspectRatio,
        crop:
          aspectRatio !== null
            ? applyHandleDrag(prev.crop, "se", 0, 0, aspectRatio)
            : prev.crop,
      }));
    },
    rotate90(dir: "cw" | "ccw"): void {
      commitChange((cur) => ({
        ...cur,
        rotateDegrees: (cur.rotateDegrees + (dir === "cw" ? 90 : 270)) % 360,
        crop:
          dir === "cw" ? rotateRect90Cw(cur.crop) : rotateRect90Ccw(cur.crop),
      }));
    },
    toggleFlip(axis: "horizontal" | "vertical"): void {
      commitChange((cur) => ({
        ...cur,
        flipHorizontal:
          axis === "horizontal" ? !cur.flipHorizontal : cur.flipHorizontal,
        flipVertical:
          axis === "vertical" ? !cur.flipVertical : cur.flipVertical,
      }));
    },
    setComparePosition(pos: number): void {
      const clamped = Math.min(100, Math.max(0, pos));
      commitChange((cur) => ({ ...cur, comparePosition: clamped }));
    },
    setCompareMode(mode: ImageCompareMode, onionSkinOpacity?: number): void {
      store.setState((prev) => ({
        ...prev,
        compareMode: mode,
        onionSkinOpacity:
          onionSkinOpacity !== undefined
            ? Math.max(0, Math.min(1, onionSkinOpacity))
            : prev.onionSkinOpacity,
      }));
    },
    setZoomPan(zoom: number, panX: number, panY: number): void {
      store.setState((prev) => ({
        ...prev,
        zoom: Math.max(0.25, Math.min(8, zoom)),
        panX: Number.isFinite(panX) ? panX : prev.panX,
        panY: Number.isFinite(panY) ? panY : prev.panY,
      }));
    },
    addMask(mask: ImageMaskRegion): void {
      commitChange((cur) => ({
        ...cur,
        masks: [...cur.masks, mask],
      }));
      store.setState((prev) => ({ ...prev, selectedMaskId: mask.id }));
    },
    updateMaskVertex(
      maskId: string,
      vertexIndex: number,
      point: ImageMaskPoint,
    ): void {
      commitChange((cur) => ({
        ...cur,
        masks: cur.masks.map((m) =>
          m.id === maskId ? updateMaskVertexPoint(m, vertexIndex, point) : m,
        ),
      }));
    },
    removeMask(maskId: string): void {
      commitChange((cur) => ({
        ...cur,
        masks: cur.masks.filter((m) => m.id !== maskId),
      }));
      store.setState((prev) => ({
        ...prev,
        selectedMaskId:
          prev.selectedMaskId === maskId ? null : prev.selectedMaskId,
      }));
    },
    selectMask(maskId: string | null): void {
      store.setState((prev) => ({ ...prev, selectedMaskId: maskId }));
    },
    setPreviewBlob(blob: Blob): string | null {
      const gen = previewManager.beginGeneration();
      const url = previewManager.commitUrl(gen.generationId, blob);
      store.setState((prev) => ({ ...prev, previewUrl: url }));
      return url;
    },
    undo,
    redo,
    reset(): void {
      history.reset(initialCommitted);
      syncCommitted(initialCommitted);
    },
    destroy(): void {
      for (const fn of cleanups) {
        fn();
      }
      cleanups.clear();
      previewManager.destroy();
    },
  };
}

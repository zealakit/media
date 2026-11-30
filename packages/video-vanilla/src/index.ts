import {
  MediaError,
  trimVideo,
  type MediaInput,
  type VideoTrimOptions,
  type VideoTrimResult,
} from "@zealakit/media-video";
import {
  createVideoController,
  type VideoController,
} from "@zealakit/media-ui-core";

export type VideoTrimmerOptions = {
  readonly source?: MediaInput | undefined;
  readonly durationMs?: number | undefined;
  readonly trimStartMs?: number | undefined;
  readonly trimEndMs?: number | undefined;
};

export function createVideoTrimmer(
  root: HTMLElement,
  options?: VideoTrimmerOptions,
): {
  readonly controller: VideoController;
  readonly exportTrim: (
    opts?: Partial<VideoTrimOptions>,
  ) => Promise<VideoTrimResult>;
  readonly destroy: () => void;
} {
  const controller = createVideoController({
    durationMs: options?.durationMs,
    trimStartMs: options?.trimStartMs,
    trimEndMs: options?.trimEndMs,
  });
  const cleanups: (() => void)[] = [];
  root.setAttribute("data-slot", "video-root");
  root.setAttribute("role", "region");
  cleanups.push(controller.bindRegion(root));

  const trimmerEl = root.querySelector(
    '[data-slot="video-trimmer"]',
  ) as HTMLElement | null;
  const startHandle = root.querySelector(
    '[data-slot="video-trim-handle"][data-side="start"]',
  ) as HTMLElement | null;
  const endHandle = root.querySelector(
    '[data-slot="video-trim-handle"][data-side="end"]',
  ) as HTMLElement | null;

  const getBounds = () => {
    const r = (trimmerEl ?? root).getBoundingClientRect();
    return { left: r.left, width: r.width > 0 ? r.width : 100 };
  };

  for (const [el, side] of [
    [startHandle, "start"] as const,
    [endHandle, "end"] as const,
  ]) {
    if (el !== null) {
      el.setAttribute("role", "slider");
      el.setAttribute("tabindex", el.getAttribute("tabindex") ?? "0");
      cleanups.push(controller.bindTrimHandle(el, side, getBounds));
    }
  }

  const sync = () => {
    const st = controller.store.getSnapshot();
    root.setAttribute("data-state", st.status);
    const dur = Math.max(1, st.durationMs);
    root.style.setProperty(
      "--media-trim-start",
      `${(st.trimStartMs / dur) * 100}%`,
    );
    root.style.setProperty(
      "--media-trim-end",
      `${(st.trimEndMs / dur) * 100}%`,
    );
    root.style.setProperty(
      "--media-playhead",
      `${(st.currentTimeMs / dur) * 100}%`,
    );
    if (startHandle !== null) {
      startHandle.setAttribute("aria-valuemin", "0");
      startHandle.setAttribute("aria-valuemax", String(st.trimEndMs));
      startHandle.setAttribute("aria-valuenow", String(st.trimStartMs));
    }
    if (endHandle !== null) {
      endHandle.setAttribute("aria-valuemin", String(st.trimStartMs));
      endHandle.setAttribute("aria-valuemax", String(st.durationMs));
      endHandle.setAttribute("aria-valuenow", String(st.trimEndMs));
    }
  };
  sync();
  const unsub = controller.store.subscribe(sync);

  return {
    controller,
    async exportTrim(
      opts?: Partial<VideoTrimOptions>,
    ): Promise<VideoTrimResult> {
      if (options?.source === undefined) {
        throw new MediaError(
          "MD1001_EMPTY_OR_TRUNCATED",
          "video",
          "No video source.",
          true,
        );
      }
      const st = controller.store.getSnapshot();
      return trimVideo(options.source, {
        startMs: st.trimStartMs,
        endMs: st.trimEndMs,
        ...opts,
      });
    },
    destroy(): void {
      unsub();
      for (const fn of cleanups) {
        fn();
      }
      controller.destroy();
    },
  };
}

export {
  attachVideoSegmentTrack,
  type VideoVanillaSegmentTrackOptions,
} from "./video-segment-track.js";

export function attachVideoScrubber(
  el: HTMLElement,
  controller: VideoController,
  getBounds: () => { readonly left: number; readonly width: number },
  stepMs = 100,
): () => void {
  el.setAttribute("role", "slider");
  el.setAttribute("tabindex", el.getAttribute("tabindex") ?? "0");
  el.setAttribute("data-slot", "video-scrubber");
  const unbind = controller.bindScrubber(el, getBounds, stepMs);
  const unsub = controller.store.subscribe((state) => {
    const pct =
      state.durationMs > 0
        ? Math.max(
            0,
            Math.min(100, (state.currentTimeMs / state.durationMs) * 100),
          )
        : 0;
    el.setAttribute("aria-valuemin", "0");
    el.setAttribute("aria-valuemax", String(Math.round(state.durationMs)));
    el.setAttribute("aria-valuenow", String(Math.round(state.currentTimeMs)));
    el.setAttribute(
      "data-dragging",
      state.draggingSide === "scrubber" ? "true" : "false",
    );
    el.style.setProperty("--media-playhead", `${pct}%`);
  });
  return () => {
    unsub();
    unbind();
  };
}

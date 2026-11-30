import {
  MediaError,
  splitAudioForStt,
  type MediaInput,
  type SpeakerHint,
  type SplitForSttOptions,
  type SplitForSttResult,
} from "@zealakit/media-audio";
import {
  createAudioController,
  type AudioController,
} from "@zealakit/media-ui-core";

export type AudioTrimmerOptions = {
  readonly source?: MediaInput | undefined;
  readonly durationMs?: number | undefined;
  readonly trimStartMs?: number | undefined;
  readonly trimEndMs?: number | undefined;
  readonly waveformBarColor?: string | undefined;
};

function drawWaveform(
  canvas: HTMLCanvasElement,
  peaks: { readonly rms: Float32Array } | null,
  color: string,
): void {
  const ctx = canvas.getContext("2d");
  if (ctx === null || peaks === null || peaks.rms.length === 0) return;
  const dpr =
    typeof window !== "undefined"
      ? Math.max(1, window.devicePixelRatio || 1)
      : 1;
  const cssW =
    canvas.clientWidth > 0 ? canvas.clientWidth : canvas.width || 300;
  const cssH =
    canvas.clientHeight > 0 ? canvas.clientHeight : canvas.height || 64;
  if (canvas.width !== Math.round(cssW * dpr))
    canvas.width = Math.round(cssW * dpr);
  if (canvas.height !== Math.round(cssH * dpr))
    canvas.height = Math.round(cssH * dpr);
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = color;
  const barW = Math.max(1, cssW / peaks.rms.length);
  for (let i = 0; i < peaks.rms.length; i += 1) {
    const amp = Math.min(1, Math.max(0, peaks.rms[i] ?? 0));
    const barH = Math.max(2, amp * cssH);
    const y = (cssH - barH) / 2;
    ctx.fillRect(i * barW, y, Math.max(1, barW - 1), barH);
  }
  ctx.restore();
}

export function createAudioTrimmer(
  root: HTMLElement,
  options?: AudioTrimmerOptions,
): {
  readonly controller: AudioController;
  readonly exportSplit: (
    opts?: SplitForSttOptions,
  ) => Promise<SplitForSttResult>;
  readonly destroy: () => void;
} {
  const controller = createAudioController({
    durationMs: options?.durationMs,
    trimStartMs: options?.trimStartMs,
    trimEndMs: options?.trimEndMs,
  });
  const cleanups: (() => void)[] = [];
  root.setAttribute("data-slot", "audio-root");
  root.setAttribute("role", "region");
  cleanups.push(controller.bindRegion(root));

  const waveformEl = root.querySelector(
    '[data-slot="audio-waveform"]',
  ) as HTMLElement | null;
  const canvasEl =
    waveformEl instanceof HTMLCanvasElement
      ? waveformEl
      : (root.querySelector(
          'canvas[data-slot="audio-waveform"]',
        ) as HTMLCanvasElement | null);
  const startHandle = root.querySelector(
    '[data-slot="audio-trim-handle"][data-side="start"]',
  ) as HTMLElement | null;
  const endHandle = root.querySelector(
    '[data-slot="audio-trim-handle"][data-side="end"]',
  ) as HTMLElement | null;

  const getBounds = () => {
    const r = (waveformEl ?? root).getBoundingClientRect();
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

  const barColor = options?.waveformBarColor ?? "currentColor";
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
    if (canvasEl !== null) {
      drawWaveform(canvasEl, st.waveformPeaks, barColor);
    }
  };
  sync();
  const unsub = controller.store.subscribe(sync);

  return {
    controller,
    async exportSplit(opts?: SplitForSttOptions): Promise<SplitForSttResult> {
      if (options?.source === undefined) {
        throw new MediaError(
          "MD1001_EMPTY_OR_TRUNCATED",
          "audio",
          "No audio source.",
          true,
        );
      }
      return splitAudioForStt(options.source, opts);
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

export function attachAudioSpeakerTurns(
  container: HTMLElement,
  hints: readonly SpeakerHint[],
  durationMs: number,
): () => void {
  const dur = Math.max(1, durationMs);
  container.setAttribute("data-slot", "audio-waveform");
  const created: HTMLElement[] = [];
  for (const hint of hints) {
    const el = container.ownerDocument.createElement("div");
    el.setAttribute("data-slot", "audio-speaker-turn");
    el.setAttribute("data-speaker-turn", hint.speakerId);
    el.style.setProperty("position", "absolute");
    el.style.setProperty("left", `${(hint.startMs / dur) * 100}%`);
    el.style.setProperty(
      "width",
      `${Math.max(0, ((hint.endMs - hint.startMs) / dur) * 100)}%`,
    );
    container.appendChild(el);
    created.push(el);
  }
  return () => {
    for (const el of created) {
      el.remove();
    }
  };
}

export function attachAudioPlayhead(
  el: HTMLElement,
  controller: AudioController,
  getBounds: () => { readonly left: number; readonly width: number },
  stepMs = 100,
): () => void {
  el.setAttribute("role", "slider");
  el.setAttribute("tabindex", el.getAttribute("tabindex") ?? "0");
  el.setAttribute("data-slot", "audio-playhead");
  const unbind = controller.bindPlayhead(el, getBounds, stepMs);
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
      state.draggingSide === "playhead" ? "true" : "false",
    );
    el.style.setProperty("--media-playhead", `${pct}%`);
  });
  return () => {
    unsub();
    unbind();
  };
}

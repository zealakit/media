import type { VideoTimeSegment } from "@zealakit/media-video";

export type VideoVanillaSegmentTrackOptions = {
  readonly segments: readonly (VideoTimeSegment & {
    readonly kept?: boolean | undefined;
  })[];
  readonly durationMs: number;
};

export function attachVideoSegmentTrack(
  container: HTMLElement,
  options: VideoVanillaSegmentTrackOptions,
): () => void {
  const dur = Math.max(1, options.durationMs);
  container.setAttribute("data-slot", "video-segment-track");
  container.setAttribute("data-segment-count", String(options.segments.length));
  const created: HTMLElement[] = [];
  for (const seg of options.segments) {
    const el = container.ownerDocument.createElement("div");
    el.setAttribute("data-slot", "video-segment-item");
    el.setAttribute("data-segment-kept", String(seg.kept ?? true));
    const leftPct = (seg.startMs / dur) * 100;
    const widthPct = Math.max(0, ((seg.endMs - seg.startMs) / dur) * 100);
    el.style.setProperty("position", "absolute");
    el.style.setProperty("left", `${leftPct}%`);
    el.style.setProperty("width", `${widthPct}%`);
    container.appendChild(el);
    created.push(el);
  }
  return () => {
    for (const el of created) {
      el.remove();
    }
  };
}

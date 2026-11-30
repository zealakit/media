"use client";

import type { HTMLAttributes, ReactNode } from "react";
import type { VideoTimeSegment } from "@zealakit/media-video";

import { Slot } from "./as-child.js";

export type VideoSegmentItem = VideoTimeSegment & {
  readonly kept?: boolean | undefined;
};

export type VideoSegmentTrackProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly segments: readonly VideoSegmentItem[];
  readonly durationMs: number;
  readonly children?: ReactNode | undefined;
};

export function VideoSegmentTrack({
  asChild,
  segments,
  durationMs,
  children,
  ...rest
}: VideoSegmentTrackProps) {
  const dur = Math.max(1, durationMs);
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      data-slot="video-segment-track"
      data-segment-count={segments.length}
    >
      {children ??
        segments.map((seg) => {
          const leftPct = (seg.startMs / dur) * 100;
          const widthPct = Math.max(0, ((seg.endMs - seg.startMs) / dur) * 100);
          return (
            <div
              key={`${seg.startMs}-${seg.endMs}-${String(seg.kept ?? true)}`}
              data-slot="video-segment-item"
              data-segment-kept={String(seg.kept ?? true)}
              style={{
                position: "absolute",
                left: `${leftPct}%`,
                width: `${widthPct}%`,
              }}
            />
          );
        })}
    </Slot>
  );
}

"use client";

import { createContext, useContext } from "react";
import { MediaError } from "@zealakit/media-video";
import type { VideoController } from "@zealakit/media-ui-core";

export type VideoContextValue = {
  readonly controller: VideoController;
  readonly getTrimmerElement: () => HTMLElement | null;
};

export const VideoContext = createContext<VideoContextValue | null>(null);

export function useVideoContext(): VideoContextValue {
  const ctx = useContext(VideoContext);
  if (ctx === null) {
    throw new MediaError(
      "MD5001_MISSING_CONTEXT",
      "ui",
      "Video primitives must be rendered inside <VideoRoot>.",
      false,
    );
  }
  return ctx;
}

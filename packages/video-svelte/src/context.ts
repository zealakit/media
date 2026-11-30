import { getContext, setContext } from "svelte";
import { MediaError } from "@zealakit/media-video";
import type { VideoController } from "@zealakit/media-ui-core";

export type VideoSvelteContext = {
  readonly controller: VideoController;
  readonly getTrimmerElement: () => HTMLElement | null;
};

const CTX_KEY = Symbol("zealakit-media-video-svelte");

export function setVideoContext(ctx: VideoSvelteContext): void {
  setContext(CTX_KEY, ctx);
}

export function getVideoContext(): VideoSvelteContext {
  const ctx = getContext<VideoSvelteContext | undefined>(CTX_KEY);
  if (ctx === undefined) {
    throw new MediaError(
      "MD5001_MISSING_CONTEXT",
      "ui",
      "Video primitives must be rendered inside VideoRoot.",
      false,
    );
  }
  return ctx;
}

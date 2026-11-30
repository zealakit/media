import { getContext, setContext } from "svelte";
import { MediaError } from "@zealakit/media-image";
import type { ImageController } from "@zealakit/media-ui-core";

export type ImageSvelteContext = {
  readonly controller: ImageController;
  readonly getRootElement: () => HTMLElement | null;
};

const CTX_KEY = Symbol("zealakit-media-image-svelte");

export function setImageContext(ctx: ImageSvelteContext): void {
  setContext(CTX_KEY, ctx);
}

export function getImageContext(): ImageSvelteContext {
  const ctx = getContext<ImageSvelteContext | undefined>(CTX_KEY);
  if (ctx === undefined) {
    throw new MediaError(
      "MD5001_MISSING_CONTEXT",
      "ui",
      "Image primitives must be rendered inside ImageRoot.",
      false,
    );
  }
  return ctx;
}

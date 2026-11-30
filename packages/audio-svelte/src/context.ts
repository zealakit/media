import { getContext, setContext } from "svelte";
import { MediaError } from "@zealakit/media-audio";
import type { AudioController } from "@zealakit/media-ui-core";

export type AudioSvelteContext = {
  readonly controller: AudioController;
  readonly getWaveformElement: () => HTMLElement | null;
};

const CTX_KEY = Symbol("zealakit-media-audio-svelte");

export function setAudioContext(ctx: AudioSvelteContext): void {
  setContext(CTX_KEY, ctx);
}

export function getAudioContext(): AudioSvelteContext {
  const ctx = getContext<AudioSvelteContext | undefined>(CTX_KEY);
  if (ctx === undefined) {
    throw new MediaError(
      "MD5001_MISSING_CONTEXT",
      "ui",
      "Audio primitives must be rendered inside AudioRoot.",
      false,
    );
  }
  return ctx;
}

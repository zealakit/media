"use client";

import { createContext, useContext } from "react";
import { MediaError } from "@zealakit/media-audio";
import type { AudioController } from "@zealakit/media-ui-core";

export type AudioContextValue = {
  readonly controller: AudioController;
  readonly getWaveformElement: () => HTMLElement | null;
};

export const AudioContext = createContext<AudioContextValue | null>(null);

export function useAudioContext(): AudioContextValue {
  const ctx = useContext(AudioContext);
  if (ctx === null) {
    throw new MediaError(
      "MD5001_MISSING_CONTEXT",
      "ui",
      "Audio primitives must be rendered inside <AudioRoot>.",
      false,
    );
  }
  return ctx;
}

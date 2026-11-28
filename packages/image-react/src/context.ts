"use client";

import { createContext, useContext } from "react";
import { MediaError } from "@zealakit/media-image";
import type { ImageController } from "@zealakit/media-ui-core";

export type ImageContextValue = {
  readonly controller: ImageController;
  readonly getRootElement: () => HTMLElement | null;
};

export const ImageContext = createContext<ImageContextValue | null>(null);

export function useImageContext(): ImageContextValue {
  const ctx = useContext(ImageContext);
  if (ctx === null) {
    throw new MediaError(
      "MD5001_MISSING_CONTEXT",
      "ui",
      "Image primitives must be rendered inside <ImageRoot>.",
      false,
    );
  }
  return ctx;
}

"use client";
// oxlint-disable jsx-a11y/prefer-tag-over-role

import type { HTMLAttributes, ReactNode } from "react";
import type { ImageMaskRegion } from "@zealakit/media-ui-core";

import { Slot } from "./as-child.js";
import { useImageState } from "./primitives.js";

export type ImageMaskOverlayProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly masks?: readonly ImageMaskRegion[] | undefined;
  readonly children?: ReactNode | undefined;
};

export function ImageMaskOverlay({
  asChild,
  masks,
  children,
  ...rest
}: ImageMaskOverlayProps) {
  const state = useImageState();
  const list = masks ?? state.masks;
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      role="group"
      data-slot="image-mask-overlay"
      data-mask-count={list.length}
      data-compare-mode={state.compareMode}
      style={{
        ...rest.style,
        ["--media-zoom" as string]: String(state.zoom),
        ["--media-pan-x" as string]: `${state.panX}px`,
        ["--media-pan-y" as string]: `${state.panY}px`,
      }}
    >
      {children ??
        list.map((mask) => (
          <div
            key={mask.id}
            data-slot="image-mask-region"
            data-shape={mask.shape}
            data-mode={mask.mode}
            data-selected={state.selectedMaskId === mask.id ? "true" : "false"}
          />
        ))}
    </Slot>
  );
}

export type ImageMaskVertexProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly maskId: string;
  readonly vertexIndex: number;
  readonly x: number;
  readonly y: number;
  readonly children?: ReactNode | undefined;
};

export function ImageMaskVertex({
  asChild,
  maskId,
  vertexIndex,
  x,
  y,
  children,
  ...rest
}: ImageMaskVertexProps) {
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      role="slider"
      tabIndex={0}
      aria-label={`Mask ${maskId} vertex ${vertexIndex + 1}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(x * 100)}
      data-slot="image-mask-vertex"
      data-mask-id={maskId}
      data-vertex-index={vertexIndex}
      style={{
        ...rest.style,
        left: `${x * 100}%`,
        top: `${y * 100}%`,
      }}
    >
      {children}
    </Slot>
  );
}

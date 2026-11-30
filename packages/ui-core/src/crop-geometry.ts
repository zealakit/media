export type NormalizedRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type CropHandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export function clampNormalizedRect(
  rect: NormalizedRect,
  minSize = 0.02,
): NormalizedRect {
  const width = Math.min(1, Math.max(minSize, rect.width));
  const height = Math.min(1, Math.max(minSize, rect.height));
  const x = Math.min(1 - width, Math.max(0, rect.x));
  const y = Math.min(1 - height, Math.max(0, rect.y));
  return { x, y, width, height };
}

export function rotateRect90Cw(r: NormalizedRect): NormalizedRect {
  return clampNormalizedRect({
    x: 1 - r.y - r.height,
    y: r.x,
    width: r.height,
    height: r.width,
  });
}

export function rotateRect90Ccw(r: NormalizedRect): NormalizedRect {
  return clampNormalizedRect({
    x: r.y,
    y: 1 - r.x - r.width,
    width: r.height,
    height: r.width,
  });
}

export function applyHandleDrag(
  start: NormalizedRect,
  handle: CropHandleId,
  dx: number,
  dy: number,
  aspectRatio: number | null,
  minSize = 0.02,
): NormalizedRect {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;

  if (handle.includes("w")) {
    left = Math.min(right - minSize, Math.max(0, start.x + dx));
  }
  if (handle.includes("e")) {
    right = Math.max(left + minSize, Math.min(1, start.x + start.width + dx));
  }
  if (handle.includes("n")) {
    top = Math.min(bottom - minSize, Math.max(0, start.y + dy));
  }
  if (handle.includes("s")) {
    bottom = Math.max(top + minSize, Math.min(1, start.y + start.height + dy));
  }

  let width = right - left;
  let height = bottom - top;

  if (aspectRatio !== null && aspectRatio > 0) {
    if (handle === "n" || handle === "s") {
      width = height * aspectRatio;
    } else {
      height = width / aspectRatio;
    }

    if (left + width > 1) {
      width = 1 - left;
      height = width / aspectRatio;
    }
    if (top + height > 1) {
      height = 1 - top;
      width = height * aspectRatio;
    }
    if (width < minSize) {
      width = minSize;
      height = width / aspectRatio;
    }
    if (height < minSize) {
      height = minSize;
      width = height * aspectRatio;
    }
  }

  return {
    x: Math.min(1 - width, Math.max(0, left)),
    y: Math.min(1 - height, Math.max(0, top)),
    width,
    height,
  };
}

export function pointerXToNormalized(
  clientX: number,
  bounds: { readonly left: number; readonly width: number },
  isRtl: boolean,
): number {
  if (bounds.width <= 0) {
    return 0;
  }
  const raw = Math.min(1, Math.max(0, (clientX - bounds.left) / bounds.width));
  return isRtl ? 1 - raw : raw;
}

export type ImageMaskShape = "rect" | "polygon" | "ellipse";

export type ImageMaskPoint = {
  readonly x: number;
  readonly y: number;
};

export type ImageMaskRegion = {
  readonly id: string;
  readonly shape: ImageMaskShape;
  readonly mode: "pixelate" | "blur" | "solid";
  readonly points: readonly ImageMaskPoint[];
};

export type ImageCompareMode = "split" | "side-by-side" | "onion-skin";

export function clampNormalizedPoint(pt: ImageMaskPoint): ImageMaskPoint {
  return {
    x: Math.max(0, Math.min(1, Number.isFinite(pt.x) ? pt.x : 0)),
    y: Math.max(0, Math.min(1, Number.isFinite(pt.y) ? pt.y : 0)),
  };
}

export function updateMaskVertexPoint(
  mask: ImageMaskRegion,
  vertexIndex: number,
  nextPoint: ImageMaskPoint,
): ImageMaskRegion {
  if (vertexIndex < 0 || vertexIndex >= mask.points.length) {
    return mask;
  }
  const clamped = clampNormalizedPoint(nextPoint);
  const nextPoints = mask.points.map((pt, idx) =>
    idx === vertexIndex ? clamped : pt,
  );
  return {
    ...mask,
    points: nextPoints,
  };
}

export function computeMaskBounds(mask: ImageMaskRegion): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
} {
  if (mask.points.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const p of mask.points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

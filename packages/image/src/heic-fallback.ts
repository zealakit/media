import { MediaError, type MediaSafetyLimits } from "./types.js";

const DEFAULT_MAX_INPUT_BYTES = 104_857_600;
const DEFAULT_MAX_DIM = 16_384;
const DEFAULT_MAX_PIXELS = 100_000_000;

export async function tryBrowserHeicToPng(
  bytes: Uint8Array,
  limits?: MediaSafetyLimits,
): Promise<Uint8Array> {
  const maxInputBytes = limits?.maxInputBytes ?? DEFAULT_MAX_INPUT_BYTES;
  if (bytes.byteLength > maxInputBytes) {
    throw new MediaError(
      "MD1003_INPUT_TOO_LARGE",
      "runtime",
      `Input byteLength ${bytes.byteLength} exceeds limit ${maxInputBytes}.`,
      false,
      { byteLength: bytes.byteLength, maxBytes: maxInputBytes },
    );
  }
  const maxDim = limits?.maxDimension ?? DEFAULT_MAX_DIM;
  const maxPixels = limits?.maxPixels ?? DEFAULT_MAX_PIXELS;

  const g = globalThis as {
    readonly createImageBitmap?: (blob: Blob) => Promise<{
      readonly width: number;
      readonly height: number;
      readonly close: () => void;
    }>;
    readonly OffscreenCanvas?: new (
      width: number,
      height: number,
    ) => {
      getContext: (type: "2d") => {
        drawImage: (img: unknown, dx: number, dy: number) => void;
      } | null;
      convertToBlob: (opts: { readonly type: string }) => Promise<Blob>;
    };
  };

  if (
    typeof g.createImageBitmap !== "function" ||
    typeof g.OffscreenCanvas !== "function"
  ) {
    throw new MediaError(
      "MD2003_HEIC_UNSUPPORTED",
      "image",
      "HEIC/HEIF decode fallback requires browser createImageBitmap and OffscreenCanvas.",
      true,
    );
  }

  const owned = new Uint8Array(bytes.byteLength);
  owned.set(bytes.subarray(0, bytes.byteLength));
  const bitmap = await g.createImageBitmap(
    new Blob([owned.buffer], { type: "image/heic" }),
  );
  try {
    if (
      bitmap.width <= 0 ||
      bitmap.height <= 0 ||
      bitmap.width > maxDim ||
      bitmap.height > maxDim ||
      bitmap.width * bitmap.height > maxPixels
    ) {
      throw new MediaError(
        "MD2001_DIMENSIONS_EXCEEDED",
        "image",
        `HEIC dimensions ${bitmap.width}x${bitmap.height} exceed safety caps.`,
        false,
        {
          width: bitmap.width,
          height: bitmap.height,
          maxDimension: maxDim,
          maxPixels,
        },
      );
    }
    const canvas = new g.OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new MediaError(
        "MD2003_HEIC_UNSUPPORTED",
        "image",
        "Unable to acquire 2D OffscreenCanvas context for HEIC decode.",
        true,
      );
    }
    ctx.drawImage(bitmap, 0, 0);
    const pngBlob = await canvas.convertToBlob({ type: "image/png" });
    return new Uint8Array(await pngBlob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

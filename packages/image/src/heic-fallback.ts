import { MediaError } from "./types.js";

export async function tryBrowserHeicToPng(
  bytes: Uint8Array,
): Promise<Uint8Array> {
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

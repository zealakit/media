import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

const WASM_MAP = new Map<string, string>([
  [
    "image",
    path.resolve(
      process.cwd(),
      "../../packages/image/wasm/media_image_wasm.wasm",
    ),
  ],
  [
    "image-svg",
    path.resolve(
      process.cwd(),
      "../../packages/image/wasm/media_image_svg_wasm.wasm",
    ),
  ],
  [
    "video",
    path.resolve(
      process.cwd(),
      "../../packages/video/wasm/media_video_wasm.wasm",
    ),
  ],
  [
    "audio",
    path.resolve(
      process.cwd(),
      "../../packages/audio/wasm/media_audio_wasm.wasm",
    ),
  ],
]);

const wasmCache = new Map<string, Uint8Array<ArrayBuffer>>();

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const name = searchParams.get("name") ?? "";
  const filePath = WASM_MAP.get(name);
  if (!filePath) {
    return NextResponse.json({ error: "Unknown wasm target" }, { status: 404 });
  }
  let bytes = wasmCache.get(name);
  if (!bytes) {
    bytes = await readFile(filePath);
    wasmCache.set(name, bytes);
  }
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/wasm",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

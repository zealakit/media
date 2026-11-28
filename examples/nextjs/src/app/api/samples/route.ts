import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

export const runtime = "nodejs";

const SAMPLES: Readonly<
  Record<string, { readonly file: string; readonly mime: string }>
> = {
  video: { file: "sample_video.mp4", mime: "video/mp4" },
  audio: { file: "sample_audio.mp4", mime: "audio/mp4" },
};

export async function GET(request: Request): Promise<Response> {
  const key = new URL(request.url).searchParams.get("name") ?? "video";
  const entry = SAMPLES[key];
  if (!entry) {
    return new Response("Unknown sample", { status: 404 });
  }
  const filePath = path.resolve(process.cwd(), "../../../_sample", entry.file);
  if (!existsSync(filePath)) {
    return new Response("Sample missing", { status: 404 });
  }
  const total = statSync(filePath).size;
  const range = request.headers.get("range");
  if (range) {
    const m = /^bytes=(\d+)-(\d*)$/.exec(range);
    if (m) {
      const start = Number(m[1]);
      const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
      if (start >= 0 && start <= end && end < total) {
        const stream = Readable.toWeb(
          createReadStream(filePath, { start, end }),
        ) as ReadableStream;
        return new Response(stream, {
          status: 206,
          headers: {
            "Content-Type": entry.mime,
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Content-Length": String(end - start + 1),
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
          },
        });
      }
    }
  }
  const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": entry.mime,
      "Content-Length": String(total),
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    },
  });
}

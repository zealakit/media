import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import type { Plugin, ViteDevServer } from "vite";

const SAMPLES: Readonly<
  Record<string, { readonly file: string; readonly mime: string }>
> = {
  "/__samples/sample-video.mp4": {
    file: "sample_video.mp4",
    mime: "video/mp4",
  },
  "/__samples/sample-audio.mp4": {
    file: "sample_audio.mp4",
    mime: "audio/mp4",
  },
};

function resolveSampleDir(configRoot: string): string {
  return path.resolve(configRoot, "../../../_sample");
}

function attachSampleRoutes(server: ViteDevServer, sampleDir: string): void {
  server.middlewares.use((req, res, next) => {
    const reqPath = (req.url ?? "").split("?")[0] ?? "";
    const entry = SAMPLES[reqPath];
    if (!entry) {
      next();
      return;
    }
    const filePath = path.join(sampleDir, entry.file);
    if (!existsSync(filePath)) {
      res.statusCode = 404;
      res.end("Sample file not found");
      return;
    }
    const stat = statSync(filePath);
    const total = stat.size;
    const range = req.headers.range;
    res.setHeader("Content-Type", entry.mime);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "no-store");

    if (range) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
        if (start >= 0 && start <= end && end < total) {
          res.statusCode = 206;
          res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
          res.setHeader("Content-Length", String(end - start + 1));
          createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.statusCode = 200;
    res.setHeader("Content-Length", String(total));
    createReadStream(filePath).pipe(res);
  });
}

export function mediaSamplePlugin(): Plugin {
  let sampleDir = "";
  return {
    name: "zealakit-media-samples",
    config(userConfig) {
      const root = userConfig.root ?? process.cwd();
      sampleDir = resolveSampleDir(root);
      return {
        optimizeDeps: {
          exclude: [
            "@zealakit/media-image",
            "@zealakit/media-video",
            "@zealakit/media-audio",
          ],
        },
        server: {
          fs: {
            allow: [path.resolve(root, "../.."), sampleDir],
          },
        },
      };
    },
    configureServer(server) {
      attachSampleRoutes(
        server,
        sampleDir || resolveSampleDir(server.config.root),
      );
    },
    configurePreviewServer(server) {
      attachSampleRoutes(
        server as unknown as ViteDevServer,
        sampleDir || resolveSampleDir(server.config.root),
      );
    },
  };
}

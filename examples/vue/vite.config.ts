import { defineConfig } from "vite";
import { mediaSamplePlugin } from "../shared/sample-server-plugin.js";

export default defineConfig({
  plugins: [mediaSamplePlugin()],
  optimizeDeps: {
    exclude: [
      "@zealakit/media-image",
      "@zealakit/media-video",
      "@zealakit/media-audio",
      "@zealakit/media-image-vue",
      "@zealakit/media-video-vue",
      "@zealakit/media-audio-vue",
    ],
  },
  server: { port: 5192 },
});

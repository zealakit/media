import { defineConfig } from "vite";
import { mediaSamplePlugin } from "../shared/sample-server-plugin.js";

export default defineConfig({
  plugins: [mediaSamplePlugin()],
  optimizeDeps: {
    exclude: [
      "@zealakit/media-image",
      "@zealakit/media-video",
      "@zealakit/media-audio",
      "@zealakit/media-image-vanilla",
      "@zealakit/media-video-vanilla",
      "@zealakit/media-audio-vanilla",
    ],
  },
  server: { port: 5190 },
});

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { mediaSamplePlugin } from "../shared/sample-server-plugin.js";

export default defineConfig({
  plugins: [react(), mediaSamplePlugin()],
  optimizeDeps: {
    exclude: [
      "@zealakit/media-image",
      "@zealakit/media-video",
      "@zealakit/media-audio",
      "@zealakit/media-image-react",
      "@zealakit/media-video-react",
      "@zealakit/media-audio-react",
    ],
  },
  server: { port: 5191 },
});

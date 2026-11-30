import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";
import { mediaSamplePlugin } from "../shared/sample-server-plugin.js";

export default defineConfig({
  plugins: [svelte(), mediaSamplePlugin()],
  optimizeDeps: {
    exclude: [
      "@zealakit/media-image",
      "@zealakit/media-video",
      "@zealakit/media-audio",
      "@zealakit/media-image-svelte",
      "@zealakit/media-video-svelte",
      "@zealakit/media-audio-svelte",
    ],
  },
  server: { port: 5193 },
});

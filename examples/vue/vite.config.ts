import { defineConfig } from "vite";
import { mediaSamplePlugin } from "../shared/sample-server-plugin.js";

export default defineConfig({
  plugins: [mediaSamplePlugin()],
  server: { port: 5192 },
});

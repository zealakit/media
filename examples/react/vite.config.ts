import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { mediaSamplePlugin } from "../shared/sample-server-plugin.js";

export default defineConfig({
  plugins: [react(), mediaSamplePlugin()],
  server: { port: 5191 },
});

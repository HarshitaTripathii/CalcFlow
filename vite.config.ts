import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: "./",
  build: {
    target: "es2022",
    // Keep deterministic E2E assets away from the deployable production bundle.
    outDir: mode === "e2e" ? "dist-e2e" : "dist",
    // mathjs is intentionally bundled for strict, client-side evaluation.
    chunkSizeWarningLimit: 1100,
  },
  server: {
    port: 5173,
  },
}));

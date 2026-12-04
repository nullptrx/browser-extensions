import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/** The content script: one self-contained file, added to the build made by vite.config.mts. */
const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: __dirname,
  // Tailwind comes from the Vite plugin; don't look for a PostCSS config.
  css: { postcss: { plugins: [] } },
  publicDir: false,
  build: {
    outDir: "dist",
    emptyOutDir: false,
    target: "chrome116",
    lib: { entry: resolve(__dirname, "src/content/detect.ts"), formats: ["iife"], name: "content", fileName: () => "content.js" },
  },
});

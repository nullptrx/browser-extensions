import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/**
 * The extension's pages (popup, the tool app, the JSON page viewer) and its service worker.
 * The content script is built separately by vite.content.config.mts: it has to be one file with no imports.
 * Build both with `npm run toolbelt:build`; the unpacked extension is toolbelt/dist.
 */
const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: __dirname,
  // Tailwind comes from the Vite plugin; don't look for a PostCSS config.
  css: { postcss: { plugins: [] } },
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "chrome116",
    // The obfuscator and the minifiers are large and only loaded when their tool is used.
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        app: resolve(__dirname, "app.html"),
        popup: resolve(__dirname, "popup.html"),
        viewer: resolve(__dirname, "viewer.html"),
        background: resolve(__dirname, "src/background.ts"),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js"),
      },
    },
  },
});

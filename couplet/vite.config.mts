import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { cpSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/**
 * The translation extension: its popup, options page, documents page and service worker.
 * Build with `npm run couplet:build`; the unpacked extension is couplet/dist.
 */
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * pdf.js loads its worker and, for CJK text, its CMaps at run time. They're copied into public/pdfjs (not in
 * the repository) before each dev or build run, so the documents page serves them from the extension.
 */
function pdfjsAssets() {
  return {
    name: "pdfjs-assets",
    buildStart() {
      const src = resolve(__dirname, "../node_modules/pdfjs-dist");
      const out = resolve(__dirname, "public/pdfjs");
      if (existsSync(resolve(out, "pdf.worker.min.mjs"))) return;
      cpSync(resolve(src, "legacy/build/pdf.worker.min.mjs"), resolve(out, "pdf.worker.min.mjs"));
      for (const dir of ["cmaps", "standard_fonts"]) cpSync(resolve(src, dir), resolve(out, dir), { recursive: true });
    },
  };
}

export default defineConfig({
  root: __dirname,
  // Tailwind comes from the Vite plugin; don't look for a PostCSS config.
  css: { postcss: { plugins: [] } },
  base: "./",
  plugins: [pdfjsAssets(), react(), tailwindcss()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "chrome116",
    rollupOptions: {
      input: {
        popup: resolve(__dirname, "popup.html"),
        options: resolve(__dirname, "options.html"),
        docs: resolve(__dirname, "docs.html"),
        background: resolve(__dirname, "src/background.ts"),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js"),
      },
    },
  },
});

import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const offlinePlugin: Plugin = {
  name: "offline-render-preview",
  transformIndexHtml(html: string) {
    return html.replace(/<link\b[^>]*https:\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>/g, "");
  },
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "render-preview.marker", source: "offline-read-only-v1" });
  },
};

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === "render-preview" ? [offlinePlugin] : [])],
  resolve: {
    alias: mode === "render-preview" ? [
      { find: /^\.\/firebase\.ts$/, replacement: fileURLToPath(new URL("./src/preview/firebase.ts", import.meta.url)) },
      { find: /^\.\/lib\/store\.ts$/, replacement: fileURLToPath(new URL("./src/preview/store.ts", import.meta.url)) },
    ] : [],
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
}));

import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import { resolve } from "path";

export default defineConfig({
  root: "dev",
  plugins: [solid()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    lib: {
      entry: {
        index: resolve(import.meta.dirname, "src/index.ts"),
        solid: resolve(import.meta.dirname, "src/solid/index.ts"),
      },
      formats: ["es"],
    },
    rollupOptions: {
      external: ["solid-js", "@solidjs/web"],
    },
  },
});

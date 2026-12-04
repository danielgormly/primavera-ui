import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  root: "dev",
  plugins: [],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    lib: {
      entry: {
        index: resolve(import.meta.dirname, "src/index.ts"),
      },
      formats: ["es"],
    },
    rollupOptions: {
      external: ["@flatten-js/interval-tree"],
    },
  },
});

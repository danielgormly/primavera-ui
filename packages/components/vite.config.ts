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
        otp: resolve(import.meta.dirname, "src/otp/index.ts"),
        dnd: resolve(import.meta.dirname, "src/dnd/index.ts"),
        "dnd-solid": resolve(import.meta.dirname, "src/dnd/solid/index.ts"),
        cal: resolve(import.meta.dirname, "src/cal/index.ts"),
      },
      formats: ["es"],
    },
    rollupOptions: {
      external: ["@flatten-js/interval-tree", "solid-js", "@solidjs/web"],
    },
  },
});

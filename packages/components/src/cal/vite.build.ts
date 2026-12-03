import { defineConfig } from "vite";
import dts from "unplugin-dts/vite";
import solid from "@solidjs/vite-plugin";

export default defineConfig({
  base: "./",
  plugins: [
    solid(),
    dts({ tsconfigPath: "./tsconfig.app.json", bundleTypes: true }),
  ],
  css: {
    modules: {
      // Add namespace to all generated CSS class names
      generateScopedName: "solid-tree-[name]__[local]__[hash:base64:5]",
    },
  },
  build: {
    lib: {
      entry: "src/index.ts",
      formats: ["es"],
    },
    rollupOptions: {
      external: ["solid-js", "@solidjs/web"],
      output: {
        manualChunks(id) {
          // Optional: Customize chunk splitting
          if (id.includes("worker")) {
            return "worker";
          }
        },
      },
    },
  },
});

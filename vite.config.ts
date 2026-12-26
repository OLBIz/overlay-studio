import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  base: "./",
  plugins: [react(), tailwind()],
  build: {
    outDir: "dist/ui",
    rollupOptions: { input: { index: "index.html", overlay: "overlay.html" } },
  },
  test: {
    exclude: ["node_modules/**", "release/**", "dist/**", "coverage/**"],
    include: ["tests/*.test.ts"],
    coverage: {
      include: [
        "server/**/*.ts",
        "creator/**/*.ts",
        "providers/**/*.ts",
        "shared/**/*.ts",
        "desktop/store.ts",
        "desktop/countdown.ts",
        "desktop/timers.ts",
        "desktop/obs.ts",
        "widgets/schema.ts",
      ],
    },
  },
});

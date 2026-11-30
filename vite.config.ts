import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative base so the build works from any static host or sub-folder (itch.io, GitHub Pages).
  base: "./",
  build: {
    target: "es2020",
    assetsDir: "bundle", // public/assets holds the game art
    chunkSizeWarningLimit: 1600, // Phaser alone is ~1.2 MB before gzip
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});

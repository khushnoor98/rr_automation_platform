import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

export default mergeConfig(viteConfig, defineConfig({
  test: {
    globals: true,
    // node: pure function tests — no DOM needed, faster than jsdom
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
}));

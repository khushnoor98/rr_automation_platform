import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    env: {
      NODE_ENV: "test",
      JWT_SECRET: "vitest-secret-do-not-use-outside-of-tests-xxxx",
    },
  },
});

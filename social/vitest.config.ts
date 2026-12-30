import { defineConfig } from "vitest/config";
import path from "node:path";

// Run with:  npm run test:social
export default defineConfig({
  root: path.resolve(__dirname, ".."),
  test: {
    environment: "node",
    include: ["social/tests/**/*.test.ts"],
    // Database tests share one test database, so run files one at a time.
    fileParallelism: false,
    testTimeout: 30000,
    globalSetup: ["social/tests/global-setup.ts"],
    setupFiles: ["social/tests/setup.ts"],
  },
  resolve: { alias: { "@": path.resolve(__dirname, "..") } },
});

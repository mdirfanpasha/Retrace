import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    fileParallelism: false,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
    exclude: ["tests/e2e/**", "node_modules/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: [
        "src/agents/**/*.ts",
        "src/lib/matching/**/*.ts",
        "src/lib/agents/**/*.ts",
        "src/lib/server/api-helpers.ts",
        "src/lib/server/auth.ts",
        "src/lib/server/rate-limit.ts",
        "src/lib/validation/**/*.ts",
        "src/lib/maps/location-intelligence.ts",
      ],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});

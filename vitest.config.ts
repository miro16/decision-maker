import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Plain config for pure-logic unit tests: no Astro or Cloudflare adapter is loaded.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
  },
});

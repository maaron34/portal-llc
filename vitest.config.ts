import { defineConfig } from "vitest/config";

// Server-side tests (netlify/lib) plus the plain-data and helper tests in src. One worker: the Mac that runs these has
// 16 GB and the gate tests decode a few dozen photos.
export default defineConfig({
  test: {
    include: ["netlify/**/*.test.ts", "src/**/*.test.ts"],
    environment: "node",
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
  },
});

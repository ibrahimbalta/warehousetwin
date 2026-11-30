/**
 * Playwright E2E configuration for WAREHOUSE TWIN AI.
 * Run with: pnpm dlx playwright test (after starting backend on :8000 and frontend on :3000)
 */
const config = {
  testDir: "./e2e",
  timeout: 30_000,
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:3000",
    trace: "on-first-retry",
  },
};

export default config;

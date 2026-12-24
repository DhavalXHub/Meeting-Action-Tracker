import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:3112";

// Runs the local demo with the rule-based parser: no account, database or AI key is used.
export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  use: { baseURL: url, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: {
    command: "npx next dev -p 3112",
    url,
    timeout: 60_000,
    env: { NEXT_PUBLIC_LOCAL_DEMO: "1", GEMINI_API_KEY: "" },
  },
});

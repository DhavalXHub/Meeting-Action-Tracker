import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:3112";

// Tests the production build, because only it sends the real security policy.
// They use the demo and a made-up account service, so no account, database or AI key is needed.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { baseURL: url, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: {
    command: "npm run build && npx next start -p 3112",
    url,
    timeout: 180_000,
    env: { NEXT_PUBLIC_SUPABASE_URL: "https://db.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test", GEMINI_API_KEY: "" },
  },
});

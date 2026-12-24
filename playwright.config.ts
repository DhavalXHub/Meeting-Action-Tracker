import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:3112";
const database = "http://localhost:3113";

// Tests the production build, because only it sends the real security policy. The account service and
// database are a local stand-in that runs the real migrations, so no account, network or AI key is needed.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { baseURL: url, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], launchOptions: { firefoxUserPrefs: { "media.navigator.streams.fake": true, "media.navigator.permission.disabled": true } } } },
    // Recording a trace makes this browser stall for seconds at a time on Windows.
    { name: "webkit", use: { ...devices["Desktop Safari"], trace: "off" } },
  ],
  webServer: [
    { command: "npx tsx e2e/supabase-server.ts", url: `${database}/auth/v1/settings`, reuseExistingServer: !process.env.CI },
    {
      command: "npm run build && npx next start -p 3112",
      url,
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
      env: { NEXT_PUBLIC_SUPABASE_URL: database, NEXT_PUBLIC_SUPABASE_ANON_KEY: "test", GEMINI_API_KEY: "", GROQ_API_KEY: "test", GROQ_URL: `${database}/groq` },
    },
  ],
});

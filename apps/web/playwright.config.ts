import { defineConfig, devices } from "@playwright/test";
const port = Number(process.env.PLAYWRIGHT_PORT ?? 5173);
export default defineConfig({
  testDir: "./e2e",
  // Landing tests intercept all requests and use the committed static files.
  webServer:
    process.env.LANDING_ONLY === "1"
      ? undefined
      : {
          command: "pnpm dev --host 127.0.0.1",
          url: `http://127.0.0.1:${port}`,
          env: { PORT: String(port) },
          reuseExistingServer: true,
        },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["iPhone 13"] } },
  ],
});

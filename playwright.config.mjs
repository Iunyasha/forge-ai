import { defineConfig } from "@playwright/test";

const host = "127.0.0.1";
const port = "4187";
const baseURL = `http://${host}:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "./outputs/playwright",
  forbidOnly: !!process.env.CI,
  expect: { timeout: 10000 },
  use: {
    baseURL,
    browserName: "chromium",
    channel: process.env.PLAYWRIGHT_CHANNEL,
    // Exercise the browser's normal scheduling for sandboxed inspection frames.
    launchOptions: {
      ignoreDefaultArgs: [
        "--disable-background-timer-throttling",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
      ],
    },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node dist/portable/server.mjs",
    url: baseURL,
    env: {
      PORT: port,
      BIND_HOST: host,
      PUBLIC_ORIGIN: baseURL,
      GLM_API_KEY: "playwright-placeholder",
    },
    reuseExistingServer: false,
  },
});

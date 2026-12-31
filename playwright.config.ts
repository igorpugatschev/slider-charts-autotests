import { randomUUID } from "node:crypto";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const macEnabled=process.platform === "darwin" && process.env.SLIDER_R7_MAC_ENABLED === "true";
const macRun=macEnabled ? process.env.SLIDER_MAC_PLAYWRIGHT_RUN_ROOT ?? path.resolve("artifacts/r7-macos", `playwright-${randomUUID()}`) : undefined;
if(macRun)process.env.SLIDER_MAC_PLAYWRIGHT_RUN_ROOT=macRun;

export default defineConfig({
  ...(macRun ? {outputDir:path.join(macRun,"results")} : {}),
  testDir: "tests",
  snapshotPathTemplate: "{testDir}/../baselines/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ["list"],
    ["html", { outputFolder: macRun ? path.join(macRun,"html") : "playwright-report", open: "never" }],
    ["junit", { outputFile: macRun ? path.join(macRun,"junit.xml") : "test-results/junit.xml" }]
  ],
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure"
  },
  projects: [
    { name: "core-headless", testMatch: /tests\/source-core\/.*\.spec\.ts/, workers: 2, timeout: 15_000 },
    {
      name: "unit",
      testMatch: /tests\/unit\/.*\.spec\.ts/
    },
    {
      name: "config",
      testMatch: /tests\/config\/.*\.spec\.ts/
    },
    {
      name: "inventory",
      testMatch: /tests\/inventory\/.*\.spec\.ts/
    },
    {
      name: "contract",
      testMatch: /tests\/contract\/.*\.spec\.ts/
    },
    {
      name: "webview-chromium",
      testMatch: /tests\/webview\/.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] }
    },
    {
      name: "desktop-office",
      testMatch: /tests\/desktop-office\/.*\.spec\.ts/
    },
    {
      name: "r7-desktop",
      testMatch: /tests\/r7-desktop\/.*\.spec\.ts/,
      fullyParallel: false,
      workers: 1
    },
    {
      name: "r7-macos",
      testMatch: /tests\/r7-macos\/.*\.spec\.ts/,
      fullyParallel: false,
      workers: 1,
      retries: 0
    },
    {
      name: "smoke",
      testMatch: /tests\/smoke\/.*\.spec\.ts/
    }
  ]
});

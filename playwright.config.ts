import { defineConfig, devices } from "@playwright/test";

/** Browser tests against the production build (`npm run build` first; `npm run e2e` does both). */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: 3, // WebGL runs in software in headless CI; more workers starve each other
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: "desktop-1920", use: { ...devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } } },
    { name: "laptop-1366", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } } },
    { name: "phone-landscape", use: { ...devices["Pixel 7 landscape"] } },
    { name: "phone-portrait", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
});

import { chromium, defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:44218";
export default defineConfig({
  testDir: "./tests/product-ui", outputDir:"./.next/product-ui-results", reporter: "list", workers: 2,
  use: { baseURL, headless: true, launchOptions:{executablePath:chromium.executablePath()} },
  projects: [
    { name: "phone", use: { viewport: { width: 360, height: 780 } } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 44218`,
    url: `${baseURL}/login`, reuseExistingServer: false,
    env: { DATABASE_URL:"postgres://test:test@127.0.0.1:1/test", DIRECT_URL:"postgres://test:test@127.0.0.1:1/test" },
  },
});

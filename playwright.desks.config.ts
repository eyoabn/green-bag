import { chromium, defineConfig } from "@playwright/test";

// Component journeys use the real pages against fixture responses, isolated from application auth and live data.
const baseURL = "http://127.0.0.1:44219";
export default defineConfig({
  testDir:"./tests/desk-ui", outputDir:"./.next/desk-ui-results", reporter:"list", workers:1,
  use:{baseURL,headless:true,launchOptions:{executablePath:chromium.executablePath()}},
  projects:[{name:"phone",use:{viewport:{width:360,height:780}}},{name:"desktop",use:{viewport:{width:1440,height:900}}}],
  webServer:{command:"node node_modules/next/dist/bin/next dev tests/desk-ui/site --hostname 127.0.0.1 --port 44219",url:`${baseURL}/review`,reuseExistingServer:false,timeout:120_000},
});

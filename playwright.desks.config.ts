import { chromium, defineConfig } from "@playwright/test";

// Component journeys use the real pages against fixture responses, isolated from application auth and live data.
const baseURL = "http://127.0.0.1:44219";
export default defineConfig({
  testDir:"./tests/desk-ui", outputDir:"./.next/desk-ui-results", reporter:"list", workers:1,timeout:75_000,expect:{timeout:12_000},
  use:{baseURL,headless:true,launchOptions:{executablePath:chromium.executablePath()}},
  projects:[{name:"phone",use:{viewport:{width:360,height:780}}},{name:"desktop",use:{viewport:{width:1440,height:900}}}],
  webServer:{command:"node node_modules/next/dist/bin/next dev tests/desk-ui/site --hostname 127.0.0.1 --port 44219",url:`${baseURL}/review`,reuseExistingServer:false,timeout:120_000,
    env:{NEXT_PUBLIC_SITE_URL:baseURL,NEXT_PUBLIC_SUPABASE_URL:`${baseURL}/provider`,NEXT_PUBLIC_SUPABASE_ANON_KEY:"fixture-only",SUPABASE_SERVICE_ROLE_KEY:"",DATABASE_URL:"postgres://fixture:fixture@127.0.0.1:1/test",DIRECT_URL:"postgres://fixture:fixture@127.0.0.1:1/test",INTERNAL_PROXY_SECRET:""}},
});

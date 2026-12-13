import { defineConfig, devices } from '@playwright/test';
// e2e runs against a production build with live ESPN polling disabled and the simulator on,
// pointed at the bundled demo league (no redzone.config.json), using a throwaway data directory so it never touches your real runtime state.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  use: { baseURL: 'http://127.0.0.1:8799', channel: process.env.PW_CHANNEL ?? undefined, launchOptions: process.env.PW_EXECUTABLE ? { executablePath: process.env.PW_EXECUTABLE } : undefined },
  webServer: {
    command: 'npx vite build && npx tsx src/server/main.ts',
    url: 'http://127.0.0.1:8799/api/health',
    timeout: 120_000,
    reuseExistingServer: false,
    env: { PORT: '8799', DISABLE_LIVE: '1', SIMULATE: '1', SIM_SPEED: '3', ADMIN_TOKEN: 'e2e-admin-token', DATA_DIR: '.e2e-data', ESPN_LEAGUE_ID: '1', ESPN_SEASON: '2026', LEAGUE_NAME: 'Demo League', BRAND_NAME: 'DEMOLAND', REDZONE_CONFIG: 'tests/e2e/no-config.json' },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1920, height: 1080 } }, testMatch: /desktop|shared/ },
    { name: 'mobile', use: { ...devices['iPhone 14'], browserName: 'chromium', viewport: { width: 390, height: 844 } }, testMatch: /mobile|shared/ },
  ],
});

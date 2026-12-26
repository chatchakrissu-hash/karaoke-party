import { defineConfig } from '@playwright/test'

// Every test makes its own room, so tests share nothing and may run side by side.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { baseURL: process.env.SITE ?? 'http://localhost:4800', channel: 'chrome', locale: 'th-TH', timezoneId: 'Asia/Bangkok', serviceWorkers: 'block', trace: 'retain-on-failure' },
  webServer: { command: 'node scripts/local.mjs --built', url: 'http://localhost:4800', reuseExistingServer: !process.env.CI, timeout: 120_000, env: { LOCAL_MAX_ROOMS: '500' } },
})

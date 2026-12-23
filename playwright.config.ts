import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end checks and screenshots against the web preview (mock engine, no network).
 * Build it first: `npm run export:web`, then `npm run e2e`.
 */
const PORT = Number(process.env.E2E_PORT) || 4173;

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    reducedMotion: 'no-preference',
  },
  projects: [
    {
      name: 'phone-light',
      use: { ...devices['iPhone 15'], browserName: 'chromium', colorScheme: 'light' },
    },
    {
      name: 'phone-dark',
      use: { ...devices['iPhone 15'], browserName: 'chromium', colorScheme: 'dark' },
    },
    {
      name: 'android',
      use: { ...devices['Pixel 7'], colorScheme: 'light' },
    },
    {
      name: 'android-dark',
      use: { ...devices['Pixel 7'], colorScheme: 'dark' },
    },
  ],
  webServer: {
    command: `node scripts/serve-web.mjs ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});

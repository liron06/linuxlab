import { defineConfig, devices } from '@playwright/test'

const root = process.env.PLAYWRIGHT_ROOT_URL ?? 'http://127.0.0.1:4173/'
const subdirectory = process.env.PLAYWRIGHT_PREFIX_URL ?? 'http://127.0.0.1:4174/linuxlab/'
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    launchOptions: executablePath ? { executablePath } : {},
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'root', testMatch: /root\.spec\.ts/, use: { baseURL: root } },
    { name: 'subdirectory', testMatch: /prefix\.spec\.ts/, use: { baseURL: subdirectory } },
  ],
  webServer: [
    ...process.env.PLAYWRIGHT_ROOT_URL ? [] : [{
      command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      env: { APP_BASE_PATH: '/' },
      url: root,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    }],
    ...process.env.PLAYWRIGHT_PREFIX_URL ? [] : [{
      command: 'npm run build -- --outDir dist-prefix && npm run preview -- --outDir dist-prefix --host 127.0.0.1 --port 4174 --strictPort',
      env: { APP_BASE_PATH: '/linuxlab/' },
      url: subdirectory,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    }],
  ],
})

import { defineConfig, devices } from '@playwright/test'
import 'dotenv/config'

const PORT = Number(process.env.PORT ?? 3000)
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`
const isCI = !!process.env.CI

// The tests write through Payload's local API, in this process rather than the site's: each
// write asks the site under test to revalidate its cached pages (src/lib/revalidate.ts).
process.env.REVALIDATE_URL ??= `${baseURL}/api/revalidate`

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 1 : undefined,
  reporter: isCI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    locale: 'ar',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Admin, the role paths and the headers are desktop-only, and the accessibility suite sets its own narrow
    // screens (all seed the database); mobile covers the public site.
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
      testIgnore: /(admin|accessibility|import|roles|security)\.e2e\.spec\.ts/,
    },
  ],
  // Skip starting a server when testing a deployed URL (e.g. Vercel preview).
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: isCI ? 'pnpm start' : 'pnpm dev',
        url: baseURL,
        reuseExistingServer: !isCI,
        timeout: 120_000,
      },
})

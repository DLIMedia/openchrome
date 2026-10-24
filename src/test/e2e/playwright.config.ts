import { defineConfig } from '@playwright/test'
import path from 'node:path'

const repoRoot = path.resolve(import.meta.dirname, '../..')

export default defineConfig({
  testDir: './specs',
  globalSetup: './lib/global-setup.ts',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  // One browser per worker; tests in a file share it.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'go run ./testbed/server -port 8700 -quiet',
    cwd: repoRoot,
    url: 'http://127.0.0.1:8700/index.html',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})

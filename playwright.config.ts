import { defineConfig, devices } from '@playwright/test'

// Own port and server: the e2e tests need the fixture scenes, which a plain `npm run dev` does not load.
export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://localhost:5198' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'VITE_TEST_SCENES=1 npm run dev -- --port 5198 --strictPort',
    url: 'http://localhost:5198',
    reuseExistingServer: false,
  },
})

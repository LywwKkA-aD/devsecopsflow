import { defineConfig, devices } from '@playwright/test'

// Own port and server: the e2e tests need the fixture scenes, which a plain `npm run dev` does not load.
export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://localhost:5198' },
  // The editor tests write scene files, and the dev server reloads every open page when one changes.
  // They run after the others, so a reload never lands in the middle of a viewer test.
  projects: [
    { name: 'viewer', testIgnore: /editor\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    { name: 'editor', testMatch: /editor\.spec\.ts$/, dependencies: ['viewer'], use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    // Vite refuses a second dev server in one project; this one has its own port and may run next to yours.
    command: 'VITE_TEST_SCENES=1 npm run dev -- --port 5198 --strictPort --bypass-lock',
    url: 'http://localhost:5198',
    reuseExistingServer: false,
  },
})

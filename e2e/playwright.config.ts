import { defineConfig } from '@playwright/test';

const fakeAi = 'http://127.0.0.1:4010';

// Starts the whole app the way `npm run dev` does and uses it through a real browser.
export default defineConfig({
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: 'http://localhost:5173',
    // When a test fails, keep a recording of every step it took.
    trace: 'retain-on-failure',
  },
  webServer: [
    { command: 'npx tsx fake-ai.ts', url: fakeAi, reuseExistingServer: !process.env.CI },
    {
      command: 'npm run dev',
      cwd: '..',
      // For the AI test. A dev server that runs already has your settings instead, so stop
      // it first.
      env: {
        AI_API_URL: fakeAi,
        AI_API_KEY: 'fake',
        AI_QUIET_MS: '300',
        EMAIL_API_URL: `${fakeAi}/emails`,
        EMAIL_API_KEY: 'fake',
        EMAIL_FROM: 'hello@test.invalid',
      },
      // This address goes through Vite to the API, so both must be up.
      url: 'http://localhost:5173/api/health',
      reuseExistingServer: !process.env.CI,
    },
  ],
});

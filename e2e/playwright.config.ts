import { defineConfig } from '@playwright/test';

// Starts the whole app the way `npm run dev` does and uses it through a real browser.
export default defineConfig({
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: 'http://localhost:5173',
    // When a test fails, keep a recording of every step it took.
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev',
    cwd: '..',
    // This address goes through Vite to the API, so both must be up.
    url: 'http://localhost:5173/api/health',
    reuseExistingServer: !process.env.CI,
  },
});

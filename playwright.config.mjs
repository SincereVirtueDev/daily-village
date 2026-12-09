import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/browser',
  use: { baseURL: 'http://127.0.0.1:4173', browserName: 'chromium' },
  webServer: [
    { command: 'npm run preview', url: 'http://127.0.0.1:4173/api/daily', reuseExistingServer: false },
    { command: 'npm run preview', url: 'http://127.0.0.1:4174/api/daily', reuseExistingServer: false,
      env: { ...process.env, PORT: '4174', MOCK_REDDIT_USER: '1' } },
    { command: 'npm run preview', url: 'http://127.0.0.1:4175/api/daily', reuseExistingServer: false,
      env: { ...process.env, PORT: '4175', BUILT_CLIENT: '1' } },
  ],
});

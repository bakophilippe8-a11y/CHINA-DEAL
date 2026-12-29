const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests/browser',
  use: {
    baseURL: process.env.TEST_BASE_URL || 'http://127.0.0.1:4173',
    browserName: 'chromium',
    extraHTTPHeaders: { 'Cache-Control': 'no-cache' },
    ...(process.env.PLAYWRIGHT_CHROME === '1' ? { channel: 'chrome' } : {})
  }
});

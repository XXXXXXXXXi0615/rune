import { defineConfig } from '@playwright/test';
import { mapOrigin } from './e2e/helpers/rune-map';

const recording = process.env.RUNE_MAP_RECORD === '390' ? { width: 390, height: 844 }
  : process.env.RUNE_MAP_RECORD === '1440' ? { width: 1440, height: 960 } : undefined;

export default defineConfig({
  testDir: './e2e',
  testMatch: ['rune-map-m1.spec.ts', 'rune-map-m1.1.spec.ts'],
  timeout: 90000,
  outputDir: './docs/reports/evidence/rune-map-m1.1/runtime',
  workers: 1,
  use: { baseURL: mapOrigin, serviceWorkers: 'block', screenshot: 'only-on-failure', ...(recording ? { viewport: recording, video: 'on' } : {}) },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }, { name: 'webkit', use: { browserName: 'webkit' } }],
  webServer: process.env.RUNE_MAP_TEST_DIST ? undefined
    : { command: 'npm run dev', url: mapOrigin, reuseExistingServer: true },
});

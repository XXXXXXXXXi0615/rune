import { defineConfig } from '@playwright/test';
import delivery from './playwright.rune-map.config';

export default defineConfig({
  ...delivery,
  testMatch: 'rune-map-m1-runtime-acceptance.spec.ts',
  outputDir: './docs/reports/evidence/rune-map-m1.1/acceptance',
  timeout: 60000,
});

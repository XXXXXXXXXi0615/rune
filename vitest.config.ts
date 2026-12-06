import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  css: {
    modules: { localsConvention: 'camelCase' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    // Run every unit test under src/ (previously an explicit allow-list left
    // dozens of files, including most of MOONLEX, never executed).
    // Playwright specs in e2e/ and loose scripts/playgrounds are not under
    // src/, so they are not picked up here.
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    // Excluded on purpose: this is a Playwright spec (imports @playwright/test, needs a browser and a
    // running dev server). Vitest cannot execute it. Note playwright.config.ts uses testDir './e2e', so it
    // is currently run by neither runner; move it to e2e/ if it should run.
    exclude: ['**/node_modules/**', '**/dist/**', 'src/e2e-tests/**'],
  },
});

import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const paused = '匯入功能暫停，正在補足資料覆寫保護';

test.beforeEach(async ({ page }) => {
  // Playwright's fresh, nonpersistent context only; never a user browser profile.
  await unlockWithDefaults(page);
  await page.route('**://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
});

for (const width of [320, 390, 430]) {
  test(`isolated import panel ${width}: no file reader, chooser or persistence writes`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let choosers = 0;
    page.on('filechooser', () => { choosers++; });
    await page.route('**/__b2-import-isolated', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1" /></head><body><div id="test-root"></div><script type="module">
      import React from '/node_modules/.vite/deps/react.js';
      import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
      import RefreshRuntime from '/@react-refresh';
      RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$ = () => {};
      window.$RefreshSig$ = () => type => type;
      window.__vite_plugin_react_preamble_installed__ = true;
      const {SettingsDataImportPanel} = await import('/src/components/settings/SettingsDataPanels.tsx');
      ReactDOM.createRoot(document.getElementById('test-root')).render(React.createElement(SettingsDataImportPanel));
    </script></body></html>` }));
    await page.goto('/__b2-import-isolated');
    await expect(page.getByText(paused, { exact: true })).toBeVisible();
    await expect(page.getByText(/已開啟的舊頁面需要重新載入/)).toBeVisible();
    await expect(page.locator('input[type=file]')).toHaveCount(0);
    const baseline = await page.evaluate(() => {
      const w = window as unknown as { __b2Writes: string[]; __b2Reads: number };
      w.__b2Writes = []; w.__b2Reads = 0;
      const oldRead = FileReader.prototype.readAsText;
      FileReader.prototype.readAsText = function (...args) { w.__b2Reads++; return oldRead.apply(this, args); };
      for (const key of ['setItem', 'removeItem', 'clear'] as const) {
        const original = Storage.prototype[key];
        Object.defineProperty(Storage.prototype, key, { configurable: true, value: function (...args: string[]) {
          if (this === localStorage) w.__b2Writes.push(`localStorage.${key}:${args[0] || ''}`);
          return Reflect.apply(original, this, args);
        } });
      }
      for (const key of ['put', 'add', 'delete', 'clear'] as const) {
        const original = IDBObjectStore.prototype[key];
        Object.defineProperty(IDBObjectStore.prototype, key, { configurable: true, value: function (...args: unknown[]) {
          w.__b2Writes.push(`IndexedDB.${key}`); return Reflect.apply(original, this, args);
        } });
      }
      return Object.fromEntries(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)]));
    });
    await page.getByText(paused, { exact: true }).click();
    for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    // Deliberately activate the passive panel, never a reset/export control.
    await page.locator('.settings-info-block').evaluate(el => { el.setAttribute('tabindex', '-1'); (el as HTMLElement).focus(); });
    await page.keyboard.press('Enter'); await page.keyboard.press('Space');
    await page.waitForTimeout(1300);
    const result = await page.evaluate(() => {
      const w = window as unknown as { __b2Writes: string[]; __b2Reads: number };
      return { writes: w.__b2Writes, reads: w.__b2Reads, storage: Object.fromEntries(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])) };
    });
    expect(result.writes).toEqual([]); expect(result.reads).toBe(0); expect(result.storage).toEqual(baseline); expect(choosers).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('Settings entry, back route and synthetic export remain usable', async ({ page }) => {
  await page.goto('/settings/data'); await prepareInteractiveApp(page);
  await page.locator('[data-settings-row="import"]').click();
  await expect(page).toHaveURL(/\/settings\/data\/import$/);
  await expect(page.getByText(paused, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/data$/);
  await page.locator('[data-settings-row="export"]').click();
  await expect(page).toHaveURL(/\/settings\/data\/export$/);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '匯出部分資料檔', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/^lunartide_backup_.*\.json$/);
});

test('Chinese and English resources describe paused import', () => {
  const source = readFileSync(new URL('../src/i18n/index.ts', import.meta.url), 'utf8');
  const hint = source.split('\n').find(line => line.includes("'settings.importHint'"))!;
  expect(hint).toContain(paused); expect(hint).toContain('Import is paused');
  expect(hint).toContain('Reload previously opened pages');
  expect(hint).not.toContain('immediately starts import');
});

test('direct real Settings URL exposes no import action', async ({ page }) => {
  const choosers: string[] = [];
  page.on('filechooser', () => { choosers.push('opened'); });
  await page.goto('/settings/data/import'); await prepareInteractiveApp(page);
  await expect(page).toHaveURL(/\/settings\/data\/import$/);
  await expect(page.getByText(paused, { exact: true })).toBeVisible();
  const panel = page.locator('.settings-module-stack');
  await expect(panel.locator('input, button, label, [role="button"], [contenteditable]')).toHaveCount(0);
  await panel.getByText(paused, { exact: true }).click();
  // Focus only the passive content; Tab traversal elsewhere can activate shell controls.
  await panel.evaluate(el => { el.setAttribute('tabindex', '-1'); (el as HTMLElement).focus(); });
  await page.keyboard.press('Enter'); await page.keyboard.press('Space');
  await expect(page.getByText(paused, { exact: true })).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  expect(choosers).toEqual([]);
});

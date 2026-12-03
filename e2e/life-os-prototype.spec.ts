import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Rune Terminal — Life OS prototype (owner review build).
 * Additive prototype page: it reads the real stores but never writes them.
 */

const EVIDENCE = path.resolve('docs/reports/evidence/rune-terminal-life-os');
mkdirSync(EVIDENCE, { recursive: true });

const VIEWPORTS = [
  { name: '320', width: 320, height: 720 },
  { name: '390', width: 390, height: 844 },
  { name: '430', width: 430, height: 932 },
  { name: '1440', width: 1440, height: 900 },
] as const;

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto('/life-os-prototype.html');
  await expect(page.locator('.lo')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
}

async function setLayout(page: Page, id: 'A' | 'B' | 'C') {
  await page.locator(`[data-layout-option="${id}"]`).click();
}

async function setTheme(page: Page, mode: 'Light' | 'Dark' | 'Pearl') {
  await page.getByRole('button', { name: mode, exact: true }).click();
}

async function setSource(page: Page, demo: boolean) {
  await page.getByRole('button', { name: demo ? '示範資料' : '真實資料' }).click();
}

test('A · layout × viewport × theme matrix', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  for (const viewport of VIEWPORTS) {
    for (const theme of ['Light', 'Dark'] as const) {
      await open(page, viewport.width, viewport.height);
      await setSource(page, true);
      await setTheme(page, theme);
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      await expect(page.locator('.lo-status')).toBeVisible();
      await expect(page.locator('.lo-skills')).toBeVisible();
      await expect(page.locator('.lo-contract')).toBeVisible();
      await page.screenshot({ path: path.join(EVIDENCE, `A-${viewport.name}-${theme.toLowerCase()}-${testInfo.project.name}.png`) });
    }
  }
});

test('B · three layouts stay compact and legible', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  for (const layout of ['A', 'B', 'C'] as const) {
    for (const [viewport, width, height] of [['390', 390, 844], ['1440', 1440, 900]] as const) {
      await open(page, width, height);
      await setSource(page, true);
      await setLayout(page, layout);
      await page.waitForTimeout(150);
      expect(await page.locator('.lo').getAttribute('data-layout')).toBe(layout);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      await expect(page.locator('.lo-metric')).toHaveCount(4);
      await expect(page.locator('.lo-skill')).toHaveCount(2);
      await page.screenshot({ path: path.join(EVIDENCE, `B-layout-${layout}-${viewport}-${testInfo.project.name}.png`) });
    }
  }
});

test('C · daily contract: three entries in one panel', async ({ page }, testInfo) => {
  await open(page, 390, 844);
  await setSource(page, true);
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(3);
  await tabs.nth(0).click();
  await expect(page.locator('#lo-panel-quests')).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE, `C-quests-${testInfo.project.name}.png`) });
  await tabs.nth(1).click();
  await expect(page.locator('#lo-panel-rules')).toBeVisible();
  await expect(page.locator('.lo-rule-grid')).toContainText('今日審核');
  await page.screenshot({ path: path.join(EVIDENCE, `C-rules-${testInfo.project.name}.png`) });
  await tabs.nth(2).click();
  await expect(page.locator('#lo-panel-review')).toBeVisible();
  await expect(page.locator('.lo-timeline li').first()).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE, `C-review-${testInfo.project.name}.png`) });
  // Only one panel is mounted at a time.
  await expect(page.locator('.lo-panel')).toHaveCount(1);
  // Keyboard: tabs are reachable and switch with Enter.
  await tabs.nth(0).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#lo-panel-quests')).toBeVisible();
});

test('D · real data is read-only and missing data is labelled', async ({ page }, testInfo) => {
  await open(page, 390, 844);
  await setSource(page, false);
  expect(await page.locator('.lo').getAttribute('data-demo')).toBe('false');
  const storageBefore = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  // Every metric shows either a real value or an explicit missing/empty label.
  const metrics = page.locator('.lo-metric');
  await expect(metrics).toHaveCount(4);
  for (const state of await metrics.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-state')))) {
    expect(['value', 'empty', 'missing']).toContain(state);
  }
  const foot = await page.locator('.lo-foot').innerText();
  expect(foot).toContain('不寫入任何 Store');
  // Interact with every control, then confirm nothing was persisted.
  await setLayout(page, 'B');
  await setLayout(page, 'C');
  await setTheme(page, 'Dark');
  await setTheme(page, 'Pearl');
  await page.getByRole('tab').nth(1).click();
  await page.getByRole('tab').nth(2).click();
  await page.waitForTimeout(250);
  const storageAfter = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(storageAfter).toBe(storageBefore);
  await page.screenshot({ path: path.join(EVIDENCE, `D-real-pearl-${testInfo.project.name}.png`) });
});

test('E · zero runtime errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page, 390, 844);
  await setSource(page, true);
  for (const layout of ['A', 'B', 'C'] as const) {
    await setLayout(page, layout);
    for (const theme of ['Light', 'Dark', 'Pearl'] as const) await setTheme(page, theme);
    for (const tab of [0, 1, 2]) await page.getByRole('tab').nth(tab).click();
  }
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

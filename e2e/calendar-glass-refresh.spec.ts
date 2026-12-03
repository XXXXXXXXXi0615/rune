import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

const evidence = '/Users/shidaoxiang/Documents/Rune-Calendar-Glass-20261107';
const stage = process.env.CAL_GLASS_STAGE || '03-motion';
for (const theme of ['light', 'dark']) test(`glass evidence ${theme}`, async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await unlockWithDefaults(page);
  await page.goto('/calendar?date=2026-11-07&range=month');
  await prepareInteractiveApp(page);
  await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), theme);
  await expect(page.locator('.ct-month-grid button')).toHaveCount(42);
  await page.waitForTimeout(750);
  mkdirSync(`${evidence}/${stage}`, { recursive: true });
  await page.screenshot({ path: `${evidence}/${stage}/390-${theme}-${info.project.name}.png` });
  const metrics = await page.locator('.ct-month').evaluate(node => ({
    card: node.getBoundingClientRect().toJSON(),
    cell: node.querySelector('button[data-date]')!.getBoundingClientRect().toJSON(),
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
    outsideOpacity: getComputedStyle(node.querySelector('.is-outside')!).opacity,
    filters: [...document.querySelectorAll('*')].filter(el => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return r.width && r.height && r.bottom > 0 && r.top < innerHeight && s.visibility !== 'hidden' && s.backdropFilter !== 'none';
    }).map(el => ({ tag: el.tagName, class: el.className, filter: getComputedStyle(el).backdropFilter })),
  }));
  writeFileSync(`${evidence}/${stage}/390-${theme}-${info.project.name}.json`, JSON.stringify({ ...metrics, errors }, null, 2));
  if (stage !== '00-history') {
    expect(metrics.card.height).toBeLessThanOrEqual(440);
    expect(metrics.cell.height).toBe(54);
    expect(metrics.horizontalOverflow).toBe(false);
    await expect(page.locator('.ct-month-agenda')).toBeVisible();
  }
  expect(errors).toEqual([]);
  await context.close();
});

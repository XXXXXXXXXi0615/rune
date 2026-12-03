import { expect, test } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

for (const width of [360, 390, 430, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`period lower cards fit ${width}px ${theme}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await unlockWithDefaults(page);
      await page.goto('/period');
      await prepareInteractiveApp(page);
      await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
      // Reproduce the recording's narrow content panel inside a wide browser.
      if (width === 1440) {
        await page.addStyleTag({ content: '#period-view { width: 430px; max-width: 100%; margin-inline: auto; }' });
      }
      const actions = page.locator('.pb-actions');
      const cycle = page.locator('.pb-cycle');
      await expect(actions).toBeVisible();
      const a = (await actions.boundingBox())!;
      const c = (await cycle.boundingBox())!;
      expect(c.y).toBeGreaterThanOrEqual(a.y + a.height);
      expect(Math.abs(a.x - c.x)).toBeLessThan(1);
      const checkText = async () => {
        const metrics = await page.locator('.pb-action').evaluateAll(rows => rows.map(row => {
          const label = row.querySelector('.pb-action-label')!;
          const sub = row.querySelector('.pb-action-sub')!;
          const l = label.getBoundingClientRect(), s = sub.getBoundingClientRect(), r = row.getBoundingClientRect();
          return { labelWidth: l.width, labelHeight: l.height, lineHeight: parseFloat(getComputedStyle(label).lineHeight), subBelow: s.top >= l.bottom - 1, fits: row.scrollWidth <= row.clientWidth + 1 && s.right <= r.right + 1 };
        }));
        for (const m of metrics) {
          expect(m.labelWidth).toBeGreaterThan(100);
          expect(m.subBelow).toBe(true);
          expect(m.fits).toBe(true);
        }
      };
      await checkText();
      const first = page.locator('.pb-action-check').first();
      await first.focus();
      await page.keyboard.press('Space');
      await expect(first).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.pb-action-dew').first()).toBeVisible();
      await checkText();
      await cycle.scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        const scroller = document.querySelector('.app-main')!;
        scroller.scrollTop = scroller.scrollHeight;
      });
      const end = (await cycle.boundingBox())!;
      const dock = page.locator('.liquid-dock-shell');
      const dockBox = await dock.isVisible() ? await dock.boundingBox() : null;
      expect(end.y + end.height).toBeLessThanOrEqual(dockBox?.y ?? 900);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath('lower-cards.png') });
      expect(errors).toEqual([]);
    });
  }
}

import { expect } from '@playwright/test';
import { test, seedHeader, openHeader } from './helpers/headerClosure';

for (const width of [390, 430]) for (const theme of ['light', 'dark'] as const) {
  test(`${width} ${theme}: Observatory capsule stays static, legible and contained`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await seedHeader(page);
    await openHeader(page);

    const toggle = page.locator('.home-theme-toggle');
    if (await page.locator('html').getAttribute('data-theme') !== theme) await toggle.click();

    const capsule = page.getByTestId('capsule-status');
    const statusButton = page.getByTestId('top-utility-main');
    await expect(capsule.locator('.obs-star-icon')).toBeVisible();
    await expect(capsule.locator('.obs-label')).toHaveText('DAILY STATUS');
    await expect(capsule.locator('.obs-value')).toContainText('未報備');
    await expect(capsule.locator('.obs-time')).toHaveText(/\u00b7 \d{2}:\d{2}/);
    await expect(capsule.locator('[data-testid="observatory-status-anchor"]')).toHaveAttribute('data-phase', 'pending');
    await expect(capsule.locator('[data-testid="observatory-motion-capsule"], .obs-glyph')).toHaveCount(0);

    const pending = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const label = getComputedStyle(document.querySelector('.obs-label')!);
      const time = getComputedStyle(document.querySelector('.obs-time')!);
      const status = rect('.capsule-status');
      const companion = rect('.capsule-companion');
      return {
        statusHeight: status.height,
        companionHeight: companion.height,
        right: status.right,
        frameRight: rect('#app').right,
        overflow: document.documentElement.scrollWidth - innerWidth,
        labelSpacing: label.letterSpacing,
        labelFamily: label.fontFamily,
        labelColor: label.color,
        timeFamily: time.fontFamily,
      };
    });

    expect(pending.statusHeight).toBe(44);
    expect(pending.companionHeight).toBe(44);
    expect(pending.right).toBeLessThanOrEqual(pending.frameRight + 1);
    expect(pending.overflow).toBe(0);
    expect(parseFloat(pending.labelSpacing)).toBeGreaterThan(1);
    expect(pending.labelFamily).toMatch(/Inter|sans-serif/);
    expect(pending.timeFamily).toMatch(/SF Mono|monospace/);
    expect(pending.labelColor).not.toBe('rgba(0, 0, 0, 0)');

    await statusButton.click();
    const dialog = page.getByRole('dialog', { name: '今日狀態' });
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('report-action').click();
    await expect(capsule.locator('.obs-check')).toHaveText('✓');
    await expect(capsule.locator('[data-testid="observatory-status-anchor"]')).toHaveAttribute('data-phase', 'confirmed');
    await expect(capsule.locator('.obs-value')).toContainText('已報備');
  });
}

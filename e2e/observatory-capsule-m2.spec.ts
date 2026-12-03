import { expect } from '@playwright/test';
import { test, seedHeader, openHeader } from './helpers/headerClosure';

for (const width of [390, 1024]) {
  test(`${width}: Capsule ② expands into and returns from the canonical Daily Status surface`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await seedHeader(page);
    await openHeader(page);

    const trigger = page.getByTestId('top-utility-main');
    await trigger.click();
    const surface = page.getByRole('dialog', { name: '今日狀態' });
    await expect(surface).toBeVisible();
    await expect(surface).toHaveAttribute('data-motion', /opening|open/);

    const opening = await surface.evaluate((element) => {
      const animations = element.getAnimations();
      const frames = animations[0]?.effect instanceof KeyframeEffect
        ? animations[0].effect.getKeyframes()
        : [];
      return {
        count: animations.length,
        firstTransform: String(frames[0]?.transform ?? ''),
        lastTransform: String(frames.at(-1)?.transform ?? ''),
      };
    });
    expect(opening.count).toBeGreaterThan(0);
    expect(opening.firstTransform).toContain('translate');
    expect(opening.firstTransform).toContain('scale');
    expect(opening.lastTransform).toBe('none');
    await expect(surface).toHaveAttribute('data-motion', 'open');

    const geometry = await page.evaluate(() => {
      const box = (selector: string) => {
        const rect = document.querySelector(selector)!.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      };
      return {
        trigger: box('[data-daily-status-anchor]'),
        surface: box('#daily-status-surface'),
        surfaces: document.querySelectorAll('#daily-status-surface').length,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(geometry.surfaces).toBe(1);
    expect(geometry.overflow).toBe(0);
    expect(geometry.surface.left).toBeGreaterThanOrEqual(0);
    expect(geometry.surface.right).toBeLessThanOrEqual(width + 1);

    if (width < 768) await surface.getByRole('button', { name: '關閉' }).click();
    else await trigger.click();
    const exitingSurface = page.locator('#daily-status-surface');
    await expect(exitingSurface).toHaveAttribute('data-motion', 'closing');
    await expect(exitingSurface).toHaveAttribute('aria-hidden', 'true');
    await expect(exitingSurface).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}

test('reduced motion opens and closes without a transform animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 900 });
  await seedHeader(page);
  await openHeader(page);
  const trigger = page.getByTestId('top-utility-main');
  await trigger.click();
  const surface = page.getByRole('dialog', { name: '今日狀態' });
  await expect(surface).toHaveAttribute('data-motion', 'open');
  expect(await surface.evaluate((element) => element.getAnimations().length)).toBe(0);
  await surface.getByRole('button', { name: '關閉' }).click();
  await expect(surface).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

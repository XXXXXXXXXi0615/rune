import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const URL = pathToFileURL(path.resolve('prototypes/rune-identity-motion-phase0/index.html')).href;

test.describe('Rune Identity Motion Phase 0 standalone prototype', () => {
  test('desktop reversible state machine, focus and hit-testing', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(URL);
    const stage = page.getByTestId('identity-motion-prototype');
    const open = page.getByRole('button', { name: '展開身份' });
    await expect(stage).toHaveAttribute('data-state', 'compact');
    await open.click();
    await expect(stage).toHaveAttribute('data-state', 'expanded', { timeout: 1600 });
    await expect(page.locator('.profile-panel')).not.toHaveAttribute('inert', '');
    await page.getByLabel('Prototype 顯示名稱').fill('Draft survives motion');
    await page.getByRole('button', { name: '收起身份' }).click();
    await expect(stage).toHaveAttribute('data-state', 'compact', { timeout: 1400 });
    await expect(open).toBeFocused();
    await expect(page.locator('.profile-panel')).toHaveAttribute('inert', '');
    await expect(page.locator('.profile-panel')).toHaveCSS('pointer-events', 'none');
  });

  test('rapid repeated activation never creates duplicate surfaces or corrupts state', async ({ page }) => {
    await page.goto(URL);
    const stage = page.getByTestId('identity-motion-prototype');
    const open = page.getByRole('button', { name: '展開身份' });
    await open.click();
    await open.dispatchEvent('click');
    await open.dispatchEvent('click');
    await expect(stage).toHaveAttribute('data-state', 'expanded', { timeout: 1600 });
    expect(await page.locator('.identity-card').count()).toBe(2); // front/back faces of one card
    expect(await page.locator('.card-anchor').count()).toBe(1);
    expect(await page.locator('.profile-panel').count()).toBe(1);
    await page.getByRole('button', { name: '收起身份' }).click();
    await page.getByRole('button', { name: '收起身份' }).dispatchEvent('click').catch(() => {});
    await expect(stage).toHaveAttribute('data-state', 'compact', { timeout: 1400 });
  });

  test('mobile compact choreography stays in viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(URL);
    await page.getByRole('button', { name: '展開身份' }).click();
    await expect(page.getByTestId('identity-motion-prototype')).toHaveAttribute('data-state', 'expanded', { timeout: 1600 });
    const geometry = await page.evaluate(() => {
      const nodes = ['.card-anchor', '.profile-panel', '.action-row'].map(selector => ({ selector, rect: document.querySelector<HTMLElement>(selector)!.getBoundingClientRect() }));
      return { nodes: nodes.map(({ selector, rect: r }) => ({ selector, left: r.left, right: r.right, top: r.top, bottom: r.bottom })), overflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(geometry.overflow).toBeLessThanOrEqual(0);
    for (const rect of geometry.nodes) {
      expect(rect.left, rect.selector).toBeGreaterThanOrEqual(-1);
      expect(rect.right, rect.selector).toBeLessThanOrEqual(391);
      expect(rect.bottom, rect.selector).toBeLessThanOrEqual(845);
    }
  });

  test('reduced motion removes 3D flip and stagger delays', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(URL);
    await page.getByRole('button', { name: '展開身份' }).click();
    await expect(page.getByTestId('identity-motion-prototype')).toHaveAttribute('data-state', 'expanded', { timeout: 500 });
    const styles = await page.evaluate(() => {
      const card = getComputedStyle(document.querySelector('.card-anchor')!);
      const reveal = getComputedStyle(document.querySelector('.reveal')!);
      return { transform: card.transform, cardDuration: card.transitionDuration, revealDelay: reveal.transitionDelay, revealFilter: reveal.filter };
    });
    expect(styles.cardDuration).toBe('0.16s');
    expect(styles.revealDelay).toBe('0s');
    expect(styles.revealFilter).toBe('none');
    await context.close();
  });
});

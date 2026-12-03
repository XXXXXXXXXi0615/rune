import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.goto('/stash', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('boot-lock'), undefined, { timeout: 20_000 }).catch(() => {});
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('companion-pet-host')).toBeVisible();
  return errors;
}

test.describe('manual-only companion presentation', () => {
  test('has no autonomous owner and never changes appearance or position with time', async ({ page }) => {
    const errors = await boot(page);
    const host = page.getByTestId('companion-pet-host');
    await expect(host).toHaveAttribute('data-companion-mode', 'manual-only');
    await expect(host).toHaveAttribute('data-timer-owner', 'none');
    await page.screenshot({ path: 'e2e/screenshots/companion-manual-only-desktop.png', fullPage: false });
    const before = await host.evaluate((node) => ({ asset: node.getAttribute('data-companion-rendered-asset'), x: node.getAttribute('data-companion-position-x'), y: node.getAttribute('data-companion-position-y') }));
    await page.waitForTimeout(10_000);
    const after = await host.evaluate((node) => ({ asset: node.getAttribute('data-companion-rendered-asset'), x: node.getAttribute('data-companion-position-x'), y: node.getAttribute('data-companion-position-y') }));
    expect(after).toEqual(before);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('390px keeps the manual pet inside the viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = await boot(page);
    const box = await page.getByRole('button', { name: /手動陪伴寵物/ }).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
    await page.screenshot({ path: 'e2e/screenshots/companion-manual-only-390.png', fullPage: false });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('manual GIF selection persists and gallery images are lazy', async ({ page }) => {
    const errors = await boot(page);
    await page.goto('/settings/companion', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    await page.waitForSelector('[data-testid="companion-pet-settings-view"]');
    const galleryGeometry = await page.locator('.clawd-animation-grid').evaluateAll((grids) => {
      const cards = grids.flatMap((grid) => Array.from(grid.querySelectorAll<HTMLElement>(':scope > button')));
      const images = grids.flatMap((grid) => Array.from(grid.querySelectorAll<HTMLImageElement>(':scope > button > img')));
      const gridRight = Math.max(...grids.map((grid) => grid.getBoundingClientRect().right));
      return {
        gridRight,
        viewportWidth: document.documentElement.clientWidth,
        documentWidth: document.documentElement.scrollWidth,
        maxCardWidth: Math.max(...cards.map((card) => card.getBoundingClientRect().width)),
        maxImageWidth: Math.max(...images.map((image) => image.getBoundingClientRect().width)),
        maxImageHeight: Math.max(...images.map((image) => image.getBoundingClientRect().height)),
      };
    });
    expect(galleryGeometry.documentWidth).toBe(galleryGeometry.viewportWidth);
    expect(galleryGeometry.gridRight).toBeLessThanOrEqual(galleryGeometry.viewportWidth);
    expect(galleryGeometry.maxCardWidth).toBeLessThan(220);
    expect(galleryGeometry.maxImageWidth).toBeLessThanOrEqual(48);
    expect(galleryGeometry.maxImageHeight).toBeLessThanOrEqual(48);
    await page.locator('.clawd-animation-grid').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'e2e/screenshots/companion-manual-gallery-desktop.png', fullPage: false });
    const option = page.locator('[data-clawd-animation-id="clawd-thinking"]');
    await expect(option.locator('img')).toHaveAttribute('loading', 'lazy');
    await option.click();
    await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-companion-rendered-asset', 'clawd-thinking');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-companion-rendered-asset', 'clawd-thinking');
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('user controls drag position, scale and visibility', async ({ page }) => {
    const errors = await boot(page);
    const pet = page.getByRole('button', { name: /手動陪伴寵物/ });
    const before = await page.getByTestId('companion-pet-host').getAttribute('data-companion-position-x');
    const box = await pet.boundingBox();
    expect(box).not.toBeNull();
    await pet.hover();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(Math.max(80, box!.x - 120), Math.max(80, box!.y - 100), { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => page.getByTestId('companion-pet-host').getAttribute('data-companion-position-x')).not.toBe(before);
    await page.goto('/settings/companion', { waitUntil: 'domcontentloaded' });
    await page.getByRole('slider', { name: '桌寵大小' }).fill('1.25');
    await expect(page.locator('.companion-pet')).toHaveCSS('width', /110px|97\.5px|80px/);
    await page.getByRole('switch', { name: '啟用桌寵' }).click();
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('right-click palette and GIF previews stay within normal bounds', async ({ page }) => {
    const errors = await boot(page);
    await page.getByRole('button', { name: /手動陪伴寵物/ }).click({ button: 'right' });
    const palette = page.getByTestId('companion-manual-palette');
    await expect(palette).toBeVisible();
    const geometry = await palette.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const buttons = Array.from(node.querySelectorAll<HTMLElement>(':scope > button'));
      const images = Array.from(node.querySelectorAll<HTMLImageElement>(':scope > button > img'));
      return {
        left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
        width: rect.width, height: rect.height,
        viewportWidth: innerWidth, viewportHeight: innerHeight,
        maxButtonWidth: Math.max(...buttons.map((button) => button.getBoundingClientRect().width)),
        maxButtonHeight: Math.max(...buttons.map((button) => button.getBoundingClientRect().height)),
        maxImageWidth: Math.max(...images.map((image) => image.getBoundingClientRect().width)),
        maxImageHeight: Math.max(...images.map((image) => image.getBoundingClientRect().height)),
      };
    });
    expect(geometry.left).toBeGreaterThanOrEqual(0);
    expect(geometry.top).toBeGreaterThanOrEqual(0);
    expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth);
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewportHeight);
    expect(geometry.width).toBeLessThanOrEqual(330);
    expect(geometry.height).toBeLessThanOrEqual(226);
    expect(geometry.maxButtonWidth).toBeLessThan(90);
    expect(geometry.maxButtonHeight).toBeLessThanOrEqual(66);
    expect(geometry.maxImageWidth).toBeLessThanOrEqual(40);
    expect(geometry.maxImageHeight).toBeLessThanOrEqual(40);
    await page.screenshot({ path: 'e2e/screenshots/companion-manual-palette-desktop.png', fullPage: false });
    await page.getByRole('button', { name: /手動陪伴寵物/ }).click({ button: 'right' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: /手動陪伴寵物/ }).click({ button: 'right' });
    const mobileRect = await palette.boundingBox();
    expect(mobileRect).not.toBeNull();
    expect(mobileRect!.x).toBeGreaterThanOrEqual(0);
    expect(mobileRect!.x + mobileRect!.width).toBeLessThanOrEqual(390);
    expect(mobileRect!.y + mobileRect!.height).toBeLessThanOrEqual(844);
    expect(mobileRect!.width).toBeLessThanOrEqual(276);
    await page.screenshot({ path: 'e2e/screenshots/companion-manual-palette-390.png', fullPage: false });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});

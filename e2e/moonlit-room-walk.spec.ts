import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const ROOM = '[data-testid="moonlit-room"]';
const RUNE = '[data-testid="moonlit-room-rune"]';
const DIALOGUE = '[data-testid="moonlit-room-dialogue"]';

async function openRoom(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.getByTestId('home-map-entry').click();
  const room = page.locator(ROOM);
  await expect(room).toBeVisible();
  await expect(room).toHaveAttribute('data-art-state', 'ready', { timeout: 15000 });
  await expect.poll(async () => page.locator('.moonlit-room__stage').evaluate((el) => {
    const node = el as HTMLElement;
    const rect = node.getBoundingClientRect();
    return Math.abs(rect.width - node.offsetWidth) < 0.75 && Math.abs(rect.height - node.offsetHeight) < 0.75;
  })).toBe(true);
  return room;
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, w: rect.width, h: rect.height, bottom: rect.bottom };
    };
    const rune = document.querySelector<HTMLElement>('[data-testid="moonlit-room-rune"]');
    const label = document.querySelector('.map-overlay-label');
    const overlay = document.querySelector('.map-overlay') as HTMLElement | null;
    const padTop = overlay ? parseFloat(getComputedStyle(overlay).paddingTop) || 0 : 0;
    const padBottom = overlay ? parseFloat(getComputedStyle(overlay).paddingBottom) || 0 : 0;
    return {
      overlay: box('.map-overlay'),
      stage: box('.moonlit-room__stage'),
      dialogue: box('[data-testid="moonlit-room-dialogue"]'),
      rune: box('[data-testid="moonlit-room-rune"]'),
      runeX: rune?.dataset.runeX ?? null,
      runeY: rune?.dataset.runeY ?? null,
      walk: document.querySelector('[data-testid="moonlit-room"]')?.getAttribute('data-walk'),
      labelVisible: Boolean(label) && getComputedStyle(label).display !== 'none',
      avail: overlay ? overlay.clientHeight - padTop - padBottom : 0,
    };
  });
}

async function tapRoom(page: Page, nx: number, ny: number) {
  const stage = (await measure(page)).stage!;
  await page.mouse.click(stage.x + stage.w * nx, stage.y + stage.h * ny);
}

test.describe('Moonlit Room walk and centering', () => {
  test('hides the v0.1 caption and keeps the loft centred when dialogue opens', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390, 844);
    await expect(page.locator('.map-overlay-label')).toHaveCount(0);
    await expect.poll(async () => Number(await page.locator('[data-testid="map-overlay"]').getAttribute('data-stage-pad') || '0')).toBeGreaterThan(40);
    const closed = await measure(page);
    expect(closed.labelVisible).toBe(false);
    const cssPad = await page.locator('[data-testid="map-overlay"]').evaluate((el) => parseFloat(getComputedStyle(el).paddingTop) || 0);
    const expectedPad = (closed.avail - closed.stage!.h) / 2;
    expect(Math.abs(cssPad - expectedPad)).toBeLessThan(12);
    expect(cssPad).toBeGreaterThan(40);

    const closedY = closed.stage!.y;
    await page.locator(RUNE).click();
    await expect(page.locator(DIALOGUE)).toBeVisible();
    await expect.poll(async () => Math.abs(((await measure(page)).stage?.y ?? 0) - closedY)).toBeLessThan(8);
    const opened = await measure(page);
    expect(opened.dialogue!.y).toBeGreaterThanOrEqual(opened.stage!.bottom - 2);
    expect(opened.dialogue!.bottom).toBeLessThanOrEqual(opened.overlay!.bottom + 2);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('a floor tap starts a walk and arrives at a new position', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390, 844);
    const before = await measure(page);
    // A point on the open tiles south of spawn (normalised room ≈ 0.40, 0.74).
    await tapRoom(page, 0.40, 0.74);
    await expect.poll(async () => (await measure(page)).walk).toBe('walking');
    await expect(page.getByTestId('moonlit-room-marker')).toHaveAttribute('data-marker', 'go');
    await expect.poll(async () => (await measure(page)).walk, { timeout: 8000 }).toBe('idle');
    const after = await measure(page);
    expect(after.runeY).not.toBe(before.runeY);
    expect(Number(after.runeY)).toBeGreaterThan(Number(before.runeY!));
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('tapping the sofa walks there and then opens the furniture line', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390, 844);
    await page.getByTestId('moonlit-room-hotspot-sofa').click();
    await expect.poll(async () => {
      const now = await measure(page);
      return now.walk === 'walking' || Boolean(now.dialogue);
    }, { timeout: 8000 }).toBe(true);
    await expect(page.locator(DIALOGUE)).toBeVisible({ timeout: 8000 });
    const line = await page.getByTestId('moonlit-room-line').innerText();
    expect(line.includes('沙發') || line.includes('坐') || line.includes('月光')).toBe(true);
    await expect(page.locator(ROOM)).toHaveAttribute('data-hotspot', 'sofa');
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('the ground stairs open the upper floor and the upper stairs return', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390, 844);
    const room = page.locator(ROOM);
    await expect(room).toHaveAttribute('data-floor', 'ground');
    await expect(page.getByTestId('moonlit-room-hotspot-stairs-up')).toBeVisible();

    await page.getByTestId('moonlit-room-hotspot-stairs-up').click();
    await expect(room).toHaveAttribute('data-floor', 'upper');
    await expect(page.getByTestId('moonlit-room-hotspot-stairs-up')).toHaveCount(0);
    await expect(page.getByTestId('moonlit-room-hotspot-stairs-down')).toBeVisible();
    await expect(page.getByTestId('moonlit-room-hotspot-bed')).toBeVisible();

    await page.getByTestId('moonlit-room-hotspot-stairs-down').click();
    await expect(room).toHaveAttribute('data-floor', 'ground');
    await expect(page.getByTestId('moonlit-room-hotspot-sofa')).toBeVisible();
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});

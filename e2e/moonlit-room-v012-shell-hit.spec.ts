import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Moonlit Room v0.1.2 — shell hit-test diagnostic.
 *
 * WebKit paints the Home tab bar and the circular "+" over the room overlay
 * (also present in the frozen v0.1 evidence). This spec answers the only
 * question that matters for the room: do those painted layers steal taps from
 * the caption bar or leave the room? It asserts input ownership, not paint.
 *
 * Shell ownership is not modified here: the fix, if wanted, belongs to
 * AppShell / MobileShellOverlay / MobileTabBar and needs separate approval.
 */

const ROOM = '[data-testid="moonlit-room"]';
const DIALOGUE = '[data-testid="moonlit-room-dialogue"]';
const LINE = '[data-testid="moonlit-room-line"]';

async function openDialogue(page: Page, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.getByTestId('home-map-entry').click();
  await expect(page.locator(ROOM)).toBeVisible();
  await expect(page.locator(ROOM)).toHaveAttribute('data-art-state', 'ready', { timeout: 15000 });
  await page.locator('[data-testid="moonlit-room-rune"]').click();
  await expect(page.locator(DIALOGUE)).toBeVisible();
  await page.waitForTimeout(420);
}

test.describe('Moonlit Room v0.1.2 shell hit test', () => {
  test('painted Home layers do not steal taps from the room overlay', async ({ page, browserName }) => {
    const errors = collectErrors(page);
    await openDialogue(page);

    const box = await page.locator(DIALOGUE).evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, w: rect.width, h: rect.height, right: rect.right, bottom: rect.bottom };
    });

    // The point where WebKit paints the circular "+".
    const ghostPoint = await page.evaluate(({ x, y }) => {
      const stack = document.elementsFromPoint(x, y);
      return {
        topTestId: stack[0]?.getAttribute('data-testid') ?? null,
        topTag: stack[0]?.tagName ?? null,
        hasTabBar: stack.some((element) => element.closest('.mobile-tab-bar')),
        hasDialogue: stack.some((element) => element.closest('[data-testid="moonlit-room-dialogue"]')),
      };
    }, { x: box.right - 24, y: box.bottom - 24 });

    expect(ghostPoint.hasDialogue, 'the caption bar owns the point').toBe(true);
    expect(ghostPoint.hasTabBar, 'the tab bar must not sit above the bar').toBe(false);

    // A real tap there must not navigate away or close the room.
    await page.mouse.click(box.right - 24, box.bottom - 24);
    await page.waitForTimeout(320);
    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page.locator(ROOM)).toHaveCount(1);
    await expect(page.locator(DIALOGUE)).toHaveCount(1);

    // The Dock's real hit box sits below the stage (diagnostics: y≈769).
    // The overlay backdrop must own that point; the Dock must not be on top.
    // (Tapping the backdrop closes the room by design, so this is a hit-test
    // check, not a click check.)
    const dockPoint = await page.evaluate(() => {
      const stack = document.elementsFromPoint(344, 800).slice(0, 4);
      return {
        hasTabBar: stack.some((element) => element.closest('.mobile-tab-bar')),
        topClass: String(stack[0]?.className || ''),
      };
    });
    expect(dockPoint.hasTabBar, 'the Dock must not own the hit point').toBe(false);

    // The bar is still operable afterwards.
    await page.locator(DIALOGUE).getByRole('button', { name: '聊聊天' }).click();
    await expect(page.locator(LINE)).not.toHaveText('');
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});

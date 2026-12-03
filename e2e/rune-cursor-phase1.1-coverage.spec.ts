import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const RUNE_DEFAULT = 'rune-cursor-default';
const RUNE_POINTER = 'rune-cursor-pointer';

async function forceFinePointerCssInHeadless(page: Page) {
  await page.evaluate(() => {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule && rule.conditionText === '(pointer: fine)') rule.media.mediaText = 'all';
      }
    }
  });
}

async function openApp(page: Page, path = '/') {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const nativeMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const result = nativeMatchMedia(query);
      const forced = query === '(pointer: fine)' ? true : query === '(hover: none)' ? false : undefined;
      if (forced === undefined) return result;
      return new Proxy(result, {
        get(target, property) {
          if (property === 'matches') return forced;
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
    window.addEventListener('unhandledrejection', (event) => {
      (window as typeof window & { __cursorUnhandled?: string[] }).__cursorUnhandled ??= [];
      (window as typeof window & { __cursorUnhandled?: string[] }).__cursorUnhandled!.push(String(event.reason));
    });
  });
  await page.goto(path);
  await forceFinePointerCssInHeadless(page);
  await prepareInteractiveApp(page);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-enabled', '');
}

async function expectCursor(page: Page, selector: string, asset: string) {
  const locator = page.locator(selector).first();
  await expect(locator).toBeVisible();
  await expect.poll(() => locator.evaluate((element) => getComputedStyle(element).cursor)).toContain(asset);
}

async function expectNoUnhandled(page: Page) {
  expect(await page.evaluate(() => (window as typeof window & { __cursorUnhandled?: string[] }).__cursorUnhandled ?? [])).toEqual([]);
}

test.describe('Rune Cursor Phase 1.1 coverage closure', () => {
  test('closes Rune World to Dock coverage without a native-pointer seam', async ({ page }, testInfo: TestInfo) => {
    const errors = collectErrors(page);
    await openApp(page);

    await expectCursor(page, '.rune-pixel-world', RUNE_DEFAULT);
    await expectCursor(page, '.rune-world-hotspot', RUNE_POINTER);
    await expectCursor(page, '.mobile-tab-bar', RUNE_DEFAULT);

    for (const id of ['home', 'music', 'chat', 'calendar', 'collapse']) {
      await expectCursor(page, `[data-tab-id='${id}']`, RUNE_POINTER);
    }

    await page.locator("[data-tab-id='collapse']").hover();
    await page.screenshot({ path: `e2e/screenshots/rune-cursor-phase1.1-dock-after-${testInfo.project.name}.png` });
    await page.locator("[data-tab-id='collapse']").click();
    await expectCursor(page, '.mobile-dock-reveal', RUNE_POINTER);
    await page.locator('.mobile-dock-reveal').click();
    await expect(page.locator('.mobile-tab-bar')).toBeVisible();

    await page.locator("[data-tab-id='music']").click();
    await expect(page).toHaveURL(/\/music/);
    await forceFinePointerCssInHeadless(page);
    await expectCursor(page, 'body', RUNE_DEFAULT);
    await expectCursor(page, "[data-tab-id='music']", RUNE_POINTER);

    expectClean(errors.pageErrors, errors.consoleErrors);
    await expectNoUnhandled(page);
  });

  test('covers header, CTA, portal actions, loading and text contracts', async ({ page }) => {
    const errors = collectErrors(page);
    await openApp(page);

    await expectCursor(page, '.system-top-bar button:visible', RUNE_POINTER);
    await expectCursor(page, '.rune-world-hotspot', RUNE_POINTER);

    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);

    await page.evaluate(() => {
      const probe = document.createElement('section');
      probe.id = 'cursor-portal-probe';
      probe.innerHTML = '<button>Portal action</button><select><option>Dropdown</option></select><input value="Text"><div data-rune-cursor="wait" aria-busy="true">Loading</div>';
      document.body.append(probe);
    });
    await expectCursor(page, '#cursor-portal-probe button', RUNE_POINTER);
    await expectCursor(page, '#cursor-portal-probe select', RUNE_POINTER);
    await expect(page.locator('#cursor-portal-probe input')).toHaveCSS('cursor', 'text');
    await expectCursor(page, '#cursor-portal-probe [aria-busy=true]', 'rune-cursor-wait');
    expect(await page.locator('.rune-cursor-trail').evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('none');

    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    }));
    expect(overflow.x).toBeLessThanOrEqual(0);
    expect(overflow.y).toBeLessThanOrEqual(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
    await expectNoUnhandled(page);
  });

  test('keeps route-wide coverage on Chat, Calendar and Settings', async ({ page }) => {
    const errors = collectErrors(page);
    for (const path of ['/chat', '/calendar', '/settings']) {
      await openApp(page, path);
      await expectCursor(page, 'body', RUNE_DEFAULT);
      await expectCursor(page, '.system-top-bar button:visible', RUNE_POINTER);
      const control = page.locator('main button:not(:disabled), main a[href], main [role=button]').first();
      if (await control.isVisible().catch(() => false)) {
        expect(await control.evaluate((element) => getComputedStyle(element).cursor)).toContain(RUNE_POINTER);
      }
    }
    expectClean(errors.pageErrors, errors.consoleErrors);
    await expectNoUnhandled(page);
  });
});

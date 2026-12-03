import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

async function boot(page: Page, path: string, viewport = VIEWPORTS[1]) {
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto(path);
  await prepareInteractiveApp(page);
}

test('calendar uses app-main as its only vertical scroll owner at every required viewport', async ({ page }) => {
  const errors = collectErrors(page);
  for (const viewport of VIEWPORTS) {
    await boot(page, '/calendar', viewport);
    await expect(page.locator('.timehub-title-block h1')).toBeVisible();
    await expect(page.getByText('加入這一天')).toHaveCount(0);
    await expect(page.locator('.calendar-day-canvas-shell.is-compact')).toHaveCount(0);
    // Dropped: `.timehub-tabs` — the top Calendar tab bar was retired in Phase C0
    // and no longer exists anywhere in `src` (only dead CSS rules remain). This
    // test's subject is the vertical scroll owner, and the tab bar's presence was
    // incidental to it; the Day Inspector utility rail that replaced it is
    // asserted in calendar-c3-interaction-presentation.spec.ts.

    const geometry = await page.evaluate(() => {
      const main = document.querySelector<HTMLElement>('.app-main')!;
      const shell = document.querySelector<HTMLElement>('#app')!;
      const verticalOwners = [...document.querySelectorAll<HTMLElement>('#calendar-view *')]
        .filter((element) => {
          const style = getComputedStyle(element);
          return ['auto', 'scroll'].includes(style.overflowY) && element.scrollHeight > element.clientHeight + 1;
        })
        .map((element) => element.className);
      return {
        mainOverflowY: getComputedStyle(main).overflowY,
        verticalOwners,
        horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        shell: shell.getBoundingClientRect().toJSON(),
      };
    });
    expect(geometry.mainOverflowY).toBe('auto');
    expect(geometry.verticalOwners).toEqual([]);
    expect(geometry.horizontalOverflow).toBe(false);
    // Calendar Phase 3A-1 widened the frame for /calendar only:
    // mobile-shell.css — `@media (min-width: 1024px) { #app.app--calendar-wide
    // { width: min(100%, 1280px); max-width: 1280px; } }`. Every other route
    // keeps the canonical 430px phone frame at any viewport, and /calendar keeps
    // it below 1024px. The old flat `<= 432` predates that widening.
    const shellCap = viewport.width >= 1024 ? 1280 : 432;
    expect(geometry.shell.width).toBeLessThanOrEqual(shellCap);
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('provider editor follows the one shell overlay contract without mutating Dock preference', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, '/settings/advanced/providers');
  await page.evaluate(() => localStorage.setItem('lunartide-dock-preferences', JSON.stringify({ state: { manuallyCollapsed: false, dockScale: 'large' }, version: 0 })));
  const dockPreference = await page.evaluate(() => localStorage.getItem('lunartide-dock-preferences'));
  await page.getByRole('button', { name: '新增提供者' }).click();

  const overlay = page.locator('[data-mobile-overlay-layer="fullscreen"]');
  await expect(overlay).toHaveCount(1);
  await expect(page.locator('.app-workspace')).toHaveAttribute('inert', '');
  await expect(page.locator('.mobile-dock-host')).toHaveCSS('visibility', 'hidden');
  await expect(page.getByRole('button', { name: '測試連線' })).toBeDisabled();
  await expect(page.getByText('需要：API Key')).toBeVisible();
  await expect(page.locator('.pcw-footer').getByRole('button', { name: '新增提供者' })).toBeVisible();

  const geometry = await page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>('#app')!.getBoundingClientRect();
    const layer = document.querySelector<HTMLElement>('.mobile-shell-overlay')!.getBoundingClientRect();
    const body = document.querySelector<HTMLElement>('.pcw-body')!;
    const providerGridCount = document.querySelectorAll('.pcw-type-grid,.pcw-type-btn').length;
    const scrollers = [...document.querySelectorAll<HTMLElement>('.pcw-shell *')].filter((el) => {
      const style = getComputedStyle(el);
      return ['auto', 'scroll'].includes(style.overflowY) && el.scrollHeight > el.clientHeight + 1;
    });
    return {
      shell: shell.toJSON(), layer: layer.toJSON(), providerGridCount,
      bodyIsOnlyScroller: scrollers.length <= 1 && (!scrollers.length || scrollers[0] === body),
    };
  });
  expect(geometry.layer.x).toBeCloseTo(geometry.shell.x, 0);
  expect(geometry.layer.width).toBeCloseTo(geometry.shell.width, 0);
  expect(geometry.layer.height).toBeCloseTo(geometry.shell.height, 0);
  expect(geometry.providerGridCount).toBe(0);
  expect(geometry.bodyIsOnlyScroller).toBe(true);

  // `.pcw-header` / `.pcw-footer` are `position: sticky` unconditionally in
  // ProviderConfigWindow.css — there is no @supports and no media override, so
  // the contract is simply "sticky". But that CSS reaches the document as a
  // lazily-injected Vite dev-mode <style> tag, and under WebKit the tag can be
  // present in <head> while not yet registered as a stylesheet (WebKit does not
  // expose an empty/unparsed <style> in `document.styleSheets`), so a single
  // immediate `getComputedStyle` read can legitimately observe the initial
  // `static`. Poll instead of sampling once. The expected value is unchanged and
  // still exact, so a genuine regression to `static` still fails — this removes
  // a measurement race, it does not relax the contract.
  const readChromePosition = () =>
    page.evaluate(() => {
      const read = (selector: string) => {
        const el = document.querySelector<HTMLElement>(selector);
        return el ? getComputedStyle(el).position : 'missing';
      };
      return `${read('.pcw-header')}/${read('.pcw-footer')}`;
    });
  await expect.poll(readChromePosition, { timeout: 10_000 }).toBe('sticky/sticky');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-dock-preferences'))).toBe(dockPreference);

  await page.evaluate(() => window.dispatchEvent(new CustomEvent('tidebound:open-quick')));
  await expect(page.locator('[data-mobile-overlay-layer]')).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: '新增提供者' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'TIDEBOUND 快捷面板' })).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('app-owned edge controls and CLAWD stay inside the centered shell without intersections', async ({ page }) => {
  const errors = collectErrors(page);
  for (const viewport of VIEWPORTS) {
    await boot(page, '/calendar', viewport);
    const result = await page.evaluate(() => {
      const overlap = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const shell = document.querySelector<HTMLElement>('#app')!.getBoundingClientRect();
      const controls = [...document.querySelectorAll<HTMLElement>('button,a,input,select,textarea,[role="button"]')]
        .filter((element) => {
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0 && ['fixed', 'absolute'].includes(style.position);
        });
      const outside = controls.filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.left < shell.left - 1 || rect.right > shell.right + 1 || rect.top < shell.top - 1 || rect.bottom > shell.bottom + 1;
      }).map((element) => element.className || element.getAttribute('aria-label') || element.tagName);
      const pet = document.querySelector<HTMLElement>('.companion-pet');
      const petRect = pet && getComputedStyle(pet).visibility !== 'hidden' ? pet.getBoundingClientRect() : null;
      const interactive = [...document.querySelectorAll<HTMLElement>('#calendar-view button,#calendar-view input,.mobile-tab-bar button,.system-top-bar button')]
        .filter((element) => element !== pet && element.offsetParent !== null);
      const intersections = petRect ? interactive.filter((element) => overlap(petRect, element.getBoundingClientRect())).map((element) => element.getAttribute('aria-label') || element.textContent?.trim() || element.className) : [];
      return { outside, intersections, hasLegacyOrb: Boolean(document.querySelector('.tidebound-orb,.mfl-button,[data-testid="focus-orb"]')), horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    });
    expect(result.outside).toEqual([]);
    expect(result.intersections).toEqual([]);
    expect(result.hasLegacyOrb).toBe(false);
    expect(result.horizontalOverflow).toBe(false);
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});

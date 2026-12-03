import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/rune-utility-settings-compact-closure';

function collectRuntimeErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror:${error.message}`));
  return errors;
}

async function ready(page: Page, route = '/', width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    (window as typeof window & { __compactUnhandled?: string[] }).__compactUnhandled = [];
    window.addEventListener('unhandledrejection', event => {
      (window as typeof window & { __compactUnhandled: string[] }).__compactUnhandled.push(String(event.reason));
    });
  });
  await unlockWithDefaults(page);
  await page.goto(route);
  await prepareInteractiveApp(page);
}

async function expectRuntimeClean(page: Page, errors: string[]) {
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as typeof window & { __compactUnhandled?: string[] }).__compactUnhandled ?? [])).toEqual([]);
}

test('Rune uses compact hierarchy, circular keyboard focus and panel-open collapse', async ({ page }) => {
  const errors = collectRuntimeErrors(page);
  await ready(page);

  const host = page.getByTestId('rune-orb-host');
  const main = page.locator('.rune-orb');
  await expect(host).toHaveAttribute('data-presentation-mode', 'closed');
  await main.focus();
  await page.keyboard.press('Enter');
  await expect(host).toHaveAttribute('data-presentation-mode', 'expanded');
  await expect(page.locator('.rune-utility-action')).toHaveCount(5);
  await page.waitForTimeout(240);

  const expanded = await page.evaluate(() => {
    const visual = (selector: string) => document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
    const mainHit = visual('.rune-orb');
    const mainVisual = visual('.rune-orb__bead');
    const childHits = [...document.querySelectorAll<HTMLElement>('.rune-utility-action')].map(node => node.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    const childVisuals = [...document.querySelectorAll<HTMLElement>('.rune-utility-action__hit')].map(node => node.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    return {
      mainHit: mainHit.width,
      mainVisual: mainVisual.width,
      childHit: childHits[0].width,
      childVisual: childVisuals[0].width,
      gap: childVisuals[1].top - childVisuals[0].bottom,
    };
  });
  expect(expanded.mainHit).toBeGreaterThanOrEqual(46);
  expect(expanded.mainVisual).toBeGreaterThanOrEqual(39);
  expect(expanded.mainVisual).toBeLessThanOrEqual(41);
  expect(expanded.childHit).toBeGreaterThanOrEqual(44);
  expect(expanded.childVisual).toBeGreaterThanOrEqual(30);
  expect(expanded.childVisual).toBeLessThanOrEqual(32);
  expect(expanded.gap).toBeGreaterThanOrEqual(6);
  expect(expanded.gap).toBeLessThanOrEqual(8);

  const apps = page.getByRole('menuitem', { name: '開啟應用' });
  await apps.focus();
  const focus = await apps.evaluate((node) => {
    const button = getComputedStyle(node);
    const bead = getComputedStyle(node.querySelector('.rune-utility-action__hit')!);
    return { outlineStyle: button.outlineStyle, outlineWidth: button.outlineWidth, borderRadius: bead.borderRadius, boxShadow: bead.boxShadow };
  });
  expect(focus.outlineStyle === 'none' || focus.outlineWidth === '0px').toBe(true);
  expect(focus.borderRadius).toBe('50%');
  expect(focus.boxShadow).not.toBe('none');
  await page.screenshot({ path: `${EVIDENCE}/rune-expanded-circular-focus.png`, fullPage: true });

  await page.keyboard.press('Enter');
  await expect(page.getByTestId('rune-app-launcher')).toBeVisible();
  await expect(host).toHaveAttribute('data-presentation-mode', 'child-panel-open');
  await expect(page.locator('.rune-utility-action')).toHaveCount(1);
  await expect(page.getByRole('menuitem', { name: '開啟應用' })).toBeVisible();
  const launcher = await page.evaluate(() => ({
    panel: document.querySelector('.rune-app-launcher-panel')!.getBoundingClientRect().width,
    items: [...document.querySelectorAll<HTMLElement>('.rune-app-launcher__item')].map(node => node.getBoundingClientRect().height),
    close: document.querySelector('.rune-app-launcher__close')!.getBoundingClientRect().width,
  }));
  expect(launcher.panel).toBeGreaterThanOrEqual(320);
  expect(launcher.panel).toBeLessThanOrEqual(360);
  expect(launcher.items.every(height => height >= 58 && height <= 64)).toBe(true);
  expect(launcher.close).toBeGreaterThanOrEqual(34);
  expect(launcher.close).toBeLessThanOrEqual(38);
  await page.screenshot({ path: `${EVIDENCE}/rune-apps-panel-compact.png`, fullPage: true });

  await page.getByRole('button', { name: '關閉應用選單' }).click();
  await expect(host).toHaveAttribute('data-presentation-mode', 'expanded');
  await expect(page.locator('.rune-utility-action')).toHaveCount(5);
  await expectRuntimeClean(page, errors);
});

test('Single entry: rest shows only the master orb; actions appear only after opening; outside click collapses', async ({ page }) => {
  const errors = collectRuntimeErrors(page);
  await ready(page);

  const host = page.getByTestId('rune-orb-host');
  const main = page.locator('.rune-orb');
  await expect(host).toHaveAttribute('data-presentation-mode', 'closed');
  // rest state: exactly one master orb, zero persistent action balls
  await expect(main).toBeVisible();
  await expect(page.locator('.rune-utility-action')).toHaveCount(0);

  // click the orb → compact ball actions appear (small circles, never a card as first layer)
  await main.click();
  await expect(host).toHaveAttribute('data-presentation-mode', 'expanded');
  await expect(page.locator('.rune-utility-action')).toHaveCount(5);
  const shapes = await page.evaluate(() => {
    const hits = [...document.querySelectorAll<HTMLElement>('.rune-utility-action__hit')];
    return {
      allCircles: hits.every((node) => getComputedStyle(node).borderRadius === '50%'),
      insideCard: hits.some((node) => Boolean(node.closest('.rune-app-launcher-panel'))),
    };
  });
  expect(shapes.allCircles).toBe(true);
  expect(shapes.insideCard).toBe(false);

  // click outside → collapse back to the single orb
  await page.mouse.click(600, 200);
  await expect(host).toHaveAttribute('data-presentation-mode', 'closed');
  await expect(page.locator('.rune-utility-action')).toHaveCount(0);

  // click the main orb again opens; clicking it once more collapses
  await main.click();
  await expect(host).toHaveAttribute('data-presentation-mode', 'expanded');
  await main.click();
  await expect(host).toHaveAttribute('data-presentation-mode', 'closed');

  // keyboard: Enter opens; Escape collapses and returns focus to the master orb
  await main.focus();
  await page.keyboard.press('Enter');
  await expect(host).toHaveAttribute('data-presentation-mode', 'expanded');
  await page.keyboard.press('Escape');
  await expect(host).toHaveAttribute('data-presentation-mode', 'closed');
  await expect(main).toBeFocused();

  await expectRuntimeClean(page, errors);
});

test('Settings root is a compact 430px launcher with true safe bounds', async ({ page }) => {
  const errors = collectRuntimeErrors(page);
  await ready(page, '/settings');
  await expect(page.locator('.settings-entry-card')).toHaveCount(8);

  const geometry = await page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>('.settings-entry-card')].map(node => node.getBoundingClientRect());
    const app = document.querySelector('#app')!.getBoundingClientRect();
    const header = document.querySelector('.settings-shared-header')!.getBoundingClientRect();
    const back = document.querySelector('.settings-back-button')!.getBoundingClientRect();
    const titleStyle = getComputedStyle(document.querySelector('.settings-shared-header h1')!);
    const descriptionStyle = getComputedStyle(document.querySelector('.settings-shared-header-copy p')!);
    const orb = document.querySelector('.rune-orb__bead')!.getBoundingClientRect();
    const intersects = (a: DOMRect, b: DOMRect) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
    const scroll = document.querySelector('.settings-grid-scroll')!;
    const scrollStyle = getComputedStyle(scroll);
    return {
      appWidth: app.width,
      cardHeights: cards.map(card => card.height),
      columns: Math.abs(cards[0].top - cards[1].top) < 2 && cards[1].left > cards[0].right,
      headerHeight: header.height,
      back: { width: back.width, height: back.height },
      title: parseFloat(titleStyle.fontSize),
      description: parseFloat(descriptionStyle.fontSize),
      overflow: document.documentElement.scrollWidth > innerWidth,
      orbOverlap: cards.some(card => intersects(orb, card)),
      registeredBounds: [...document.querySelectorAll<HTMLElement>('[data-pet-safe-region="settings-entry"]')].every(node => {
        const rect = node.getBoundingClientRect();
        return rect.width < app.width && rect.height < app.height;
      }),
      scroll: { overflowY: scrollStyle.overflowY, scrollbarColor: scrollStyle.scrollbarColor },
    };
  });
  expect(geometry.appWidth).toBe(430);
  expect(geometry.columns).toBe(true);
  expect(geometry.cardHeights.every(height => height >= 96 && height <= 108)).toBe(true);
  expect(geometry.back).toEqual({ width: 44, height: 44 });
  expect(geometry.title).toBeGreaterThanOrEqual(32);
  expect(geometry.title).toBeLessThanOrEqual(36);
  expect(geometry.description).toBeGreaterThanOrEqual(13);
  expect(geometry.description).toBeLessThanOrEqual(14);
  expect(geometry.overflow).toBe(false);
  expect(geometry.orbOverlap).toBe(false);
  expect(geometry.registeredBounds).toBe(true);
  expect(geometry.scroll.overflowY).toBe('auto');
  await expect(page.locator('[data-settings-entry="data"]')).toContainText('資料與儲存');
  await page.screenshot({ path: `${EVIDENCE}/settings-root-430-compact.png`, fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${EVIDENCE}/settings-root-390-no-overflow.png`, fullPage: true });
  await expectRuntimeClean(page, errors);
});

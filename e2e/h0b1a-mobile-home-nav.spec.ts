import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };
type Geometry = {
  viewport: number;
  nav: Rect;
  slots: number[];
  buttons: Array<{ id: string; rect: Rect; label: Rect | null; labelFits: boolean; centerTarget: string | null }>;
  pet: Rect | null;
  horizontalOverflow: number;
  safeBottom: number;
};

async function boot(page: Page, width: number, height: number, scale: 'small' | 'medium' | 'large' = 'medium') {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.addInitScript((dockScale) => {
    localStorage.setItem('lunartide-dock-preferences', JSON.stringify({ state: { manuallyCollapsed: false, dockScale }, version: 0 }));
    (window as Window & { __h0bNavUnhandled?: string[] }).__h0bNavUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __h0bNavUnhandled?: string[] }).__h0bNavUnhandled!.push(String(event.reason));
    });
  }, scale);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.locator('.mobile-tab-bar')).toBeVisible();
  await expect(page.locator('.mobile-tab-bar')).toHaveAttribute('data-dock-scale', scale);
}

async function measure(page: Page): Promise<Geometry> {
  return page.evaluate(() => {
    const rect = (node: Element): Rect => {
      const r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const nav = document.querySelector<HTMLElement>('.mobile-tab-bar')!;
    const row = nav.querySelector<HTMLElement>('.mobile-tab-bar__items')!;
    const pet = document.querySelector<HTMLElement>('.companion-pet');
    const buttons = Array.from(row.querySelectorAll<HTMLButtonElement>('button')).map((button) => {
      const bounds = rect(button);
      const label = button.querySelector<HTMLElement>('.mobile-tab-bar__label');
      const labelBounds = label ? rect(label) : null;
      const center = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
      return {
        id: button.dataset.tabId!, rect: bounds, label: labelBounds,
        labelFits: !labelBounds || (labelBounds.left >= bounds.left && labelBounds.right <= bounds.right),
        centerTarget: center?.closest<HTMLButtonElement>('button')?.dataset.tabId ?? null,
      };
    });
    return {
      viewport: innerWidth,
      nav: rect(nav),
      slots: getComputedStyle(row).gridTemplateColumns.split(' ').map(Number.parseFloat),
      buttons,
      pet: pet ? rect(pet) : null,
      horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
      safeBottom: Number.parseFloat(getComputedStyle(nav).bottom),
    };
  });
}

function overlap(a: Rect, b: Rect) {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}

for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
  test(`${width}px five-slot nav has independent hit boxes and no companion collision`, async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await boot(page, width, height);
    const geometry = await measure(page);
    await testInfo.attach(`nav-${width}`, { body: Buffer.from(JSON.stringify(geometry, null, 2)), contentType: 'application/json' });

    expect(geometry.buttons.map(({ id }) => id)).toEqual(['home', 'music', 'chat', 'calendar', 'collapse']);
    expect(geometry.slots).toHaveLength(5);
    expect(geometry.nav.width).toBeLessThanOrEqual(width);
    expect(geometry.safeBottom).toBeGreaterThanOrEqual(6);
    expect(geometry.horizontalOverflow).toBe(0);
    for (const button of geometry.buttons) {
      expect(button.rect.width, `${button.id} width`).toBeGreaterThanOrEqual(44);
      expect(button.rect.height, `${button.id} height`).toBeGreaterThanOrEqual(44);
      expect(button.labelFits, `${button.id} label fits its slot`).toBe(true);
      expect(button.centerTarget, `${button.id} center is independently hit-testable`).toBe(button.id);
      expect(button.rect.bottom).toBeLessThanOrEqual(height - geometry.safeBottom + 1);
    }
    for (let i = 0; i < geometry.buttons.length; i++) {
      for (let j = i + 1; j < geometry.buttons.length; j++) {
        expect(overlap(geometry.buttons[i].rect, geometry.buttons[j].rect), `${geometry.buttons[i].id}/${geometry.buttons[j].id} overlap`).toBe(0);
      }
    }
    const orb = geometry.buttons[2].rect;
    expect(geometry.buttons[1].rect.right).toBeLessThanOrEqual(orb.left - 3);
    expect(orb.right).toBeLessThanOrEqual(geometry.buttons[3].rect.left - 3);
    if (geometry.pet) {
      for (const id of ['chat', 'calendar', 'collapse']) {
        const button = geometry.buttons.find((item) => item.id === id)!;
        expect(overlap(geometry.pet, button.rect), `companion/${id} overlap`).toBe(0);
      }
    }
    expectClean(errors.pageErrors, errors.consoleErrors);
    expect(await page.evaluate(() => (window as Window & { __h0bNavUnhandled?: string[] }).__h0bNavUnhandled ?? [])).toEqual([]);
  });
}

for (const scale of ['small', 'large'] as const) {
  test(`360px ${scale} preference keeps independent 44px targets`, async ({ page }) => {
    await boot(page, 360, 800, scale);
    const geometry = await measure(page);
    expect(geometry.horizontalOverflow).toBe(0);
    for (const button of geometry.buttons) {
      expect(button.rect.width).toBeGreaterThanOrEqual(44);
      expect(button.rect.height).toBeGreaterThanOrEqual(44);
      expect(button.centerTarget).toBe(button.id);
    }
    for (let i = 0; i < geometry.buttons.length; i++) {
      for (let j = i + 1; j < geometry.buttons.length; j++) {
        expect(overlap(geometry.buttons[i].rect, geometry.buttons[j].rect)).toBe(0);
      }
    }
  });
}

test('a simulated 24px bottom inset keeps all five actions above the safe region', async ({ page }) => {
  await boot(page, 390, 844);
  await page.locator('.mobile-tab-bar').evaluate((node) => {
    (node as HTMLElement).style.setProperty('--mtb-bottom-offset', '30px');
  });
  const geometry = await measure(page);
  expect(geometry.safeBottom).toBe(30);
  for (const button of geometry.buttons) {
    expect(button.rect.bottom).toBeLessThanOrEqual(844 - 30 + 1);
  }
});

test('routes, Orb, collapse and Daily Status keep their owners', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, 390, 844);
  const dock = page.getByRole('navigation', { name: '主要導航' });
  await dock.getByRole('button', { name: 'Music' }).click();
  await expect(page).toHaveURL(/\/music$/);
  await dock.getByRole('button', { name: 'Home' }).click();
  await expect(page).toHaveURL(/\/$/);
  await dock.getByRole('button', { name: '聊天' }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await dock.getByRole('button', { name: 'Home' }).click();
  await dock.getByRole('button', { name: 'Calendar' }).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await dock.getByRole('button', { name: 'Home' }).click();
  await dock.getByRole('button', { name: '收合導覽列' }).click();
  await expect(dock).toHaveCount(0);
  await page.getByRole('button', { name: '展開導覽列' }).click();
  await expect(dock).toBeVisible();

  await page.getByTestId('top-utility-main').click();
  const panel = page.locator('.dt-window, .dt-sheet');
  await expect(panel).toBeVisible();
  // C.2: the month calendar is permanent content — the history toggle is gone.
  await expect(panel.getByRole('button', { name: '查看歷史' })).toHaveCount(0);
  await expect(panel.getByTestId('report-calendar')).toBeVisible();
  await expect(page.getByTestId('report-stats')).toBeVisible();
  await expect(page.getByTestId('report-growth-open')).toHaveCount(0);
  await expect(page.getByTestId('report-growth-sheet')).toHaveCount(0);
  await expect(page.getByTestId('report-progression')).toHaveCount(0);
  await expect(page.locator('.dt-dock-content')).not.toContainText(/成長|潮階|月印餘額|Lv[1-9]/);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

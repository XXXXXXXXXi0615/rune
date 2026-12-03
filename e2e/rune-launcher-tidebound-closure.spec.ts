import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Launcher × TIDEBOUND sheet reachability.
 *
 * The TIDEBOUND quick panel is a shell-portaled sheet. It previously declared
 * neither `aria-modal` nor any pet-safe region, so the reserved-region resolver
 * could not see it and floating controls once intercepted the panel's controls.
 *
 * Contract under test (surface ownership, not suppression):
 *  - the quick panel declares the canonical modal-sheet semantics
 *    (`role="dialog"` + `aria-modal="true"`) like every sibling shell sheet;
 *  - the panel surface and each of its interactive controls declare the canonical
 *    `data-pet-safe-region` contract, so the reserved-region owner keeps the pet
 *    off them;
 *  - therefore no TIDEBOUND control is ever covered, and the close control is
 *    always hit-testable.
 */
const MATRIX = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

const ORB_POSITION_KEY = 'lunartide-rune-orb-position-v1';

async function boot(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
}

async function openTidebound(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('tidebound:open-quick', { detail: { task: 'collision debt' } })));
  await expect(page.getByTestId('tidebound-quick-panel')).toBeVisible();
  await page.waitForTimeout(300);
}

/** Every on-screen control must be hit-testable at its centre. */
async function assertControlsReachable(page: Page, label: string) {
  const report = await page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>('[data-testid="tidebound-quick-panel"]')!;
    const controls = [...panel.querySelectorAll<HTMLElement>('button, input')].filter((node) => {
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && box.width > 0 && box.height > 0;
    });
    // The sheet scrolls internally; only controls currently on screen can be hit-tested.
    const panelBox = panel.getBoundingClientRect();
    const onScreen = controls.filter((node) => {
      const box = node.getBoundingClientRect();
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      return cx >= panelBox.left && cx <= panelBox.right && cy >= panelBox.top && cy <= panelBox.bottom
        && cx >= 0 && cy >= 0 && cx <= window.innerWidth && cy <= window.innerHeight;
    });
    const blocked = onScreen.filter((node) => {
      const box = node.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return !(top === node || node.contains(top as Node));
    }).map((node) => node.getAttribute('aria-label') || node.textContent?.trim().slice(0, 12) || 'control');
    return {
      ariaModal: panel.getAttribute('aria-modal'),
      petSafeSurface: panel.getAttribute('data-pet-safe-region'),
      petSafeDescendants: panel.querySelectorAll('[data-pet-safe-region]').length,
      controlCount: controls.length,
      onScreenCount: onScreen.length,
      legacyOrbCount: document.querySelectorAll('[data-testid="rune-orb-host"]').length,
      blocked,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      dock: Boolean(document.querySelector('.mobile-tab-bar')),
      island: Boolean(document.querySelector('[data-testid="top-utility-island"]')),
    };
  });

  expect(report.ariaModal, `${label}: modal-sheet semantics`).toBe('true');
  expect(report.petSafeSurface, `${label}: surface declares the pet-safe contract`).toBe('interactive');
  expect(report.petSafeDescendants, `${label}: controls declare the pet-safe contract`).toBe(report.controlCount);
  expect(report.controlCount, `${label}: controls present`).toBeGreaterThan(0);
  expect(report.onScreenCount, `${label}: on-screen controls present`).toBeGreaterThan(0);
  expect(report.blocked, `${label}: controls uncovered`).toEqual([]);
  expect(report.legacyOrbCount, `${label}: retired Orb absent`).toBe(0);
  expect(report.overflow, `${label}: no horizontal overflow`).toBe(0);
  return report;
}

for (const { width, height } of MATRIX) {
  test(`${width}: TIDEBOUND controls stay clickable with the retired Orb absent`, async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, width, height);
    await openTidebound(page);
    const idle = await assertControlsReachable(page, `idle ${width}`);

    // the close control is actionable, not merely uncovered
    await page.getByTestId('tidebound-quick-panel').getByRole('button', { name: '關閉 TIDEBOUND 快捷面板' }).click();
    await expect(page.getByTestId('tidebound-quick-panel')).toHaveCount(0);

    // active-session layout (the originally failing state)
    await openTidebound(page);
    await page.getByTestId('tidebound-quick-panel').getByRole('button', { name: '開始這一輪' }).click();
    await expect(page.getByTestId('tidebound-quick-panel')).toContainText('專注中');
    await assertControlsReachable(page, `active ${width}`);
    expect(await page.getByTestId('tidebound-quick-panel').getByRole('button', { name: '關閉 TIDEBOUND 快捷面板' }).isEnabled()).toBe(true);
    await page.getByTestId('tidebound-quick-panel').getByRole('button', { name: '關閉 TIDEBOUND 快捷面板' }).click();
    await expect(page.getByTestId('tidebound-quick-panel')).toHaveCount(0);

    // the rest of the shell is untouched by the closure
    expect(idle.island, 'top utility island present').toBe(true);
    expect(idle.dock, 'dock present').toBe(true);

    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('legacy Orb position bytes survive the TIDEBOUND sheet without a runtime Orb', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await unlockWithDefaults(page);
  await page.addInitScript(({ key }) => {
    localStorage.setItem(key, JSON.stringify({ edge: 'left', normalizedY: 0.35 }));
  }, { key: ORB_POSITION_KEY });
  await page.goto('/');
  await prepareInteractiveApp(page);

  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  const before = await page.evaluate((key) => localStorage.getItem(key), ORB_POSITION_KEY);

  await openTidebound(page);
  await page.getByTestId('tidebound-quick-panel').getByRole('button', { name: '開始這一輪' }).click();
  await assertControlsReachable(page, 'persistence');
  await page.getByTestId('tidebound-quick-panel').getByRole('button', { name: '關閉 TIDEBOUND 快捷面板' }).click();
  await expect(page.getByTestId('tidebound-quick-panel')).toHaveCount(0);
  await page.waitForTimeout(300);

  // The legacy key remains intact; no Orb is resurrected by the sheet.
  expect(await page.evaluate((key) => localStorage.getItem(key), ORB_POSITION_KEY)).toBe(before);
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);

  expectClean(errors.pageErrors, errors.consoleErrors);
});

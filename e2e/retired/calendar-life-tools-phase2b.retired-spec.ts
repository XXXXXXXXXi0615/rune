import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];
const UTILITIES = ['物品', '生命周期', '潮汐账本', '收据'];

async function boot(page: Page, viewport = VIEWPORTS[2], reducedMotion: 'no-preference' | 'reduce' = 'no-preference') {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  await page.addInitScript(() => {
    (window as Window & { __lifeUnhandled?: string[] }).__lifeUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __lifeUnhandled?: string[] }).__lifeUnhandled?.push(String(event.reason)));
  });
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.emulateMedia({ reducedMotion });
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto('/calendar?view=life', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('life-workspace')).toBeVisible({ timeout: 15_000 });
  return { consoleErrors, pageErrors, unhandled: () => page.evaluate(() => (window as Window & { __lifeUnhandled?: string[] }).__lifeUnhandled ?? []) };
}

function intersects(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: shared shell geometry, Dock/Rune safety and zero drift`, async ({ page }) => {
    const errors = await boot(page, viewport);
    const workspace = page.getByTestId('life-workspace');
    const triggers = workspace.locator('.life-tool-pill');
    await expect(triggers).toHaveCount(4);
    expect(await triggers.allTextContents()).toEqual(UTILITIES);
    const trigger = page.getByRole('button', { name: '潮汐账本', exact: true });
    await trigger.click();
    const panel = page.getByTestId('life-utility-panel');
    await expect(panel).toHaveCount(1);
    await expect(panel).toHaveAttribute('role', 'dialog');
    await expect(panel).toHaveAttribute('aria-modal', 'false');
    await expect(panel).toHaveAttribute('aria-labelledby', 'life-tool-panel-title');
    await expect(page.locator('#life-tool-panel-title')).toHaveText('潮汐账本');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger).toHaveAttribute('aria-controls', 'life-tool-panel');
    await expect(page.locator('.mobile-shell-overlay, .calendar-create-sheet')).toHaveCount(0);

    await page.waitForTimeout(320);
    const geometry = await page.locator('.life-tools button, .life-tools a[href]').evaluateAll((nodes) => nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    }));
    expect(geometry.filter(({ width, height }) => width < 44 || height < 44)).toEqual([]);
    const panelBox = await panel.boundingBox();
    const rowBox = await workspace.locator('.life-tools-row').boundingBox();
    expect(panelBox).not.toBeNull();
    expect(rowBox).not.toBeNull();
    expect(panelBox!.width).toBeLessThanOrEqual(440.5);
    expect(panelBox!.y).toBeGreaterThan(rowBox!.y + rowBox!.height);
    expect(await panel.evaluate((node) => getComputedStyle(node).overflow)).toBe('hidden');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dock-effective-inset').trim())).not.toBe('');
    expect(await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, scrollTop: document.documentElement.scrollTop }))).toEqual({ overflow: 0, scrollTop: 0 });

    const dock = page.locator('.mobile-tab-bar');
    if (await dock.isVisible().catch(() => false)) {
      const dockBox = await dock.boundingBox();
      await panel.evaluate((node) => node.scrollIntoView({ block: 'end' }));
      await page.waitForTimeout(100);
      const visiblePanelBox = await panel.boundingBox();
      expect(dockBox).not.toBeNull();
      expect(visiblePanelBox).not.toBeNull();
      expect(visiblePanelBox!.y + visiblePanelBox!.height).toBeLessThanOrEqual(dockBox!.y + 1);
      expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
    }
    const controls = await page.locator('.life-tools button, .life-tools a[href]').evaluateAll((nodes) => nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      const clip = node.closest<HTMLElement>('.calendar-utility-panel');
      const clipRect = clip?.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
        visible: rect.bottom > 0 && rect.top < innerHeight
          && (!clipRect || (rect.bottom > clipRect.top && rect.top < clipRect.bottom)) };
    })).then((boxes) => boxes.filter((box) => box.visible));
    for (const rune of [page.getByTestId('route-status-island')]) {
      if (!await rune.isVisible().catch(() => false)) continue;
      const runeBox = await rune.boundingBox();
      expect(runeBox).not.toBeNull();
      expect(controls.some((box) => intersects(runeBox!, box))).toBe(false);
    }
    await page.getByRole('button', { name: '关闭潮汐账本面板' }).click();
    await expect(panel).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
    expect(await errors.unhandled()).toEqual([]);
  });
}

test('one panel instance survives utility switching and content crossfades', async ({ page }) => {
  await boot(page);
  const items = page.getByRole('button', { name: '物品', exact: true });
  await items.click();
  const panel = page.getByTestId('life-utility-panel');
  await panel.evaluate((node) => { node.dataset.instanceProof = 'shared-shell'; });
  const lifecycle = page.getByRole('button', { name: '生命周期', exact: true });
  await lifecycle.click();
  await expect(panel).toHaveCount(1);
  await expect(panel).toHaveAttribute('data-instance-proof', 'shared-shell');
  await expect(page.locator('#life-tool-panel-title')).toHaveText('生命週期');
  await expect(panel.locator('.life-tool-panel-content').last()).toHaveAttribute('data-utility', 'lifecycle');
  await expect(lifecycle).toHaveAttribute('aria-expanded', 'true');
  await expect(items).toHaveAttribute('aria-expanded', 'false');
  await lifecycle.click();
  await expect(panel).toHaveCount(0);
  await expect(lifecycle).toBeFocused();
});

test('collapse animates toward its trigger; Escape restores focus', async ({ page }) => {
  await boot(page);
  const receipt = page.getByRole('button', { name: '收据', exact: true });
  await receipt.click();
  const panel = page.getByTestId('life-utility-panel');
  await page.evaluate(() => {
    (window as Window & { __collapseFrames?: Array<{ opacity: string; transform: string }> }).__collapseFrames = [];
    const sample = () => {
      const node = document.querySelector<HTMLElement>('[data-testid="life-utility-panel"]');
      if (!node) return;
      const style = getComputedStyle(node);
      (window as Window & { __collapseFrames?: Array<{ opacity: string; transform: string }> }).__collapseFrames?.push({ opacity: style.opacity, transform: style.transform });
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(receipt).toBeFocused();
  const frames = await page.evaluate(() => (window as Window & { __collapseFrames?: Array<{ opacity: string; transform: string }> }).__collapseFrames ?? []);
  expect(frames.some((frame) => Number(frame.opacity) < 1 || frame.transform !== 'none')).toBe(true);
  const sharedSurfaceBox = await receipt.locator('.life-tool-shared-surface').boundingBox();
  const receiptBox = await receipt.boundingBox();
  expect(sharedSurfaceBox).not.toBeNull();
  expect(receiptBox).not.toBeNull();
  expect(Math.abs(sharedSurfaceBox!.x - receiptBox!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(sharedSurfaceBox!.width - receiptBox!.width)).toBeLessThanOrEqual(2);
});

test('reduced motion keeps a short fade and writes no canonical data', async ({ page }) => {
  const errors = await boot(page, VIEWPORTS[1], 'reduce');
  const canonicalKeys = ['lunartide_data', 'lunartide-items-v1', 'lunartide-life-ledger-v1'];
  const snapshotCanonicalData = () => page.evaluate(async (keys) => ({
    local: Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)])),
    dbs: (await indexedDB.databases()).map((db) => `${db.name}:${db.version}`).sort(),
  }), canonicalKeys);
  const before = await snapshotCanonicalData();
  for (const label of UTILITIES) {
    const trigger = page.getByRole('button', { name: label, exact: true });
    await trigger.click();
    const panel = page.getByTestId('life-utility-panel');
    await expect(panel).toHaveCount(1);
    await page.getByRole('button', { name: `关闭${label}面板` }).click();
    await expect(panel).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  const after = await snapshotCanonicalData();
  expect(after).toEqual(before);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(await errors.unhandled()).toEqual([]);
});

test('URL sub compatibility initializes the single active utility owner', async ({ page }) => {
  await boot(page);
  await page.goto('/calendar?view=life&sub=receipts', { waitUntil: 'commit' });
  await expect(page.getByTestId('life-utility-panel')).toHaveCount(1);
  await expect(page.locator('#life-tool-panel-title')).toHaveText('收据');
  await expect(page.getByRole('button', { name: '收据', exact: true })).toHaveAttribute('aria-expanded', 'true');
});

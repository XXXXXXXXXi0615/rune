import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Home Widget System — Phase 2B: Edit Home.
 *
 * A. long-press empty Home enters edit mode
 * B. long-press interactive child does NOT enter edit mode
 * C. scrolling cancels long-press
 * D. reorder widget via drag
 * E. reorder via keyboard/buttons
 * F–I. preset switching per widget
 * J. hide widget
 * K. restore hidden widget
 * L. cannot hide all widgets
 * M. reset draft
 * N. cancel = byte-identical persistence
 * O. save persists
 * P. reload restores saved order/preset/visibility
 * Q. reduced motion
 * R. 360 / 390 / 430 / 1440
 * S. light / dark
 * T. Dock expanded/collapsed
 * U. Rune Utility collision = 0
 * V. horizontal overflow = 0
 * W. .app-main remains the only Home scroll owner
 * X. runtime errors = 0
 */

const LAYOUT_KEY = 'lunartide-home-widget-layout-v1';
const HOLD_MS = 720;

async function openHome(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('home-widget-stack')).toBeVisible();
  await expect(page.locator('[data-testid="moon-glass-clock"]')).toBeVisible();
}

function stack(page: Page) {
  return page.getByTestId('home-widget-stack');
}

function rows(page: Page) {
  return page.locator('[data-home-widget-row]');
}

async function rowOrder(page: Page): Promise<string[]> {
  return page.locator('[data-home-widget-row]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-widget-id') ?? ''));
}

async function layoutState(page: Page) {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { version?: number; widgets?: Array<{ id: string; order: number; visible: boolean; preset: string }> } };
    return parsed.state ?? null;
  }, LAYOUT_KEY);
}

/** Keys written by unrelated Home hosts (companion pet route presentation,
 *  focus-career timestamps, route usage sessions) that drift on every Home
 *  visit. They are excluded from byte-comparisons so the layout keys are
 *  compared honestly. */
const VOLATILE_KEYS = ['lunartide-companion-pet-v1', 'lunartide-focus-career-v1', 'lunartide-usage'];

function comparable(snapshot: Array<[string, string]>) {
  return snapshot.filter(([key]) => !VOLATILE_KEYS.includes(key));
}

async function storageSnapshot(page: Page) {
  return page.evaluate(() => {
    const entries: Array<[string, string]> = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key === null) continue;
      entries.push([key, localStorage.getItem(key) ?? '']);
    }
    return entries.sort((a, b) => a[0].localeCompare(b[0]));
  });
}

function editBar(page: Page) {
  return page.locator('.hv-edit-bar');
}

async function clickBar(page: Page, name: string) {
  await editBar(page).getByRole('button', { name, exact: true }).click();
}

async function cancelEdit(page: Page) {
  await clickBar(page, '取消');
  await expect(stack(page)).toHaveAttribute('data-home-edit-mode', 'off');
}

/** Finds a genuinely holdable point: inside the stack, in view, on no control. */
async function holdablePoint(page: Page) {
  return page.evaluate(() => {
    const blocked = 'button, a[href], input, select, textarea, summary, label, [role="button"], [role="tab"], [role="switch"], [role="menu"], [data-pet-safe-region], [data-home-edit-no-hold]';
    const node = document.querySelector<HTMLElement>('[data-testid="home-widget-stack"]');
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const top = Math.max(rect.top + 6, Math.round(viewportHeight * 0.1));
    const bottom = Math.min(rect.bottom, viewportHeight - 120);
    for (let y = Math.round(top); y < bottom; y += 10) {
      for (const ratio of [0.18, 0.82, 0.5, 0.32, 0.68]) {
        const x = Math.round(rect.left + rect.width * ratio);
        const element = document.elementFromPoint(x, y);
        if (element && !element.closest(blocked)) return { x, y };
      }
    }
    return null;
  });
}

async function longPressAt(page: Page, point: { x: number; y: number }, hold = HOLD_MS) {
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.waitForTimeout(hold);
  await page.mouse.up();
}

async function longPressEmptyArea(page: Page) {
  const point = await holdablePoint(page);
  expect(point, 'expected a holdable Home area').not.toBeNull();
  await longPressAt(page, point!);
}

async function enterEditViaKeyboard(page: Page) {
  const entry = page.getByRole('button', { name: '編輯首頁' });
  // Focus can be dropped by an unrelated re-render between focus() and the key
  // press (observed in WebKit after the Dock morphs), so the whole path retries.
  await expect(async () => {
    await entry.focus();
    await expect(entry).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(stack(page)).toHaveAttribute('data-home-edit-mode', 'on', { timeout: 1000 });
  }).toPass({ timeout: 10000 });
}

async function openControls(page: Page, id: string) {
  const row = page.locator(`[data-home-widget-row][data-widget-id="${id}"]`);
  await expect(row).toHaveCount(1);
  const toggle = row.locator('.hv-widget-select');
  await toggle.scrollIntoViewIfNeeded();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  return row;
}

async function finishEdit(page: Page) {
  await clickBar(page, '完成');
  await expect(stack(page)).toHaveAttribute('data-home-edit-mode', 'off');
}

test.describe('Edit Home entry', () => {
  test('A. long-press on a safe Home area enters edit mode with zero writes', async ({ page }) => {
    await openHome(page);
    const before = comparable(await storageSnapshot(page));
    expect(await stack(page).getAttribute('data-home-edit-mode')).toBe('off');
    await expect(page.locator('.hv-widget-bar')).toHaveCount(0);

    await longPressEmptyArea(page);

    await expect(stack(page)).toHaveAttribute('data-home-edit-mode', 'on');
    await expect(page.locator('.hv-widget-bar')).toHaveCount(4);
    await expect(page.locator('.hv-edit-bar')).toBeVisible();
    expect(await rowOrder(page)).toEqual(['moon-clock', 'presence', 'pixel-world', 'countdown']);
    await expect(page.locator('[data-home-widget-row][data-widget-id="daily-checkin"]')).toHaveCount(0);
    // Nothing is written just by entering edit mode.
    expect(comparable(await storageSnapshot(page))).toEqual(before);
    expect(await layoutState(page)).toBeNull();
  });

  test('B. long-press on an interactive child never enters edit mode', async ({ page }) => {
    await openHome(page);
    const clock = page.locator('[data-pet-safe-region][data-testid="moon-glass-clock"]');
    await clock.scrollIntoViewIfNeeded();
    const clockBox = (await clock.boundingBox())!;
    await longPressAt(page, { x: clockBox.x + clockBox.width / 2, y: clockBox.y + clockBox.height / 2 });
    await expect(stack(page)).toHaveAttribute('data-home-edit-mode', 'off');

    const avatar = page.getByTestId('char-avatar');
    await avatar.scrollIntoViewIfNeeded();
    const avatarBox = (await avatar.boundingBox())!;
    await longPressAt(page, { x: avatarBox.x + avatarBox.width / 2, y: avatarBox.y + avatarBox.height / 2 });
    await expect(stack(page)).toHaveAttribute('data-home-edit-mode', 'off');
    await expect(page.locator('.hv-widget-bar')).toHaveCount(0);
    // The canonical editor still owns that control.
    await expect(page.getByTestId('char-presence-intro')).toHaveCount(0);
  });

  test('C. scrolling cancels a pending long-press', async ({ page }) => {
    await openHome(page);
    const point = await holdablePoint(page);
    expect(point).not.toBeNull();
    await page.mouse.move(point!.x, point!.y);
    await page.mouse.down();
    await page.waitForTimeout(120);
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(HOLD_MS);
    await page.mouse.up();
    await expect(stack(page)).toHaveAttribute('data-home-edit-mode', 'off');
  });

  test('entry stays reachable without a pointer (keyboard) and exit returns to canonical', async ({ page }) => {
    await openHome(page);
    await enterEditViaKeyboard(page);
    await cancelEdit(page);
    await expect(page.locator('.hv-widget-bar')).toHaveCount(0);
  });
});

test.describe('Reorder', () => {
  test('D. drag reorders the draft, then 完成 persists the order', async ({ page }) => {
    await openHome(page);
    await enterEditViaKeyboard(page);

    const handle = page.locator('[data-widget-id="pixel-world"] .hv-drag-handle');
    await handle.evaluate((node) => node.scrollIntoView({ block: 'center' }));
    const handleBox = (await handle.boundingBox())!;
    const clockBox = (await page.locator('[data-widget-id="moon-clock"]').boundingBox())!;
    const targetY = clockBox.y + 10;
    expect(await handle.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
    })).toBe(true);

    await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(handleBox.x + handleBox.width / 2, targetY, { steps: 12 });
    // Honest preview: the dragged row follows the pointer, others make room.
    const previewTransforms = await rows(page).evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).transform));
    expect(previewTransforms.filter((value) => value !== 'none').length).toBeGreaterThan(1);
    await page.mouse.up();

    expect(await rowOrder(page)).toEqual(['pixel-world', 'moon-clock', 'presence', 'countdown']);
    expect(await layoutState(page)).toBeNull();

    await finishEdit(page);
    const saved = await layoutState(page);
    expect(saved?.widgets?.[0].id).toBe('pixel-world');
    expect(saved?.widgets?.find((widget) => widget.id === 'daily-checkin')).toBeDefined();
    expect(saved?.widgets?.map((widget) => widget.order)).toEqual(saved?.widgets?.map((_, index) => index));
  });

  test('E. keyboard reorder uses the same semantic order model', async ({ page }) => {
    await openHome(page);
    await enterEditViaKeyboard(page);

    const row = await openControls(page, 'pixel-world');
    await row.locator('.hv-ctl', { hasText: '上移' }).click();
    expect(await rowOrder(page)).toEqual(['moon-clock', 'pixel-world', 'presence', 'countdown']);

    await row.locator('.hv-ctl', { hasText: '下移' }).click();
    expect(await rowOrder(page)).toEqual(['moon-clock', 'presence', 'pixel-world', 'countdown']);

    const firstRow = await openControls(page, 'moon-clock');
    await expect(firstRow.locator('.hv-ctl', { hasText: '上移' })).toBeDisabled();
    await expect(page.locator('[data-widget-id="countdown"] .hv-ctl', { hasText: '下移' })).toHaveCount(0);

    // The drag handle is keyboard-operable too, over the same order model.
    const handle = page.locator('[data-widget-id="pixel-world"] .hv-drag-handle');
    await handle.focus();
    await page.keyboard.press('ArrowUp');
    expect(await rowOrder(page)).toEqual(['moon-clock', 'pixel-world', 'presence', 'countdown']);
    await page.keyboard.press('ArrowDown');
    expect(await rowOrder(page)).toEqual(['moon-clock', 'presence', 'pixel-world', 'countdown']);
  });
});

test.describe('Preset switching', () => {
  test('F. Moon Clock switches between 完整 and 精簡 with the same canonical data', async ({ page }) => {
    await openHome(page);
    const clockShell = page.locator('[data-home-widget-id="moon-clock"]');
    await expect(clockShell).toHaveAttribute('data-home-widget-preset', 'large');
    const largeHeight = (await clockShell.boundingBox())!.height;

    await enterEditViaKeyboard(page);
    const row = await openControls(page, 'moon-clock');
    const segmented = row.locator('.rune-segmented');
    await expect(segmented.getByRole('tab', { name: '完整' })).toHaveAttribute('aria-selected', 'true');
    await segmented.getByRole('tab', { name: '精簡' }).click();

    await expect(clockShell).toHaveAttribute('data-home-widget-preset', 'medium');
    const mediumHeight = (await clockShell.boundingBox())!.height;
    expect(mediumHeight).toBeLessThan(largeHeight);
    // Same canonical clock owner and data; the retired HUD stays retired.
    await expect(page.getByTestId('moon-glass-clock')).toHaveCount(1);
    await expect(page.locator('.fdc-pillars-wrapper .fdc-pillar-column')).toHaveCount(4);
    await expect(page.getByTestId('world-time')).toHaveCount(0);

    await finishEdit(page);
    const saved = await layoutState(page);
    expect(saved?.widgets?.find((widget) => widget.id === 'moon-clock')?.preset).toBe('medium');
  });

  test('G. Daily Check-in uses the shared TodayStatusFloat rather than a Home widget row', async ({ page }) => {
    await openHome(page);
    await expect(page.locator('[data-home-widget-id="daily-checkin"]')).toHaveCount(0);
    await page.getByTestId('top-utility-main').click();
    await expect(page.locator('.dt-window, .dt-sheet')).toBeVisible();
    await expect(page.locator('.dt-dock-tab[aria-label="報備"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  });

  test('H. Presence island compacts the same presence owner', async ({ page }) => {
    await openHome(page);
    const avatar = page.getByTestId('char-avatar');
    const mediumBox = (await avatar.boundingBox())!;

    await enterEditViaKeyboard(page);
    const row = await openControls(page, 'presence');
    await row.locator('.rune-segmented').getByRole('tab', { name: '精簡' }).click();
    await expect(page.locator('[data-home-widget-id="presence"]')).toHaveAttribute('data-home-widget-preset', 'island');

    const islandBox = (await avatar.boundingBox())!;
    expect(islandBox.width).toBeLessThan(mediumBox.width);
    expect(islandBox.width).toBeGreaterThanOrEqual(44);
    expect(islandBox.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator('[data-presence-char-entry]')).toHaveCount(1);
    await expect(page.locator('[data-presence-user-entry]')).toHaveCount(1);

    await finishEdit(page);
    await page.reload();
    await prepareInteractiveApp(page);
    const persisted = (await page.getByTestId('char-avatar').boundingBox())!;
    expect(persisted.width).toBeLessThan(mediumBox.width);
  });

  test('I. Pixel World 精簡 scales the same world and keeps every hotspot', async ({ page }) => {
    await openHome(page);
    const hotspots = await page.locator('.rune-world-hotspot').count();
    expect(hotspots).toBeGreaterThan(0);
    const largeBox = (await page.locator('.rune-pixel-world__viewport').boundingBox())!;

    await enterEditViaKeyboard(page);
    const row = await openControls(page, 'pixel-world');
    await row.locator('.rune-segmented').getByRole('tab', { name: '精簡' }).click();
    await expect(page.locator('[data-home-widget-id="pixel-world"]')).toHaveAttribute('data-home-widget-preset', 'medium');

    const mediumBox = (await page.locator('.rune-pixel-world__viewport').boundingBox())!;
    expect(mediumBox.width).toBeLessThan(largeBox.width);
    expect(mediumBox.width / mediumBox.height).toBeCloseTo(largeBox.width / largeBox.height, 2);
    await expect(page.locator('.rune-world-hotspot')).toHaveCount(hotspots);
    await expect(page.getByTestId('rune-pixel-world')).toHaveCount(1);

    await finishEdit(page);
    const saved = await layoutState(page);
    expect(saved?.widgets?.find((widget) => widget.id === 'pixel-world')?.preset).toBe('medium');
  });
});

test.describe('Visibility', () => {
  test('J. hiding a widget removes it from Home without touching its data', async ({ page }) => {
    await openHome(page);
    await enterEditViaKeyboard(page);
    const row = await openControls(page, 'presence');
    await row.getByRole('button', { name: '隱藏「存在狀態」' }).click();
    await expect(rows(page)).toHaveCount(3);
    expect(await rowOrder(page)).toEqual(['moon-clock', 'pixel-world', 'countdown']);
    expect(await layoutState(page)).toBeNull();
    await expect(page.getByTestId('char-avatar')).toHaveCount(0);

    await finishEdit(page);
    const saved = await layoutState(page);
    expect(saved?.widgets?.find((widget) => widget.id === 'presence')?.visible).toBe(false);
    expect(saved?.widgets).toHaveLength(6);
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(rows(page)).toHaveCount(2);
    await expect(page.getByTestId('home-presence-pill')).toHaveCount(0);
  });

  test('K. the 已隱藏 sheet restores hidden widgets and the restore persists', async ({ page }) => {
    await openHome(page);
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({
      state: {
        version: 7,
        widgets: [
          { id: 'moon-clock', order: 0, visible: true, preset: 'large' },
          { id: 'daily-checkin', order: 1, visible: true, preset: 'medium' },
          { id: 'presence', order: 2, visible: false, preset: 'medium' },
          { id: 'pixel-world', order: 3, visible: true, preset: 'large' },
        ],
      },
      version: 7,
    })), LAYOUT_KEY);
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(rows(page)).toHaveCount(2);
    expect(await rowOrder(page)).toEqual(['moon-clock', 'pixel-world']);

    await enterEditViaKeyboard(page);
    await clickBar(page, '已隱藏 2 個小工具');
    const sheet = page.locator('.rune-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.hv-hidden-item[data-hidden="true"]')).toHaveCount(2);
    await sheet.getByRole('button', { name: '加入「存在狀態」' }).click();
    await expect(sheet.locator('.hv-hidden-item[data-hidden="true"]')).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(rows(page)).toHaveCount(4);
    await expect(page.getByTestId('home-presence-pill')).toBeVisible();

    await finishEdit(page);
    const saved = await layoutState(page);
    expect(saved?.widgets?.find((widget) => widget.id === 'presence')?.visible).toBe(true);
    expect(saved?.widgets?.find((widget) => widget.id === 'daily-checkin')).toBeDefined();

    await page.reload();
    await prepareInteractiveApp(page);
    await expect(rows(page)).toHaveCount(3);
    await expect(page.getByTestId('home-presence-pill')).toBeVisible();
  });

  test('L. Home never becomes empty: the last visible widget cannot be hidden', async ({ page }) => {
    await openHome(page);
    await enterEditViaKeyboard(page);
    for (const id of ['presence', 'pixel-world', 'countdown']) {
      const row = await openControls(page, id);
      await row.getByRole('button', { name: `隱藏「${idLabel(id)}」` }).click();
    }
    await expect(rows(page)).toHaveCount(1);
    expect(await rowOrder(page)).toEqual(['moon-clock']);

    const lastRow = await openControls(page, 'moon-clock');
    await expect(lastRow.getByRole('button', { name: '隱藏「月相時鐘」' })).toBeDisabled();
    await expect(editBar(page).getByRole('button', { name: '已隱藏 4 個小工具', exact: true })).toBeEnabled();

    // The guard also holds at the canonical write seam.
    await finishEdit(page);
    const saved = await layoutState(page);
    expect(saved?.widgets?.filter((widget) => widget.visible && widget.id !== 'daily-checkin' && widget.id !== 'music-now-playing')).toHaveLength(1);
  });

  test('M. 重設 restores canonical defaults in the draft only', async ({ page }) => {
    await openHome(page);
    const before = comparable(await storageSnapshot(page));
    await enterEditViaKeyboard(page);
    await expect(stack(page)).toHaveAttribute('data-home-edit-dirty', 'false');
    const row = await openControls(page, 'pixel-world');
    await row.locator('.rune-segmented').getByRole('tab', { name: '精簡' }).click();
    await expect(stack(page)).toHaveAttribute('data-home-edit-dirty', 'true');
    await row.getByRole('button', { name: '隱藏「Rune 像素世界」' }).click();
    await expect(rows(page)).toHaveCount(3);
    await expect(stack(page)).toHaveAttribute('data-home-edit-dirty', 'true');

    await clickBar(page, '重設');
    await expect(stack(page)).toHaveAttribute('data-home-edit-dirty', 'false');
    await expect(rows(page)).toHaveCount(4);
    expect(await rowOrder(page)).toEqual(['moon-clock', 'presence', 'pixel-world', 'countdown']);
    for (const [id, preset] of [['moon-clock', 'large'], ['presence', 'medium'], ['pixel-world', 'large']]) {
      await expect(page.locator(`[data-home-widget-id="${id}"]`)).toHaveAttribute('data-home-widget-preset', preset);
    }
    expect(comparable(await storageSnapshot(page))).toEqual(before);

    // Reset is draft-only: 取消 keeps the canonical bytes.
    await cancelEdit(page);
    expect(comparable(await storageSnapshot(page))).toEqual(before);
    expect(await rowOrder(page)).toEqual(['moon-clock', 'presence', 'pixel-world']);
  });
});

test.describe('Save and Cancel', () => {
  test('N. 取消 discards the draft byte-identically', async ({ page }) => {
    await openHome(page);
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({
      state: {
        version: 7,
        widgets: [
          { id: 'presence', order: 0, visible: true, preset: 'island' },
          { id: 'moon-clock', order: 1, visible: true, preset: 'medium' },
          { id: 'daily-checkin', order: 2, visible: true, preset: 'medium' },
          { id: 'pixel-world', order: 3, visible: false, preset: 'large' },
        ],
      },
      version: 7,
    })), LAYOUT_KEY);
    await page.reload();
    await prepareInteractiveApp(page);
    const before = comparable(await storageSnapshot(page));
    expect(await rowOrder(page)).toEqual(['presence', 'moon-clock']);

    await enterEditViaKeyboard(page);
    const row = await openControls(page, 'moon-clock');
    await row.locator('.rune-segmented').getByRole('tab', { name: '完整' }).click();
    await row.getByRole('button', { name: '隱藏「月相時鐘」' }).click();
    await clickBar(page, '重設');
    await expect(page.locator('[data-widget-id="moon-clock"]')).toHaveCount(1);

    await cancelEdit(page);
    expect(comparable(await storageSnapshot(page))).toEqual(before);
    expect(await rowOrder(page)).toEqual(['presence', 'moon-clock']);
    await expect(page.locator('[data-home-widget-id="moon-clock"]')).toHaveAttribute('data-home-widget-preset', 'medium');
  });

  test('O. 完成 is the only writer and reload restores the saved layout', async ({ page }) => {
    await openHome(page);
    const before = comparable(await storageSnapshot(page));

    await enterEditViaKeyboard(page);
    const moon = await openControls(page, 'moon-clock');
    await moon.locator('.rune-segmented').getByRole('tab', { name: '精簡' }).click();
    const presence = await openControls(page, 'presence');
    await presence.locator('.rune-segmented').getByRole('tab', { name: '精簡' }).click();
    await presence.getByRole('button', { name: '隱藏「存在狀態」' }).click();
    await finishEdit(page);

    const after = comparable(await storageSnapshot(page));
    const changedKeys = after.filter(([key, value]) => (before.find(([k]) => k === key)?.[1] ?? null) !== value).map(([key]) => key);
    expect(changedKeys).toEqual([LAYOUT_KEY]);
    const saved = await layoutState(page);
    expect(saved?.widgets?.find((widget) => widget.id === 'moon-clock')?.preset).toBe('medium');
    expect(saved?.widgets?.find((widget) => widget.id === 'presence')?.visible).toBe(false);
    expect(saved?.widgets?.find((widget) => widget.id === 'daily-checkin')).toBeDefined();

    await page.reload();
    await prepareInteractiveApp(page);
    expect(await rowOrder(page)).toEqual(['moon-clock', 'pixel-world']);
    await expect(page.locator('[data-home-widget-id="moon-clock"]')).toHaveAttribute('data-home-widget-preset', 'medium');
    await expect(page.getByTestId('home-presence-pill')).toHaveCount(0);
    await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
    await expect(page.getByTestId('rune-pixel-world')).toBeVisible();
    expect(comparable(await storageSnapshot(page))).toEqual(after);
  });
});

test.describe('Environment matrix', () => {
  test('Q/R/S/V/W. edit mode holds at 360/390/430/1440 in both themes', async ({ page }) => {
    const runtimeErrors = collectErrors(page);
    for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
      for (const theme of ['light', 'dark'] as const) {
        await page.setViewportSize(viewport);
        await openHome(page);
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        await enterEditViaKeyboard(page);

        const metrics = await page.evaluate(() => {
          const main = document.querySelector<HTMLElement>('.app-main')!;
          const bar = document.querySelector<HTMLElement>('.hv-edit-bar')!;
          const small = [...document.querySelectorAll<HTMLElement>('.hv-widget-bar button, .hv-ctl, .hv-bar-btn')].map((node) => {
            const rect = node.getBoundingClientRect();
            return Math.min(rect.width, rect.height);
          });
          const nestedScrollOwners = [...document.querySelectorAll<HTMLElement>('.home-view *')].filter((node) => {
            const style = getComputedStyle(node);
            return /auto|scroll/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
          }).length;
          return {
            horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            nestedScrollOwners,
            mainOverflowY: getComputedStyle(main).overflowY,
            minTarget: Math.min(...small),
            barBottom: bar.getBoundingClientRect().bottom,
            mainBottom: main.getBoundingClientRect().bottom,
            dockInset: getComputedStyle(document.getElementById('app')!).getPropertyValue('--dock-effective-inset').trim(),
          };
        });
        expect(metrics.horizontalOverflow, `${viewport.width} ${theme}`).toBe(0);
        expect(metrics.nestedScrollOwners, `${viewport.width} ${theme}`).toBe(0);
        expect(metrics.mainOverflowY).toBe('auto');
        // 44px contract; WebKit reports sub-pixel targets as 43.99999.
        expect(metrics.minTarget, `${viewport.width} ${theme} hit target`).toBeGreaterThanOrEqual(43.5);
        expect(metrics.dockInset).not.toBe('');
        // The action bar stays inside the Home scrollport, above the Dock reservation.
        expect(metrics.barBottom).toBeLessThanOrEqual(metrics.mainBottom + 1);

        await page.screenshot({ path: `e2e/screenshots/home-widget-edit-phase2b-${viewport.width}-${theme}.png`, fullPage: false });
        await cancelEdit(page);
      }
    }
    expectClean(runtimeErrors.pageErrors, runtimeErrors.consoleErrors);
  });

  test('Q. reduced motion keeps edit mode functional without lift or jiggle', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openHome(page);
    await enterEditViaKeyboard(page);
    const transforms = await rows(page).evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).transform));
    expect(transforms).toEqual(['none', 'none', 'none', 'none']);
    const row = await openControls(page, 'pixel-world');
    await row.locator('.hv-ctl', { hasText: '上移' }).click();
    expect(await rowOrder(page)).toEqual(['moon-clock', 'pixel-world', 'presence', 'countdown']);
    await finishEdit(page);
    const saved = await layoutState(page);
    expect(saved?.widgets?.find((widget) => widget.id === 'daily-checkin')).toBeDefined();
    expect(saved?.widgets?.findIndex((widget) => widget.id === 'pixel-world')).toBeLessThan(saved?.widgets?.findIndex((widget) => widget.id === 'presence') ?? 0);
  });

  test('T. Dock collapsed/expanded coexistence', async ({ page }) => {
    await openHome(page);
    await page.getByRole('button', { name: '收合導覽列' }).click();
    await expect(page.locator('#app')).toHaveAttribute('data-dock-collapsed', 'true');
    const collapsedInset = await page.locator('#app').evaluate((node) => getComputedStyle(node).getPropertyValue('--dock-effective-inset').trim());

    await enterEditViaKeyboard(page);
    await expect(page.locator('.hv-edit-bar')).toBeVisible();
    const barGap = await page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('.hv-edit-bar')!;
      const dock = document.querySelector<HTMLElement>('.mobile-tab-bar, .mobile-dock-reveal')!;
      return dock.getBoundingClientRect().top - bar.getBoundingClientRect().bottom;
    });
    expect(barGap).toBeGreaterThanOrEqual(0);
    await cancelEdit(page);

    await page.getByRole('button', { name: '展開導覽列' }).click();
    await expect(page.locator('#app')).toHaveAttribute('data-dock-collapsed', 'false');
    const expandedInset = await page.locator('#app').evaluate((node) => getComputedStyle(node).getPropertyValue('--dock-effective-inset').trim());
    expect(expandedInset).not.toBe(collapsedInset);
    await enterEditViaKeyboard(page);
    const expandedBarGap = await page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('.hv-edit-bar')!;
      const dock = document.querySelector<HTMLElement>('.mobile-tab-bar, .mobile-dock-reveal')!;
      return dock.getBoundingClientRect().top - bar.getBoundingClientRect().bottom;
    });
    expect(expandedBarGap).toBeGreaterThanOrEqual(0);
    await expect(page.locator('.hv-edit-bar')).toBeVisible();
  });

  test('X. the whole edit flow runs without runtime errors', async ({ page }) => {
    const runtimeErrors = collectErrors(page);
    await openHome(page);
    await enterEditViaKeyboard(page);
    await openControls(page, 'moon-clock');
    await cancelEdit(page);
    await longPressEmptyArea(page);
    const row = await openControls(page, 'pixel-world');
    await row.locator('.rune-segmented').getByRole('tab', { name: '精簡' }).click();
    await row.getByRole('button', { name: '隱藏「Rune 像素世界」' }).click();
    await clickBar(page, '已隱藏 2 個小工具');
    await page.locator('.rune-sheet').getByRole('button', { name: '加入「Rune 像素世界」' }).click();
    await page.keyboard.press('Escape');
    await finishEdit(page);
    expectClean(runtimeErrors.pageErrors, runtimeErrors.consoleErrors);
  });
});

function idLabel(id: string): string {
  return {
    'moon-clock': '月相時鐘',
    'daily-checkin': '每日打卡',
    presence: '存在狀態',
    'pixel-world': 'Rune 像素世界',
    countdown: '倒數',
  }[id] ?? id;
}

async function shellPreset(page: Page, id: string): Promise<string | null> {
  return page.locator(`[data-home-widget-id="${id}"]`).getAttribute('data-home-widget-preset');
}

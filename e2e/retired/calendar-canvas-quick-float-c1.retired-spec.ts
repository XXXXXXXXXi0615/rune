import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * Calendar Phase C1 — Canvas Quick Float acceptance, revalidated under C2.
 *
 * Desktop: the rail Canvas palette opens a compact side Quick Float (380–440px,
 * ≤72vh) beside the rail — NOT a full-screen workspace; the calendar month grid
 * stays visible behind it; minimal editing (select / drag / delete) keeps the
 * canonical x/y and delete semantics.
 * Mobile: the existing bottom sheet presents the quick canvas instead.
 *
 * Calendar C2 (Surface Consolidation) retired the Full Canvas workspace, so the
 * former 「展開畫布」 transition is asserted ABSENT here and the float is the only
 * Canvas presentation on every frame.
 */

const EVIDENCE = 'docs/reports/evidence/calendar-c1';
const DATE = '2026-09-22';
const NOTE_ID = 'c1-note';

async function boot(page: Page, viewport = { width: 1440, height: 900 }) {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.addInitScript(({ date, noteId }) => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    raw.state = {
      ...(raw.state || {}),
      calendarNotes: [{ id: noteId, dateKey: date, content: '浮動畫布便箋', author: 'user', createdAt: `${date}T02:00:00Z`, updatedAt: `${date}T02:00:00Z`, styleVariant: 'cream' }],
    };
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
  }, { date: DATE, noteId: NOTE_ID });
  await page.goto(`/calendar?date=${DATE}`, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(200);
  return errors;
}

const rail = (page: Page) => page.getByRole('navigation', { name: '日曆工具' });
const storedNote = (page: Page, id: string) => page.evaluate((noteId) => (JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.calendarNotes ?? []).find((note: { id: string }) => note.id === noteId) ?? null, id);

test('desktop: the rail opens a compact Quick Float beside the rail — not the full canvas', async ({ page }, testInfo) => {
  const errors = await boot(page);
  await rail(page).getByRole('button', { name: '畫布' }).click();
  const float = page.getByTestId('canvas-quick-float');
  await expect(float).toBeVisible();

  // Full Canvas must no longer be the default result of the rail icon.
  await expect(page.getByRole('dialog', { name: '當日畫布工作區' })).toHaveCount(0);

  // Header: 當日畫布 + selected date + close.
  await expect(float.locator('.calendar-canvas-quick-copy strong')).toHaveText('當日畫布');
  await expect(float.locator('.calendar-canvas-quick-copy small')).toHaveText('9月22日');
  await expect(float.getByRole('button', { name: '關閉畫布' })).toBeVisible();

  const geometry = await page.evaluate(() => {
    const rect = (selector: string) => {
      const node = document.querySelector(selector) as HTMLElement | null;
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height), right: Math.round(box.right), bottom: Math.round(box.bottom) };
    };
    const floatNode = document.querySelector('[data-testid="canvas-quick-float"]') as HTMLElement;
    return {
      float: rect('[data-testid="canvas-quick-float"]'),
      maxHeight: getComputedStyle(floatNode).maxHeight,
      rail: rect('.calendar-utility-rail'),
      card: rect('.timehub-calendar-card'),
      panel: rect('[data-testid="calendar-utility-panel"]'),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      viewportHeight: window.innerHeight,
    };
  });
  expect(geometry.float!.w).toBeGreaterThanOrEqual(380);
  expect(geometry.float!.w).toBeLessThanOrEqual(440);
  // ≤76vh (72vh + rounding) and never full-screen.
  expect(geometry.float!.h).toBeLessThanOrEqual(Math.round(geometry.viewportHeight * 0.76));
  expect(geometry.float!.h).toBeLessThan(geometry.viewportHeight);
  // Adjacent to the right rail (small gap), inside the workspace.
  expect(geometry.rail!.x - geometry.float!.right).toBeGreaterThanOrEqual(0);
  expect(geometry.rail!.x - geometry.float!.right).toBeLessThanOrEqual(16);
  // The month grid stays visible behind it (partially overlapped at most).
  expect(geometry.card!.x).toBeGreaterThanOrEqual(0);
  expect(geometry.card!.w).toBeGreaterThan(geometry.float!.w);
  // The docked inspector panel gives way to the float for this mode.
  expect(geometry.panel).toBeNull();
  expect(geometry.overflow).toBeLessThanOrEqual(0);

  await page.screenshot({ path: `${EVIDENCE}/c1-quick-float-1440-${testInfo.project.name}.png` });
  expect(errors).toEqual([]);
});

test('desktop: quick actions add a note and a sticker into the canonical document', async ({ page }) => {
  const errors = await boot(page);
  await rail(page).getByRole('button', { name: '畫布' }).click();
  const float = page.getByTestId('canvas-quick-float');
  await expect(float.locator('.calendar-canvas-note')).toContainText('浮動畫布便箋');

  // 新增便箋 through the quick bar.
  await float.getByLabel('便箋內容').fill('從 Quick Float 寫的便箋');
  await float.getByRole('button', { name: '新增便箋' }).click();
  await expect(float.locator('.calendar-canvas-note').filter({ hasText: '從 Quick Float 寫的便箋' })).toHaveCount(1);
  expect((await storedNote(page, NOTE_ID))?.content).toBe('浮動畫布便箋');

  // 貼紙 quick action. C3-D: the picker is portalled into document.body and is a
  // labelled menu, so it is queried at page scope with its `menuitem` role.
  await float.getByRole('button', { name: '貼紙' }).click();
  await page.getByRole('menuitem', { name: '星星貼紙' }).click();
  await expect(float.locator('.calendar-canvas-element.is-sticker')).toHaveCount(1);

  // 加入照片 remains available (canonical asset path).
  await expect(float.getByRole('button', { name: '加入照片' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('desktop: select / drag / delete keep the canonical x-y and delete semantics', async ({ page }) => {
  const errors = await boot(page);
  await rail(page).getByRole('button', { name: '畫布' }).click();
  const float = page.getByTestId('canvas-quick-float');
  const note = float.locator('.calendar-canvas-note').first();
  const box = await note.boundingBox();
  expect(box).not.toBeNull();
  const before = await storedNote(page, NOTE_ID);

  await note.dispatchEvent('pointerdown', { pointerId: 1, clientX: box!.x + 30, clientY: box!.y + 22 });
  await float.locator('.calendar-day-artboard').dispatchEvent('pointermove', { pointerId: 1, clientX: box!.x + 96, clientY: box!.y + 58 });
  await float.locator('.calendar-day-artboard').dispatchEvent('pointerup', { pointerId: 1, clientX: box!.x + 96, clientY: box!.y + 58 });
  await expect.poll(async () => (await storedNote(page, NOTE_ID))?.x).not.toBe(before?.x);
  const moved = await storedNote(page, NOTE_ID);
  expect(typeof moved?.x).toBe('number');
  expect(typeof moved?.y).toBe('number');

  // Delete keeps the canonical soft-delete semantics.
  await note.click();
  await float.getByRole('button', { name: '刪除便箋' }).click();
  await expect(float.locator('.calendar-canvas-note')).toHaveCount(0);
  expect((await storedNote(page, NOTE_ID))?.deletedAt).toBeTruthy();
  expect(errors).toEqual([]);
});

test('desktop: the Full Canvas is retired — the float is the only Canvas surface and keeps editing', async ({ page }) => {
  const errors = await boot(page);
  await rail(page).getByRole('button', { name: '畫布' }).click();
  const float = page.getByTestId('canvas-quick-float');
  await expect(float).toBeVisible();

  // No transition into a large Canvas workspace remains anywhere in the UI.
  await expect(page.getByRole('button', { name: '展開畫布' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '打開當日畫布' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '當日畫布工作區' })).toHaveCount(0);
  await expect(page.locator('.calendar-canvas-workspace')).toHaveCount(0);

  // Editing still happens in place, on the same canonical document.
  await float.getByLabel('便箋內容').fill('C2 就地編輯便箋');
  await float.getByRole('button', { name: '新增便箋' }).click();
  await expect(float.locator('.calendar-canvas-note').filter({ hasText: 'C2 就地編輯便箋' })).toHaveCount(1);
  await float.getByRole('button', { name: '貼紙' }).click();
  // C3-D: the picker is portalled into document.body as a labelled menu.
  await page.getByRole('menuitem', { name: '月牙貼紙' }).click();
  await expect(float.locator('.calendar-canvas-element.is-sticker')).toHaveCount(1);

  // The float keeps its geometry (a translation of a retired workspace would
  // have changed width/height here).
  const box = await float.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(440);
  expect(errors).toEqual([]);
});

test('mobile: the sheet presents the quick canvas instead of a side float', async ({ page }, testInfo) => {
  const errors = await boot(page, { width: 390, height: 844 });
  await rail(page).getByRole('button', { name: '畫布' }).click();
  const sheet = page.locator('.mobile-shell-overlay--sheet.calendar-inspector-sheet');
  await expect(sheet).toBeVisible();
  await expect(page.getByTestId('canvas-quick-float')).toHaveCount(0);
  const panel = page.getByTestId('calendar-utility-panel');
  await expect(panel.locator('.calendar-day-canvas-shell')).toBeVisible();
  await expect(panel.locator('.calendar-canvas-note')).toContainText('浮動畫布便箋');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.screenshot({ path: `${EVIDENCE}/c1-quick-canvas-sheet-390-${testInfo.project.name}.png` });

  // C2: no expand action exists on the sheet either — the quick canvas is final.
  await expect(page.getByRole('button', { name: '展開畫布' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '當日畫布工作區' })).toHaveCount(0);
  await sheet.getByRole('button', { name: '關閉畫布面板' }).click();
  await expect(sheet).toHaveCount(0);
  expect(errors).toEqual([]);
});

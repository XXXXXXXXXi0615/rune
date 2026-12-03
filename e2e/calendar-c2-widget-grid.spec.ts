import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

test.use({ video: 'on' });

const LAYOUT_KEY = 'lunartide-calendar-widget-layout-v1';
const COUNTDOWN_KEY = 'lunartide_countdown_v1';
const EVIDENCE = fileURLToPath(new URL('../reports/calendar-c2-2026-10-19/', import.meta.url));
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const TEST_NOW = new Date();
const TODAY_KEY = dateKey(TEST_NOW);
const NEXT_DATE = new Date(TEST_NOW.getFullYear(), TEST_NOW.getMonth(), TEST_NOW.getDate() + 5);
const NEXT_KEY = dateKey(NEXT_DATE);
const ANNUAL_KEY = `${TEST_NOW.getFullYear() - 2}-${String(TEST_NOW.getMonth() + 1).padStart(2, '0')}-${String(Math.min(28, TEST_NOW.getDate() + 7)).padStart(2, '0')}`;

const events = [
  { id:'c2-next', title:'五天後生日', targetAt:NEXT_KEY, timezone:'Asia/Shanghai', direction:'auto', recurrence:{type:'none'}, kind:'birthday', subjects:[], includeTargetDay:false, showTime:false, pinnedToHome:false, createdAt:1, updatedAt:1 },
  { id:'c2-yearly', title:'年度約定', targetAt:ANNUAL_KEY, timezone:'Asia/Shanghai', direction:'since', recurrence:{type:'yearly'}, kind:'anniversary', subjects:[], includeTargetDay:false, showTime:false, pinnedToHome:false, createdAt:2, updatedAt:2 },
  { id:'c2-leap', title:'閏日紀念', targetAt:'2024-02-29', timezone:'Asia/Shanghai', direction:'auto', recurrence:{type:'yearly'}, kind:'anniversary', subjects:[], includeTargetDay:false, showTime:false, pinnedToHome:false, createdAt:3, updatedAt:3 },
  { id:'c2-unknown', title:'規則待確認', targetAt:'2026-10-18', timezone:'Asia/Shanghai', direction:'auto', recurrence:{type:'none'}, subjects:[], includeTargetDay:false, showTime:false, pinnedToHome:false, createdAt:4, updatedAt:4 },
];

async function boot(page: Page, width: number) {
  await page.setViewportSize({ width, height: width === 360 ? 800 : width === 390 ? 844 : 932 });
  await unlockWithDefaults(page);
  await page.addInitScript(({ layoutKey, countdownKey, fixtureEvents }) => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    data.state = { ...(data.state || {}), customEvents:[], countdowns:[], anniversaries:[] };
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem(countdownKey, JSON.stringify({ version:2, state:{ schemaVersion:2, _hydrated:true, widgetConfig:{ size:'medium', secondaryCount:1, showBackgroundImage:false, hideElapsed:false }, events:fixtureEvents } }));
    if (!sessionStorage.getItem('calendar-c2-seeded')) {
      sessionStorage.setItem('calendar-c2-seeded', '1');
      localStorage.removeItem(layoutKey);
    }
  }, { layoutKey:LAYOUT_KEY, countdownKey:COUNTDOWN_KEY, fixtureEvents:events });
  const errors = collectErrors(page);
  await page.goto(`/calendar?date=${TODAY_KEY}`, { waitUntil:'commit' });
  await prepareInteractiveApp(page);
  if (width === 1200) await page.addStyleTag({ content:'#app{width:430px!important;max-width:430px!important;margin-inline:auto!important}' });
  await expect(page.getByTestId('calendar-widget-area')).toBeVisible();
  return errors;
}

const cards = (page: Page) => page.locator('[data-calendar-widget-id]');
const card = (page: Page, id: string) => page.locator(`[data-calendar-widget-id="${id}"]`);

test.beforeAll(() => mkdirSync(EVIDENCE, { recursive:true }));

for (const width of [360, 390, 430, 1200]) {
  test(`default data and container geometry ${width}`, async ({ page }, testInfo) => {
    const errors = await boot(page, width);
    await expect(cards(page)).toHaveCount(3);
    await expect(card(page, 'calendar-today')).toHaveAttribute('data-widget-size', '1x1');
    await expect(card(page, 'calendar-upcoming-anniversary')).toHaveAttribute('data-widget-size', '1x1');
    await expect(card(page, 'calendar-month-summary')).toHaveAttribute('data-widget-size', '2x1');
    await expect(page.getByTestId('calendar-widget-today')).toContainText(String(TEST_NOW.getDate()));
    await expect(page.getByTestId('calendar-widget-upcoming')).toContainText('五天後生日');
    await expect(page.getByTestId('calendar-widget-upcoming')).toContainText('5 天後');
    await expect(page.getByTestId('calendar-widget-month-summary')).toContainText('2 個重要日期');
    await expect(page.getByTestId('calendar-widget-month-summary')).not.toContainText('規則待確認');

    const geometry = await page.evaluate(() => {
      const shell = document.querySelector<HTMLElement>('#app')!;
      const area = document.querySelector<HTMLElement>('[data-testid="calendar-widget-area"]')!;
      const grid = document.querySelector<HTMLElement>('[data-testid="calendar-widget-grid"]')!;
      const rects = [...document.querySelectorAll<HTMLElement>('[data-calendar-widget-id]')].map((node) => ({ id:node.dataset.calendarWidgetId, ...node.getBoundingClientRect().toJSON() }));
      return {
        viewport: innerWidth,
        shellWidth: shell.getBoundingClientRect().width,
        areaWidth: area.getBoundingClientRect().width,
        areaOverflow: area.scrollWidth - area.clientWidth,
        gridColumns: getComputedStyle(grid).gridTemplateColumns,
        documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        rects,
      };
    });
    expect(geometry.shellWidth).toBe(Math.min(width, 430));
    expect(geometry.areaOverflow).toBeLessThanOrEqual(1);
    expect(geometry.documentOverflow).toBeLessThanOrEqual(1);
    expect(geometry.gridColumns.trim().split(/\s+/)).toHaveLength(2);
    const [today, upcoming, month] = geometry.rects;
    expect(Math.abs((today?.width ?? 0) - (upcoming?.width ?? 0))).toBeLessThanOrEqual(1);
    expect(month?.width).toBeGreaterThan((today?.width ?? 0) * 1.9);

    const dock = await page.locator('.mobile-tab-bar').boundingBox();
    expect(dock).not.toBeNull();
    const dockTarget = await page.evaluate(({ x, y }) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest('[data-tab-id]')?.getAttribute('data-tab-id') ?? null, { x:(dock!.x + dock!.width / 2), y:(dock!.y + dock!.height / 2) });
    expect(dockTarget).not.toBeNull();

    await page.screenshot({ path:`${EVIDENCE}${testInfo.project.name}-${width}-default.png`, fullPage:false });
    writeFileSync(`${EVIDENCE}${testInfo.project.name}-${width}-geometry.json`, JSON.stringify(geometry, null, 2));
    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
  });
}

test('draft cancel, atomic commit, reload, resize and restore default', async ({ page }, testInfo) => {
  const errors = await boot(page, 390);
  const sourceBefore = await page.evaluate(({ countdownKey }) => ({ app:localStorage.getItem('lunartide_data'), countdown:localStorage.getItem(countdownKey), homeLayout:localStorage.getItem('lunartide-home-widget-layout-v1') }), { countdownKey:COUNTDOWN_KEY });
  expect(await page.evaluate((key) => localStorage.getItem(key), LAYOUT_KEY)).toBeNull();

  await page.getByRole('button', { name:'編輯日曆小工具' }).click();
  await card(page, 'calendar-today').getByRole('button', { name:'2×2' }).click();
  await card(page, 'calendar-month-summary').getByRole('button', { name:/向前移動/ }).click();
  expect(await page.evaluate((key) => localStorage.getItem(key), LAYOUT_KEY)).toBeNull();
  await page.getByRole('button', { name:'取消', exact:true }).click();
  await expect(card(page, 'calendar-today')).toHaveAttribute('data-widget-size', '1x1');
  expect(await page.evaluate((key) => localStorage.getItem(key), LAYOUT_KEY)).toBeNull();

  await page.getByRole('button', { name:'編輯日曆小工具' }).click();
  await card(page, 'calendar-today').getByRole('button', { name:'2×2' }).click();
  await card(page, 'calendar-month-summary').getByRole('button', { name:/向前移動/ }).click();
  await page.getByRole('button', { name:'完成', exact:true }).click();
  const committed = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), LAYOUT_KEY);
  expect(committed.state.widgets).toHaveLength(3);
  expect(JSON.stringify(committed)).not.toMatch(/targetAt|title|identity|projection|currentTime|"x"|"y"/);
  await page.reload({ waitUntil:'commit' });
  await prepareInteractiveApp(page);
  const boundaryNotice = page.getByTestId('usage-safe-stop');
  if (await boundaryNotice.isVisible().catch(() => false)) {
    await boundaryNotice.getByRole('button', { name:'關閉界限通知' }).click();
    await expect(boundaryNotice).toHaveCount(0);
  }
  await expect(card(page, 'calendar-today')).toHaveAttribute('data-widget-size', '2x2');

  const normalLayout = await cards(page).evaluateAll((nodes) => nodes.map((node) => ({
    id:(node as HTMLElement).dataset.calendarWidgetId,
    size:(node as HTMLElement).dataset.widgetSize,
  })));
  const twoByTwoGeometry = await card(page, 'calendar-today').evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const grid = node.parentElement!;
    const style = getComputedStyle(node);
    return {
      width:rect.width,
      height:rect.height,
      gridWidth:grid.getBoundingClientRect().width,
      columnSpan:style.gridColumnEnd,
      rowSpan:style.gridRowEnd,
    };
  });
  expect(twoByTwoGeometry.width).toBeGreaterThan(twoByTwoGeometry.gridWidth * .95);
  expect(twoByTwoGeometry.height).toBeGreaterThan(260);
  expect(twoByTwoGeometry.columnSpan).toContain('2');
  expect(twoByTwoGeometry.rowSpan).toContain('2');

  await page.getByRole('button', { name:'編輯日曆小工具' }).click();
  expect(await cards(page).evaluateAll((nodes) => nodes.map((node) => ({
    id:(node as HTMLElement).dataset.calendarWidgetId,
    size:(node as HTMLElement).dataset.widgetSize,
  })))).toEqual(normalLayout);
  await page.getByRole('button', { name:'恢復預設' }).click();
  await page.getByRole('button', { name:'取消', exact:true }).click();
  expect(await cards(page).evaluateAll((nodes) => nodes.map((node) => ({
    id:(node as HTMLElement).dataset.calendarWidgetId,
    size:(node as HTMLElement).dataset.widgetSize,
  })))).toEqual(normalLayout);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), LAYOUT_KEY)).toEqual(committed);

  await page.getByRole('button', { name:'編輯日曆小工具' }).click();
  await page.getByRole('button', { name:'恢復預設' }).click();
  await page.getByRole('button', { name:'完成', exact:true }).click();
  await expect(card(page, 'calendar-today')).toHaveAttribute('data-widget-size', '1x1');
  await expect(card(page, 'calendar-month-summary')).toHaveAttribute('data-widget-size', '2x1');

  const sourceAfter = await page.evaluate(({ countdownKey }) => ({ app:localStorage.getItem('lunartide_data'), countdown:localStorage.getItem(countdownKey), homeLayout:localStorage.getItem('lunartide-home-widget-layout-v1') }), { countdownKey:COUNTDOWN_KEY });
  expect(sourceAfter).toEqual(sourceBefore);
  await page.screenshot({ path:`${EVIDENCE}${testInfo.project.name}-390-edit-committed.png`, fullPage:false });
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('long press, touch-scroll cancellation, drag reorder, pointer cancel and keyboard controls', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  const errors = await boot(page, 390);
  const today = card(page, 'calendar-today');
  const todayBox = await today.boundingBox();
  expect(todayBox).not.toBeNull();

  await page.mouse.move(todayBox!.x + todayBox!.width / 2, todayBox!.y + todayBox!.height - 18);
  await page.mouse.down();
  await page.waitForTimeout(610);
  await page.mouse.up();
  await expect(page.getByRole('button', { name:'完成', exact:true })).toBeVisible();
  await page.getByRole('button', { name:'取消', exact:true }).click();

  const content = page.getByTestId('calendar-widget-today');
  await content.dispatchEvent('pointerdown', { pointerId:31, pointerType:'touch', isPrimary:true, clientX:100, clientY:200 });
  await content.dispatchEvent('pointermove', { pointerId:31, pointerType:'touch', isPrimary:true, clientX:100, clientY:230 });
  await page.waitForTimeout(610);
  await content.dispatchEvent('pointerup', { pointerId:31, pointerType:'touch', isPrimary:true, clientX:100, clientY:230 });
  await expect(page.getByRole('button', { name:'完成', exact:true })).toHaveCount(0);

  await page.getByRole('button', { name:'編輯日曆小工具' }).click();
  const beforeOrder = await cards(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.calendarWidgetId));
  const handle = card(page, 'calendar-today').getByRole('button', { name:'拖動今日日期' });
  const targetBox = await card(page, 'calendar-month-summary').boundingBox();
  const handleBox = await handle.boundingBox();
  expect(handleBox).not.toBeNull(); expect(targetBox).not.toBeNull();
  await page.mouse.move(handleBox!.x + 10, handleBox!.y + 10);
  await page.mouse.down();
  await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height / 2, { steps:5 });
  await page.mouse.up();
  const draggedOrder = await cards(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.calendarWidgetId));
  expect(draggedOrder).not.toEqual(beforeOrder);

  const touchHandle = card(page, 'calendar-upcoming-anniversary').getByRole('button', { name:'拖動即將到來' });
  const touchHandleBox = await touchHandle.boundingBox();
  const touchTargetBox = await card(page, 'calendar-month-summary').boundingBox();
  expect(touchHandleBox).not.toBeNull(); expect(touchTargetBox).not.toBeNull();
  const touchBeforeOrder = await cards(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.calendarWidgetId));
  await touchHandle.evaluate((node) => {
    // Playwright has no cross-engine native touch-drag primitive. Keep the DOM
    // PointerEvent path real while providing capture semantics for the
    // synthetic touch pointer used by both Chromium and WebKit.
    node.setPointerCapture = () => undefined;
    node.hasPointerCapture = () => false;
    node.releasePointerCapture = () => undefined;
  });
  await touchHandle.dispatchEvent('pointerdown', {
    pointerId:44, pointerType:'touch', isPrimary:true,
    clientX:touchHandleBox!.x + 10, clientY:touchHandleBox!.y + 10,
  });
  await touchHandle.dispatchEvent('pointermove', {
    pointerId:44, pointerType:'touch', isPrimary:true,
    clientX:touchTargetBox!.x + touchTargetBox!.width / 2,
    clientY:touchTargetBox!.y + touchTargetBox!.height / 2,
  });
  await touchHandle.dispatchEvent('pointerup', {
    pointerId:44, pointerType:'touch', isPrimary:true,
    clientX:touchTargetBox!.x + touchTargetBox!.width / 2,
    clientY:touchTargetBox!.y + touchTargetBox!.height / 2,
  });
  const touchDraggedOrder = await cards(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.calendarWidgetId));
  expect(touchDraggedOrder).not.toEqual(touchBeforeOrder);

  const cancelHandle = card(page, 'calendar-today').getByRole('button', { name:'拖動今日日期' });
  const cancelBox = await cancelHandle.boundingBox();
  await page.mouse.move(cancelBox!.x + 10, cancelBox!.y + 10);
  await page.mouse.down();
  await cancelHandle.dispatchEvent('pointercancel', { pointerId:1, pointerType:'mouse', isPrimary:true });
  await page.mouse.up();
  expect(await cards(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.calendarWidgetId))).toEqual(touchDraggedOrder);

  const focusedMove = card(page, 'calendar-upcoming-anniversary').getByRole('button', { name:/向前移動/ });
  await focusedMove.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[aria-live="polite"]')).toContainText('已移至第');
  const sizeGroup = card(page, 'calendar-upcoming-anniversary').getByRole('group', { name:/尺寸/ });
  await sizeGroup.getByRole('button', { name:'1×1' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(card(page, 'calendar-upcoming-anniversary')).toHaveAttribute('data-widget-size', '2x1');
  await page.screenshot({ path:`${EVIDENCE}${testInfo.project.name}-390-edit-mode.png`, fullPage:false });
  await page.getByRole('button', { name:'完成', exact:true }).click();
  await page.screenshot({ path:`${EVIDENCE}${testInfo.project.name}-390-interactions.png`, fullPage:false });
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('calendar navigation and C0 anniversary detail remain reachable', async ({ page }) => {
  const errors = await boot(page, 430);
  await page.getByRole('button', { name:'週' }).click();
  await expect(page.getByRole('button', { name:'週' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name:'月', exact:true }).click();
  await page.getByTestId('calendar-widget-upcoming').click();
  await expect(page).toHaveURL(new RegExp(`date=${NEXT_KEY}`));
  await expect(page).toHaveURL(/view=anniversary/);
  await expect(page.getByTestId('anniversary-panel').locator('.anniversary-hero')).toHaveAttribute('data-event-id', 'c2-next');
  await expect(page.getByTestId('anniversary-panel')).toContainText('單次生日');
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

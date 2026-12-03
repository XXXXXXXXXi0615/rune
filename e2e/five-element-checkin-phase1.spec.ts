import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const FIXED_NOW = new Date('2026-08-15T07:00:00.000Z');
const SCREENSHOTS = 'e2e/screenshots';

function checkInRecord(status: 'completed' | 'late') {
  return { id: `five-element-${status}`, date: '2026-08-15', kind: 'clock_in', status, clockInAt: '2026-08-15T04:35:00.000Z', clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: `FIVE-${status}`, createdAt: '2026-08-15T04:35:00.000Z', updatedAt: '2026-08-15T04:35:00.000Z' };
}

async function seed(page: Page, status: 'pending' | 'completed' | 'late', theme: 'light' | 'dark' = 'light') {
  await page.clock.install({ time: FIXED_NOW });
  await unlockWithDefaults(page);
  await page.addInitScript(({ status, theme }) => {
    const placements = [['home-checkin','wide',0,0,5,2],['home-today-task','wide',5,0,4,2],['home-hydration','wide',0,2,5,2]].map(([widgetId,size,x,y,w,h],order)=>({widgetId,size,x,y,w,h,order,hidden:false}));
    const mobile = [['home-checkin','wide',0,0,4,2],['home-today-task','wide',0,2,4,2],['home-hydration','wide',0,4,4,2]].map(([widgetId,size,x,y,w,h],order)=>({widgetId,size,x,y,w,h,order,hidden:false}));
    localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify({ version: 5, state: { desktop: placements, tablet: placements, mobile, version: 5, schemaVersion: 5, layoutMode: 'auto', userEdited: true, updatedAt: new Date().toISOString() } }));
    const record = status === 'pending' ? [] : [{ id: `five-element-${status}`, date: '2026-08-15', kind: 'clock_in', status, clockInAt: '2026-08-15T04:35:00.000Z', clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: `FIVE-${status}`, createdAt: '2026-08-15T04:35:00.000Z', updatedAt: '2026-08-15T04:35:00.000Z' }];
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: record, corrections: [], settlements: [], milestoneRewards: [], dismissedTodayDate: '2026-08-15' } }));
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    app.state = app.state || {}; app.state.theme = theme; app.state.providers = [];
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    (window as Window & { __fiveElementUnhandled?: string[] }).__fiveElementUnhandled = [];
    addEventListener('unhandledrejection', (event) => (window as Window & { __fiveElementUnhandled?: string[] }).__fiveElementUnhandled!.push(String(event.reason)));
  }, { status, theme });
  await page.goto('/');
  await prepareInteractiveApp(page);
}

async function assertRuntime(page: Page, errors: ReturnType<typeof collectErrors>) {
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await page.evaluate(() => (window as Window & { __fiveElementUnhandled?: string[] }).__fiveElementUnhandled)).toEqual([]);
}

test('pending Flow-Day ritual uses canonical metal semantics and opens Daily Ritual', async ({ page }) => {
  const errors = collectErrors(page); await page.setViewportSize({ width: 1440, height: 900 }); await seed(page, 'pending');
  const widget = page.locator('[data-widget-id="home-checkin"]');
  await expect(widget).toContainText('辛'); await expect(widget).toContainText('酉'); await expect(widget).toContainText('金 · 金'); await expect(widget).toContainText('立秋 · 申月');
  await expect(widget.locator('[data-element="metal"]')).toHaveCount(2);
  await expect(widget.locator('.home-checkin-machine')).toHaveAttribute('aria-label', /今日流日辛酉.*五行金.*主五行金/);
  await expect(widget.getByRole('button', { name: '留下今日潮印', exact: true })).toHaveAttribute('data-pet-safe-region', 'interactive');
  await widget.screenshot({ path: `${SCREENSHOTS}/five-element-checkin-pending-light.png` });
  await widget.locator('.home-checkin-machine__pillar').click();
  await expect(page.locator('.dt-window')).toBeVisible();
  await assertRuntime(page, errors);
});

test('completed and late states preserve the canonical record semantics', async ({ page }) => {
  const errors = collectErrors(page); await page.setViewportSize({ width: 1440, height: 900 }); await seed(page, 'completed');
  let widget = page.locator('[data-widget-id="home-checkin"]');
  await expect(widget.locator('.home-checkin-machine')).toHaveAttribute('data-home-widget-state', 'completed');
  await expect(widget).toContainText('今日潮印 12:35');
  await widget.screenshot({ path: `${SCREENSHOTS}/five-element-checkin-completed-light.png` });
  await page.evaluate(async (record) => {
    const { useCheckInStore } = await import('/src/features/tideclock/useCheckInStore.ts');
    useCheckInStore.setState({ records: [record] });
  }, checkInRecord('late'));
  widget = page.locator('[data-widget-id="home-checkin"]');
  await expect(widget.locator('.home-checkin-machine')).toHaveAttribute('data-home-widget-state', 'late');
  await expect(widget).toContainText('已留下今日潮印 · 遲到');
  await assertRuntime(page, errors);
});

test('dark and 390px remain readable, overflow-free, and CLAWD-safe', async ({ page }) => {
  const errors = collectErrors(page); await page.setViewportSize({ width: 1440, height: 900 }); await seed(page, 'completed', 'dark');
  const widget = page.locator('[data-widget-id="home-checkin"]');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await widget.screenshot({ path: `${SCREENSHOTS}/five-element-checkin-dark.png` });
  await page.setViewportSize({ width: 390, height: 844 }); await page.reload(); await prepareInteractiveApp(page);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  const widgetBox = await page.locator('[data-widget-id="home-checkin"]').boundingBox();
  const questBox = await page.locator('[data-widget-id="home-today-task"]').boundingBox();
  expect(widgetBox && questBox ? Math.max(0, Math.min(widgetBox.y + widgetBox.height, questBox.y + questBox.height) - Math.max(widgetBox.y, questBox.y)) : -1).toBe(0);
  const cta = page.locator('[data-widget-id="home-checkin"] .home-checkin-machine__completed');
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  if (await pet.isVisible()) {
    const [a, b] = await Promise.all([pet.boundingBox(), cta.boundingBox()]);
    if (a && b) expect(Math.max(0, Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))*Math.max(0, Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y))).toBe(0);
  }
  await page.screenshot({ path: `${SCREENSHOTS}/five-element-checkin-mobile-390.png`, fullPage: true });
  await assertRuntime(page, errors);
});

test('shared minute clock crosses midnight with both pillar and check-in state in sync', async ({ page }) => {
  const errors = collectErrors(page); await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.install({ time: new Date('2026-08-15T15:59:30.000Z') }); await unlockWithDefaults(page);
  await page.addInitScript(() => {
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: [{ id:'midnight',date:'2026-08-15',kind:'clock_in',status:'completed',clockInAt:'2026-08-15T12:00:00.000Z',clockOutAt:null,isLate:false,graceMinutesUsed:0,report:null,makeupReason:null,moonDewAwarded:0,ticketNumber:'MIDNIGHT',createdAt:'2026-08-15T12:00:00.000Z',updatedAt:'2026-08-15T12:00:00.000Z' }], corrections:[],settlements:[],milestoneRewards:[],dismissedTodayDate:'2026-08-15' } }));
    (window as Window & { __fiveElementUnhandled?: string[] }).__fiveElementUnhandled = [];
    addEventListener('unhandledrejection', (event) => (window as Window & { __fiveElementUnhandled?: string[] }).__fiveElementUnhandled!.push(String(event.reason)));
  });
  await page.goto('/'); await prepareInteractiveApp(page);
  const widget = page.locator('[data-widget-id="home-checkin"]'); await expect(widget).toContainText('辛'); await expect(widget).toContainText('今日潮印');
  await page.clock.runFor(31_000);
  await expect(widget).toContainText('壬'); await expect(widget.getByRole('button', { name: '留下今日潮印', exact: true })).toBeVisible();
  await assertRuntime(page, errors);
});

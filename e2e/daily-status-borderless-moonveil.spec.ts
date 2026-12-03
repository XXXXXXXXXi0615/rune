import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/daily-status-borderless-moonveil';
const NOW = new Date('2026-10-16T04:58:00');

async function boot(page: Page, width: number) {
  const errors = collectErrors(page);
  await page.route('http://127.0.0.1:47832/events', (route) => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': no telemetry\n\n',
  }));
  await page.clock.install({ time: NOW });
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const record = (date: string, status: 'completed' | 'late' | 'makeup_required') => ({
      id: `moonveil-${date}`, date, kind: 'clock_in', status,
      clockInAt: status === 'makeup_required' ? null : `${date}T04:30:00.000Z`,
      clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0,
      report: null, makeupReason: null, moonDewAwarded: 0,
      ticketNumber: `MV-${date}`, createdAt: `${date}T04:30:00.000Z`, updatedAt: `${date}T04:30:00.000Z`,
    });
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: {
      records: [record('2026-10-02', 'completed'), record('2026-10-08', 'makeup_required'), record('2026-10-15', 'late')],
      corrections: [], settlements: [],
      policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
      milestoneRewards: [], dismissedTodayDate: null,
    } }));
  });
  await page.setViewportSize({ width, height: width < 768 ? 932 : 900 });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  return { dialog, errors };
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

for (const width of [360, 390, 430, 1440]) {
  test(`${width}: icon tabs, borderless states and preserved owners`, async ({ page }, info) => {
    const { dialog, errors } = await boot(page, width);
    const tabs = dialog.getByRole('tab');
    await expect(tabs).toHaveCount(3);
    for (const label of ['報備', '飲水', '作息']) {
      const tab = dialog.getByRole('tab', { name: label, exact: true });
      await expect(tab.locator('svg')).toHaveCount(1);
      await expect(tab.locator('.dt-dock-tab-label')).toBeHidden();
      const box = await tab.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await expect(dialog.getByRole('tab', { name: '報備' })).toHaveAttribute('aria-selected', 'true');
    await dialog.getByRole('tab', { name: '報備' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(dialog.getByRole('tab', { name: '飲水' })).toHaveAttribute('aria-selected', 'true');
    await expect(dialog.getByTestId('hyd-total')).toBeVisible();
    await page.keyboard.press('End');
    await expect(dialog.getByRole('tab', { name: '作息' })).toHaveAttribute('aria-selected', 'true');
    await expect(dialog.getByLabel('作息狀態', { exact: true })).toBeVisible();
    await expect(dialog.locator('.boundary-status')).toBeVisible();
    await page.keyboard.press('Home');

    const completed = dialog.locator('[data-date-key="2026-10-02"]');
    const missed = dialog.locator('[data-date-key="2026-10-08"]');
    const future = dialog.locator('[data-date-key="2026-10-17"]');
    const today = dialog.locator('[data-date-key="2026-10-16"]');
    const ordinary = dialog.locator('[data-date-key="2026-10-07"]');
    for (const cell of [completed, missed, future, today, ordinary]) {
      const box = await cell.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    const idleStroke = await ordinary.locator('polygon').evaluate((node) => getComputedStyle(node).stroke);
    const todayStroke = await today.locator('polygon').evaluate((node) => getComputedStyle(node).stroke);
    expect(idleStroke).toBe('rgba(0, 0, 0, 0)');
    expect(todayStroke).not.toBe(idleStroke);
    await completed.click();
    await expect(completed).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.getByTestId('report-selected-date')).toContainText('準時');
    const selectedTransform = await completed.evaluate((node) => getComputedStyle(node).transform);
    expect(selectedTransform).not.toBe('none');

    if (info.project.name === 'chromium') {
      await ordinary.hover();
      await page.screenshot({ path: `${EVIDENCE}/${width}-hover-${info.project.name}.png` });
    }
    await missed.focus();
    await expect(missed).toBeFocused();
    await expect.poll(() => missed.locator('polygon').evaluate((node) => getComputedStyle(node).stroke)).not.toBe(idleStroke);
    await page.screenshot({ path: `${EVIDENCE}/${width}-focus-${info.project.name}.png` });
    await today.click();
    await page.screenshot({ path: `${EVIDENCE}/${width}-selected-today-${info.project.name}.png` });

    const metrics = await dialog.evaluate((node) => ({
      overflow: node.scrollWidth - node.clientWidth,
      statusBorder: getComputedStyle(node.querySelector('.dt-status-summary')!).borderTopWidth,
      tabListBorder: getComputedStyle(node.querySelector('.dt-dock-tabs')!).borderTopWidth,
      visibleLabels: Array.from(node.querySelectorAll<HTMLElement>('.dt-dock-tab-label')).filter((label) => label.getClientRects().length > 0).length,
    }));
    expect(metrics.overflow).toBeLessThanOrEqual(0);
    expect(metrics.statusBorder).toBe('0px');
    expect(metrics.tabListBorder).toBe('0px');
    expect(metrics.visibleLabels).toBe(0);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await completed.evaluate((node) => getComputedStyle(node).transitionDuration);
    expect(reduced).toMatch(/0\.00001s|1e-05s|0s/);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

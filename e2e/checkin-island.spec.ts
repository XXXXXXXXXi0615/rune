import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { prepareInteractiveApp, unlockWithDefaults, collectErrors, expectClean } from './helpers/unlock';

const before = process.env.CHECKIN_ISLAND_BEFORE === '1';

async function prepare(page: Page, theme = 'light') {
  await page.clock.install({ time: new Date('2026-11-12T12:00:00') });
  await unlockWithDefaults(page);
  await page.addInitScript(theme => {
    if (sessionStorage.getItem('checkin-island-fixture')) return;
    sessionStorage.setItem('checkin-island-fixture', 'true');
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    data.state = { ...data.state, theme };
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: {
      records: ['2026-11-10', '2026-11-11'].map(date => ({
        id: 'synthetic-' + date, date, kind: 'clock_in', status: 'completed',
        clockInAt: date + 'T09:00:00', clockOutAt: null, isLate: false,
        graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0,
        ticketNumber: 'fixture', createdAt: date, updatedAt: date,
      })),
    } }));
  }, theme);
  await page.goto('/tidewatch');
  await prepareInteractiveApp(page);
}

async function open(page: Page) {
  const trigger = page.getByRole('button', { name: '簽到，未簽到', exact: true });
  await trigger.click();
  const dialog = page.locator('#terminal-checkin-dialog');
  await expect(dialog).toBeVisible();
  return { dialog, trigger };
}

for (const width of [360, 390, 430, 1440]) for (const theme of ['light', 'dark']) {
  test(`${width} ${theme} runtime layout`, async ({ page }, info) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    await prepare(page, theme);
    const { dialog } = await open(page);
    await page.screenshot({ path: info.outputPath(before ? 'before.png' : 'after.png'), animations: 'disabled' });
    if (before) return;
    await expect(dialog.getByTestId('report-today-pending')).toBeVisible();
    await expect(dialog.getByTestId('report-streak')).toContainText('連續 2 天');
    await expect(dialog.getByRole('grid')).toBeHidden();
    const box = (await dialog.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(380);
    expect(box.height).toBeLessThan(440);
    expect(box.x).toBeGreaterThanOrEqual(11);
    expect(box.x + box.width).toBeLessThanOrEqual(width - 11);
    const dock = await page.locator('.mobile-tab-bar').boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(dock ? dock.y - 7 : 832);
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await dialog.getByRole('button', { name: '查看完整簽到紀錄', exact: true }).click();
    await expect(dialog.getByRole('grid')).toBeVisible();
    await expect.poll(() => dialog.locator('.rh-day').evaluateAll(nodes => Math.min(...nodes.map(node => {
      const { width, height } = node.getBoundingClientRect(); return Math.min(width, height);
    })))).toBeGreaterThanOrEqual(44);
    await dialog.getByRole('tab', { name: '年', exact: true }).click();
    await expect(dialog.locator('.rh-mini')).toHaveCount(12);
    await page.screenshot({ path: info.outputPath('history.png'), animations: 'disabled' });
    await dialog.getByRole('button', { name: '返回今日簽到', exact: true }).click();
    await expect(dialog.getByTestId('report-today-pending')).toBeVisible();
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('canonical check-in, reload, live next-day status and mood persistence', async ({ page }, info) => {
  test.skip(before);
  const errors = collectErrors(page);
  await prepare(page);
  const { dialog } = await open(page);
  const hydrationBefore = await page.evaluate(() => localStorage.getItem('lunartide-hydration-v1'));
  await dialog.getByTestId('report-action').click();
  await expect(dialog.getByTestId('report-today-result')).toContainText('已簽到');
  await expect(dialog.getByTestId('report-streak')).toContainText('連續 3 天');
  await expect(page.getByRole('button', { name: '簽到，已簽到', exact: true })).toBeAttached();
  await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
  await dialog.getByRole('slider', { name: '今日心境', exact: true }).press('End');
  page.once('dialog', prompt => prompt.dismiss());
  await dialog.getByRole('button', { name: '收合簽到浮窗' }).click();
  await expect(dialog).toHaveAttribute('data-collapsed', 'false');
  await expect(dialog.getByRole('slider', { name: '今日心境', exact: true })).toHaveValue('10');
  page.once('dialog', prompt => prompt.dismiss());
  await dialog.getByRole('button', { name: '關閉簽到浮窗' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '確認心境', exact: true }).click();
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('10 / 10');
  await page.screenshot({ path: info.outputPath('checked-in-mood.png'), animations: 'disabled' });
  const saved = await page.evaluate(() => ({
    checkin: localStorage.getItem('lunartide-check-in'), mood: localStorage.getItem('lunartide-daily-mood-v1'),
  }));
  expect(JSON.parse(saved.checkin!).state.records.filter((r: { date: string }) => r.date === '2026-11-12')).toHaveLength(1);
  await page.reload();
  await prepareInteractiveApp(page);
  await page.getByRole('button', { name: '簽到，已簽到', exact: true }).click();
  await expect(dialog.getByTestId('report-today-result')).toBeVisible();
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('10 / 10');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-daily-mood-v1'))).toBe(saved.mood);
  await page.clock.fastForward(12 * 60 * 60_000 + 60_000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(dialog.getByTestId('report-today-pending')).toBeVisible();
  await expect(dialog.getByTestId('report-streak')).toContainText('連續 3 天');
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('尚未記錄');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-hydration-v1'))).toBe(hydrationBefore);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('collapse, focus containment, outside dismissal and deep link', async ({ page }, info) => {
  test.skip(before);
  await prepare(page);
  const { dialog, trigger } = await open(page);
  const beforeStorage = await page.evaluate(() => localStorage.getItem('lunartide-check-in'));
  const collapse = dialog.getByRole('button', { name: '收合簽到浮窗' });
  await expect(collapse).toBeFocused();
  await collapse.press('Enter');
  await expect(dialog).toHaveAttribute('data-collapsed', 'true');
  await expect(dialog.getByRole('button', { name: '簽到', exact: true })).toBeHidden();
  await expect(dialog).toContainText('今日未簽到 · 連續 2 天');
  await expect.poll(async () => (await dialog.boundingBox())!.height).toBeLessThan(100);
  await page.screenshot({ path: info.outputPath('collapsed.png'), animations: 'disabled' });
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press(info.project.name === 'webkit' ? 'Alt+Tab' : 'Tab');
    expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  await dialog.getByRole('button', { name: '展開簽到浮窗' }).click();
  await expect(dialog.getByTestId('report-action')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await expect(dialog).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-check-in'))).toBe(beforeStorage);
  await page.goto('/tidewatch?panel=checkin');
  await prepareInteractiveApp(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '關閉簽到浮窗' }).click();
  await expect(dialog).toHaveCount(0).catch(async error => {
    await writeFile(info.outputPath('close-debug.json'), JSON.stringify(await dialog.evaluateAll(nodes => nodes.map(el => ({ html: el.outerHTML.slice(0, 1800), style: { opacity: getComputedStyle(el).opacity, display: getComputedStyle(el).display }, url: location.href }))), null, 2));
    throw error;
  });
  await expect(page).toHaveURL(/\/tidewatch$/);
});

test('history navigation is read-only, empty history and short viewport scrolling', async ({ page }) => {
  test.skip(before);
  await page.setViewportSize({ width: 360, height: 560 });
  await prepare(page);
  const { dialog } = await open(page);
  const saved = await page.evaluate(() => localStorage.getItem('lunartide-check-in'));
  await dialog.getByRole('button', { name: '查看完整簽到紀錄', exact: true }).click();
  const today = dialog.locator('[data-date-key="2026-11-12"]');
  await today.focus(); await today.press('ArrowLeft');
  const previous = dialog.locator('[data-date-key="2026-11-11"]');
  await expect(previous).toBeFocused(); await previous.press('Enter');
  await expect(dialog.getByTestId('report-selected-date')).toContainText('已簽到');
  await expect(dialog.getByTestId('daily-mood-summary')).toHaveAttribute('data-mood-date-key', '2026-11-11');
  await dialog.getByRole('tab', { name: '年', exact: true }).click();
  await dialog.getByRole('button', { name: '2026 年 12 月，開啟月視圖', exact: true }).click();
  await dialog.getByRole('button', { name: '下個月', exact: true }).click();
  await expect(dialog.locator('.rh-period')).toContainText('2027 年 1 月');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-check-in'))).toBe(saved);
  const close = await dialog.getByRole('button', { name: '關閉簽到浮窗' }).boundingBox();
  expect(close!.y).toBeGreaterThanOrEqual(0);
  const body = dialog.locator('.dt-dock-body');
  expect(await body.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await page.keyboard.press('Escape');
  await page.evaluate(() => localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: [] } })));
  await page.reload(); await prepareInteractiveApp(page); await open(page);
  await expect(dialog.getByTestId('report-streak')).toContainText('連續 0 天');
  await dialog.getByRole('button', { name: '查看完整簽到紀錄', exact: true }).click();
  await expect(dialog.locator('.rh-day:not([data-status="beforeStart"])')).toHaveCount(0);
});

for (const theme of ['light', 'dark']) test(`custom wallpaper, material and contrast ${theme}`, async ({ page }, info) => {
  test.skip(before);
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page, theme);
  // Disposable image through the real Terminal wallpaper import/apply UI.
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 800;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#77b9ec'; ctx.fillRect(0, 0, 400, 800);
    for (let y = 0; y < 800; y += 100) {
      ctx.fillStyle = y % 200 ? '#071525' : '#f5fbff'; ctx.fillRect(0, y, 400, 40);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByRole('link', { name: '終端設定' }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '上傳終端壁紙' }).click()]);
  await chooser.setFiles({ name: 'synthetic-contrast.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.getByRole('button', { name: '套用終端壁紙' }).click();
  await expect(page.getByText('已保存終端壁紙。')).toBeVisible();
  await page.goBack();
  await expect(page.locator('.terminal-wallpaper-image')).toBeVisible();
  const { dialog } = await open(page);
  await expect(dialog).toHaveCSS('opacity', '1');
  const material = await dialog.evaluate((el, theme) => {
    const style = getComputedStyle(el);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const rgba = (color: string) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
    const lum = (color: number[]) => color.slice(0, 3).reduce((sum, c, i) => { const v = c / 255; return sum + (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i]; }, 0);
    const bg = rgba(style.backgroundColor), alpha = bg[3] / 255;
    const background = lum(bg.slice(0, 3).map(c => c * alpha + (theme === 'light' ? 0 : 255) * (1 - alpha)));
    const contrast = ['--rp-text', '--rp-muted'].map(token => { const foreground = lum(rgba(style.getPropertyValue(token))); return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05); });
    return { fill: style.backgroundColor, alpha, filter: style.backdropFilter, backdrop: getComputedStyle(el, '::backdrop').backgroundColor, opacity: style.opacity, contrast,
      nestedBlur: [...el.querySelectorAll('*')].filter(child => { const filter = getComputedStyle(child).backdropFilter; return filter && filter !== 'none'; }).length };
  }, theme);
  await writeFile(info.outputPath('material.json'), JSON.stringify(material, null, 2));
  expect(material.alpha).toBeLessThan(1); expect(material.alpha).toBeGreaterThan(.5);
  expect(material.opacity).toBe('1'); expect(material.backdrop).toBe('rgba(0, 0, 0, 0)');
  expect(material.filter).toContain('blur'); expect(material.nestedBlur).toBe(0);
  material.contrast.forEach(ratio => expect(ratio).toBeGreaterThanOrEqual(4.5));
  await page.screenshot({ path: info.outputPath('custom-wallpaper.png'), animations: 'disabled' });
  await page.emulateMedia({ contrast: 'more', reducedMotion: 'reduce' });
  await expect(dialog).toHaveCSS('backdrop-filter', 'none');
  await expect(dialog).toHaveCSS('transition-duration', '0s');
  expect(await dialog.evaluate(el => getComputedStyle(el).backgroundColor)).toMatch(/^rgb\(/);
  await page.screenshot({ path: info.outputPath('pearl.png'), animations: 'disabled' });
});

test('touch and reduced motion preserve check-in and dismissal', async ({ browser }, info) => {
  test.skip(before);
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await prepare(page);
    await page.getByRole('button', { name: '簽到，未簽到', exact: true }).tap();
    const dialog = page.locator('#terminal-checkin-dialog');
    await dialog.getByTestId('report-action').tap();
    await expect(dialog.getByTestId('report-today-result')).toBeVisible();
    await dialog.getByRole('button', { name: '收合簽到浮窗' }).tap();
    await expect(dialog).toHaveAttribute('data-collapsed', 'true');
    await page.screenshot({ path: info.outputPath('touch-collapsed.png'), animations: 'disabled' });
    await page.touchscreen.tap(2, 2);
    await expect(dialog).toHaveCount(0);
  } finally { await context.close(); }
});

test('reduced transparency uses Pearl', async ({ page, context }, info) => {
  test.skip(before || info.project.name !== 'chromium', 'WebKit has no reduced-transparency emulation in this runner; contrast fallback is tested separately.');
  await prepare(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  const { dialog } = await open(page);
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches)).toBe(true);
  await expect(dialog).toHaveCSS('backdrop-filter', 'none');
  await page.screenshot({ path: info.outputPath('reduced-transparency.png'), animations: 'disabled' });
});

test('enlarged text, keyboard mood cancel and routine remain reachable', async ({ page }, info) => {
  test.skip(before);
  await page.setViewportSize({ width: 360, height: 740 });
  await prepare(page);
  await page.evaluate(() => document.documentElement.style.setProperty('--font-scale', '2'));
  const { dialog, trigger } = await open(page);
  const edit = dialog.getByRole('button', { name: '編輯心境', exact: true });
  await edit.focus(); await edit.press('Enter');
  const slider = dialog.getByRole('slider', { name: '今日心境', exact: true });
  await slider.press('Home');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('尚未記錄');
  expect(await dialog.locator('.dt-dock-body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath('200-percent-text.png'), animations: 'disabled' });
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.evaluate(() => document.documentElement.style.setProperty('--font-scale', '1'));
  await page.getByRole('button', { name: /^作息，/ }).click();
  const routine = page.getByRole('dialog', { name: '作息', exact: true });
  await expect(routine.locator('.usage-ctrl-content')).toBeVisible();
  await page.keyboard.press('Escape'); await expect(routine).toHaveCount(0);
  await page.getByTestId('top-utility-main').click();
  await expect(page.getByRole('dialog', { name: '喝水', exact: true })).toBeVisible();
  await expect(page.getByTestId('report-action')).toHaveCount(0);
});

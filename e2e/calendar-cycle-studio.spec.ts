import { expect, test, type Page } from '@playwright/test';

const day = '2026-11-11';
const storageKey = 'lunartide_period_records_v1';
const regular = ['2026-08-22', '2026-09-19', '2026-10-17'];
const records = (starts: string[]) => starts.map((startDate, index) => ({
  id: `synthetic-cycle-${index}`, startDate, endDate: startDate, flowLevel: '中',
  mood: 'calm', notes: 'synthetic-cycle-private-note', symptoms: [], createdAt: index, _schemaVersion: 1,
}));

async function setup(page: Page, theme: 'light' | 'dark', starts = regular, date = day, range = 'month') {
  const outgoing: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (`${request.url()} ${request.postData() ?? ''}`.includes('synthetic-cycle-')) outgoing.push(request.method());
  });
  await page.route('http://127.0.0.1:47832/events', route =>
    route.fulfill({ contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: ': fixture\n\n' }));
  await page.addInitScript(({ theme, key, data }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme }, version: 0 }));
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(data));
  }, { theme, key: storageKey, data: records(starts) });
  await page.clock.install({ time: new Date('2026-11-11T04:00:00Z') });
  await page.goto(`/calendar?date=${date}&range=${range}`);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  return { outgoing, errors };
}

const entry = (page: Page) => page.getByRole('button', { name: 'Selene', exact: true });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Selene', exact: true });
const closeBtn = (page: Page) => panel(page).getByRole('button', { name: '關閉 Selene' });
const moreBtn = (page: Page) => panel(page).getByRole('button', { name: '更多' });
const addBtn = (page: Page) => panel(page).getByTestId('cycle-studio-add');
const readRecords = (page: Page) => page.evaluate(key => localStorage.getItem(key), storageKey);

async function expectCentered(page: Page) {
  await expect.poll(() => panel(page).evaluate(node => {
    const rect = node.getBoundingClientRect();
    const viewport = window.visualViewport;
    const x = (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth) / 2;
    const y = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight) / 2;
    return Math.max(Math.abs(rect.left + rect.width / 2 - x), Math.abs(rect.top + rect.height / 2 - y));
  })).toBeLessThanOrEqual(1);
}

const layouts = [
  [360, 800, 'day'],
  [390, 844, 'week'],
  [430, 932, 'month'],
  [1440, 900, 'month'],
] as const;
const themes = ['light', 'dark'] as const;
for (const { width, height, range, theme } of layouts.flatMap(([width, height, range]) =>
  themes.map(theme => ({ width, height, range, theme })))) {
  test(`Selene centers in ${range} at ${width}px (${theme})`, async ({ browser }) => {
    const page = await browser.newPage({
      viewport: { width, height }, hasTouch: width < 768,
      timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce',
    });
    try {
      const { outgoing, errors } = await setup(page, theme, regular, day, range);
      const original = await readRecords(page);
      if (width < 768) await entry(page).tap();
      else await entry(page).press('Enter');
      await expect(panel(page)).toBeFocused();
      await expect(panel(page)).toContainText('2026-11-12 – 2026-11-16');
      await expect(panel(page).getByRole('heading', { name: 'Selene' })).toBeVisible();
      await expect(panel(page)).toContainText('輕輕記下身體的月相');
      await moreBtn(page).click();
      await expect(panel(page)).toContainText('實線：實際紀錄');
      await expect(panel(page)).toContainText('虛線：系統預測');
      await expect(panel(page).locator('.cycle-phase-list li')).toHaveCount(4);
      await moreBtn(page).click();
      await expect(moreBtn(page)).toHaveAttribute('aria-expanded', 'false');
      await expectCentered(page);
      const geometry = await panel(page).evaluate(node => {
        const popup = node.getBoundingClientRect();
        const layer = getComputedStyle(node.parentElement!);
        const surface = getComputedStyle(node);
        return {
          popup: popup.toJSON(),
          dockTop: document.querySelector('.mobile-dock-host :is(.mobile-tab-bar, .mobile-dock-reveal)')!.getBoundingClientRect().top,
          backdrop: layer.backgroundColor, backdropBlur: layer.backdropFilter || layer.webkitBackdropFilter,
          fill: surface.backgroundColor, blur: surface.backdropFilter || surface.webkitBackdropFilter,
          contentBlur: getComputedStyle(node.querySelector('.rune-glass-surface__content')!).backdropFilter,
        };
      });
      const { popup } = geometry;
      expect(popup.left).toBeGreaterThanOrEqual(7);
      expect(popup.right).toBeLessThanOrEqual(width - 7);
      expect(popup.top).toBeGreaterThanOrEqual(7);
      expect(popup.bottom).toBeLessThanOrEqual(height - 7);
      expect(popup.height).toBeLessThanOrEqual(480);
      expect(popup.width).toBeCloseTo(Math.min(380, width - 16), 0);
      expect(popup.bottom).toBeLessThan(geometry.dockTop);
      expect(geometry.backdrop).toBe('rgba(0, 0, 0, 0)');
      expect(geometry.backdropBlur).toBe('none');
      expect(geometry.fill).toMatch(/rgba\(.*0\.(48|56)\)$/);
      expect(geometry.blur).toContain('blur(10px)');
      expect(geometry.contentBlur).toBe('none');
      expect(await page.locator('#app').evaluate(el => el.inert)).toBe(true);
      const lastRow = panel(page).getByRole('button', { name: '編輯紀錄 2026-08-22' });
      await lastRow.focus();
      await page.keyboard.press('Tab');
      await expect(closeBtn(page)).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(lastRow).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(panel(page)).toHaveCount(0);
      await expect(entry(page)).toBeFocused();
      expect(await page.locator('#app').evaluate(el => el.inert)).toBe(false);
      const url = page.url();
      if (width < 768) {
        await entry(page).tap();
        await page.touchscreen.tap(4, 4);
      } else {
        await entry(page).click();
        await page.mouse.click(4, 4);
      }
      await expect(panel(page)).toHaveCount(0);
      await expect(entry(page)).toBeFocused();
      await expect(page).toHaveURL(url);
      expect(await readRecords(page)).toBe(original);
      expect(outgoing).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  });
}

test('calendar separates four estimates and actual records; display preference survives reload', async ({ page }) => {
  const { outgoing, errors } = await setup(page, 'light', regular, '2026-10-29');
  const month = page.locator('.ct-month-grid');
  const actual = month.locator('[data-date="2026-10-17"]');
  await expect(actual.locator('[data-actual="true"]')).toHaveCount(1);
  await expect(actual.locator('[data-cycle-mark="follicular"]')).toHaveCount(1);
  await expect(actual).toHaveAttribute('aria-description', /經期紀錄.*預估卵泡期/);
  await expect(month.locator('[data-cycle-mark="ovulation"]').first()).toBeVisible();
  await expect(month.locator('[data-cycle-mark="luteal"]').first()).toBeVisible();
  await page.getByRole('button', { name: '下個月' }).click();
  await expect(month.locator('[data-cycle-mark="menstruation"]:not([data-actual])').first()).toBeVisible();
  await entry(page).click();
  await moreBtn(page).click();
  await panel(page).getByRole('switch', { name: '顯示週期預測' }).click();
  await expect(panel(page)).toContainText('已隱藏預測');
  await page.keyboard.press('Escape');
  await expect(month.locator('[data-cycle-mark]:not([data-actual])')).toHaveCount(0);
  await page.reload();
  await expect(actual.locator('[data-actual="true"]')).toHaveCount(1);
  await expect(month.locator('[data-cycle-mark]:not([data-actual])')).toHaveCount(0);
  expect(outgoing).toEqual([]);
  expect(errors).toEqual([]);
});

test('new record, edit, discard and reload use the same dates, flow and mood', async ({ page }) => {
  const { outgoing, errors } = await setup(page, 'light', [], '2026-12-31');
  const sheet = page.getByTestId('period-record-sheet');
  await page.locator('.ct-month-grid [data-date="2027-01-02"]').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '在這天記錄' }).click();
  await page.getByRole('menuitem', { name: '記錄經期' }).click();
  await expect(sheet.getByRole('button', { name: '開始日期' })).toContainText('2026 年 11 月 11 日');
  await sheet.getByRole('button', { name: '取消' }).click();

  await entry(page).click();
  await expect(panel(page)).toContainText('等待記錄');
  await expect(panel(page)).toContainText('再記幾次開始日期');
  await expect(panel(page)).toContainText('還沒有紀錄。');
  await moreBtn(page).click();
  await expect(panel(page).locator('.cycle-phase-list li')).toHaveCount(4);
  await expect(panel(page).locator('.cycle-phase-date')).toHaveCount(0);
  await moreBtn(page).click();
  await addBtn(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(sheet.getByRole('button', { name: '開始日期' })).toContainText('2026 年 11 月 11 日');
  await sheet.getByTestId('period-ended-toggle').click();
  await expect(sheet.getByRole('button', { name: '結束日期' })).toContainText('2026 年 11 月 11 日');
  await sheet.getByRole('radio', { name: '中', exact: true }).click();
  await sheet.getByRole('slider', { name: '心情' }).press('End');
  await sheet.getByRole('button', { name: '儲存' }).click();
  const edit = panel(page).getByRole('button', { name: /編輯紀錄 2026-11-11/ });
  await expect(edit).toContainText('中');
  await expect(edit).toContainText('風暴');
  await edit.click();
  await sheet.getByRole('radio', { name: '輕', exact: true }).click();
  await sheet.getByRole('button', { name: '儲存' }).click();
  await expect(edit).toContainText('輕');
  const saved = await readRecords(page);
  await edit.click();
  await sheet.getByRole('radio', { name: '重', exact: true }).click();
  await sheet.getByRole('button', { name: '取消' }).click();
  await sheet.getByRole('button', { name: '捨棄', exact: true }).click();
  await expect(edit).toBeFocused();
  expect(await readRecords(page)).toBe(saved);
  await page.keyboard.press('Escape');
  await expect(entry(page)).toBeFocused();
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await entry(page).click();
  await expect(edit).toContainText('輕');
  await expect(edit).toContainText('風暴');
  await edit.click();
  await sheet.getByRole('button', { name: '刪除', exact: true }).click();
  await sheet.getByRole('button', { name: '確認刪除', exact: true }).click();
  await expect(panel(page)).toContainText('還沒有紀錄。');
  expect(await readRecords(page)).toBe('[]');
  expect(outgoing).toEqual([]);
  expect(errors).toEqual([]);
});

test('irregular dates withhold estimates, including in another time zone', async ({ browser }) => {
  const page = await browser.newPage({ timezoneId: 'America/New_York' });
  try {
    await setup(page, 'dark', ['2026-08-25', '2026-09-13', '2026-10-17']);
    await entry(page).click();
    await expect(panel(page)).toContainText('這幾次節奏不太穩定，先不預估。');
    await expect(panel(page).getByRole('button', { name: /^編輯紀錄/ })).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ct-month-grid [data-cycle-mark]:not([data-actual])')).toHaveCount(0);
  } finally {
    await page.close();
  }
});

test('history scrolls inside a short popover while close and add stay visible', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 520 });
  const starts = ['2026-06-27', '2026-07-25', ...regular];
  await setup(page, 'light', starts);
  const original = await readRecords(page);
  await entry(page).click();
  const popup = panel(page);
  const edit = popup.getByRole('button', { name: /^編輯紀錄/ });
  const close = closeBtn(page);
  await expect(edit).toHaveCount(starts.length);
  await edit.last().focus();
  await expect(edit.last()).toBeInViewport();
  await expect.poll(() => popup.locator('.cycle-scroll').evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  await popup.locator('.cycle-scroll').evaluate(node => { node.scrollTop = 0; });
  await expect(addBtn(page)).toBeInViewport({ ratio: 1 });
  await expect(close).toBeInViewport({ ratio: 1 });
  await edit.last().press('Enter');
  const sheet = page.getByTestId('period-record-sheet');
  await expect(sheet.getByRole('button', { name: '開始日期' })).toContainText('2026 年 6 月 27 日');
  await sheet.getByRole('button', { name: '取消' }).click();
  await expect(edit.last()).toBeFocused();
  await close.click();
  await expect(entry(page)).toBeFocused();
  expect(await readRecords(page)).toBe(original);
});

test('popover opened from a calendar chip stays centered and returns to the toolbar if that chip is removed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 480 });
  await setup(page, 'dark', regular, day, 'day');
  const chip = page.getByRole('button', { name: '預估黃體期', exact: true });
  await chip.click();
  await expectCentered(page);
  await closeBtn(page).click();
  await expect(chip).toBeFocused();
  await chip.click();
  await moreBtn(page).click();
  await panel(page).getByRole('switch', { name: '顯示週期預測' }).click();
  await expect(page.locator('.ct-period-chip[data-cycle-source="estimate"]')).toHaveCount(0);
  await expectCentered(page);
  await page.keyboard.press('Escape');
  await expect(entry(page)).toBeFocused();
});

test('popover centers independently of the trigger and follows viewport resizing', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await setup(page, 'light');
  await page.addStyleTag({ content: '#app { margin-inline: auto 0 !important; }' });
  const anchorRight = await entry(page).evaluate(node => node.getBoundingClientRect().right);
  expect(anchorRight).toBeGreaterThan(1380);
  await entry(page).click();
  await expectCentered(page);
  await page.setViewportSize({ width: 1024, height: 700 });
  await expectCentered(page);
  await page.keyboard.press('Escape');
  await expect(entry(page)).toBeFocused();
});

test('Chromium reduced transparency uses a solid surface with no backdrop blur', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Reduced-transparency media emulation uses Chromium DevTools');
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }, { name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await setup(page, 'dark');
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches)).toBe(true);
  await entry(page).click();
  const surface = await page.evaluate(() => {
    const swatch = document.createElement('span');
    swatch.style.backgroundColor = 'var(--surface)';
    document.body.append(swatch);
    const color = getComputedStyle(swatch).backgroundColor;
    swatch.remove();
    return color;
  });
  await expect(panel(page)).toHaveCSS('backdrop-filter', 'none');
  const pearl = await panel(page).evaluate(node => getComputedStyle(node).getPropertyValue('--rune-glass-solid').trim());
  await expect(panel(page)).toHaveCSS('background-color', pearl);
  await addBtn(page).click();
  const sheet = page.getByTestId('period-record-sheet');
  await expect(sheet).toHaveCSS('backdrop-filter', 'none');
  await expect(sheet).toHaveCSS('background-color', surface);
  await expect(sheet).toHaveCSS('animation-name', 'none');
});

test('increased contrast uses Pearl over the actual wallpaper layer', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('lunartide-wallpaper-settings-v1', JSON.stringify({
      state: { applied: { backgroundKind: 'builtin', builtinId: 'quiet-dawn' } }, version: 0,
    }));
  });
  await setup(page, 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-wallpaper-image', 'true');
  await entry(page).click();
  await expect(panel(page)).toHaveCSS('backdrop-filter', /blur\(10px\)/);
  await expect(panel(page)).toHaveCSS('background-color', /\/ 0\.87\)/);
  await page.emulateMedia({ contrast: 'more' });
  expect(await page.evaluate(() => matchMedia('(prefers-contrast: more)').matches)).toBe(true);
  const pearl = await panel(page).evaluate(node => getComputedStyle(node).getPropertyValue('--rune-glass-solid').trim());
  await expect(panel(page)).toHaveCSS('background-color', pearl);
  await expect(panel(page)).toHaveCSS('backdrop-filter', 'none');
  await expect(panel(page).locator('.rune-glass-surface__optics')).toBeHidden();
});

test('Chromium forced colors preserves the record and estimate marker shapes', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Forced colors emulation is verified in Chromium');
  await page.emulateMedia({ forcedColors: 'active' });
  await setup(page, 'light');
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
  await entry(page).click();
  await expect(panel(page)).toHaveCSS('backdrop-filter', 'none');
  await moreBtn(page).click();
  await expect(panel(page).locator('.cycle-key [data-actual]')).toHaveCSS('border-top-style', 'solid');
  await expect(panel(page).locator('.cycle-key [data-cycle-mark]:not([data-actual])')).toHaveCSS('border-top-style', 'dashed');
  await expect(addBtn(page)).toBeVisible();
});
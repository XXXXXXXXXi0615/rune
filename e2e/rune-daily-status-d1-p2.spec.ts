import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { decodePng } from './helpers/png';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const evidence = 'docs/reports/evidence/rune-daily-status-d1-p2';
const wallpaper = '/branding/rune/rune-login-reference-board.png';
const PROTECTED_KEYS = ['lunartide-check-in', 'lunartide-daily-mood-v1', 'lunartide-daily-tide-window-position'] as const;
const TINT = {
  light: { rgb: [218, 236, 250] as const, alpha: .18 },
  dark: { rgb: [10, 30, 50] as const, alpha: .18 },
};
const LOCAL = {
  light: { rgb: [246, 247, 246] as const, alpha: .22 },
  dark: { rgb: [18, 36, 52] as const, alpha: .26 },
};
const SOLID = { light: [240, 240, 236] as const, dark: [27, 40, 57] as const };

type Theme = keyof typeof TINT;
type Backdrop = 'wallpaper' | 'red' | 'blue';

async function setBackdrop(page: Page, theme: Theme, mode: Backdrop) {
  await page.evaluate(({ nextTheme, image, backdrop }) => {
    document.documentElement.setAttribute('data-theme', nextTheme);
    const app = document.querySelector<HTMLElement>('#app')!;
    if (backdrop === 'wallpaper') {
      app.style.backgroundImage = `linear-gradient(rgba(12,18,30,.08), rgba(12,18,30,.08)), url(${image})`;
      app.style.backgroundSize = 'cover';
      app.style.backgroundPosition = 'center';
      app.style.backgroundColor = '';
    } else {
      app.style.backgroundImage = 'none';
      app.style.backgroundSize = '';
      app.style.backgroundPosition = '';
      app.style.backgroundColor = backdrop === 'red' ? '#c81e1e' : '#1e3ec8';
    }
  }, { nextTheme: theme, image: wallpaper, backdrop: mode });
  await page.waitForTimeout(220);
}

async function readProtected(page: Page) {
  return page.evaluate((keys) => Object.fromEntries(
    keys.map((key) => [key, localStorage.getItem(key)]),
  ), [...PROTECTED_KEYS]) as Promise<Record<string, string | null>>;
}

async function openDialog(page: Page, viewport: { width: number; height: number }, theme: Theme) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.setViewportSize(viewport);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await setBackdrop(page, theme, 'wallpaper');
  const protectedBefore = await readProtected(page);
  const trigger = page.getByTestId('top-utility-main');
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '每日報備', exact: true });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  await page.waitForTimeout(450);
  return { dialog, errors, trigger, protectedBefore };
}

function parseRgba(value: string): [number, number, number, number] {
  const match = value.match(/rgba?\(([^)]+)\)/);
  if (!match) throw new Error(`unsupported color syntax: ${value}`);
  const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) {
    return [parts[0], parts[1], parts[2], Number.isFinite(parts[3]) ? parts[3] : 1];
  }
  throw new Error(`unsupported color syntax: ${value}`);
}

function expectColor(actual: string, expected: readonly [number, number, number], alpha: number) {
  const parsed = parseRgba(actual);
  expect(parsed[0]).toBeCloseTo(expected[0], 0);
  expect(parsed[1]).toBeCloseTo(expected[1], 0);
  expect(parsed[2]).toBeCloseTo(expected[2], 0);
  expect(parsed[3]).toBeCloseTo(alpha, 2);
}

function relativeLuminance(r: number, g: number, b: number) {
  const channel = (value: number) => {
    const v = value / 255;
    return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  };
  return .2126 * channel(r) + .7152 * channel(g) + .0722 * channel(b);
}

function percentile(values: number[], fraction: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * fraction)))];
}

function imageStats(buffer: Buffer) {
  const png = decodePng(buffer);
  const count = png.width * png.height;
  const lums: number[] = [];
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < count; i++) {
    const offset = i * png.channels;
    r += png.data[offset];
    g += png.data[offset + 1];
    b += png.data[offset + 2];
    lums.push(relativeLuminance(png.data[offset], png.data[offset + 1], png.data[offset + 2]));
  }
  return { mean: [r / count, g / count, b / count] as [number, number, number], lums };
}

async function interiorShot(page: Page, dialog: Locator) {
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  return page.screenshot({
    clip: {
      x: box!.x + 10,
      y: box!.y + 10,
      width: Math.max(1, box!.width - 20),
      height: Math.max(1, box!.height - 20),
    },
  });
}

async function transmission(page: Page, dialog: Locator, theme: Theme) {
  await setBackdrop(page, theme, 'red');
  const red = imageStats(await interiorShot(page, dialog)).mean;
  await setBackdrop(page, theme, 'blue');
  const blue = imageStats(await interiorShot(page, dialog)).mean;
  await setBackdrop(page, theme, 'wallpaper');
  const delta = red.map((value, index) => Math.abs(value - blue[index])) as [number, number, number];
  return { red, blue, delta, total: delta[0] + delta[1] + delta[2] };
}

async function contrastOverWallpaper(page: Page, dialog: Locator, theme: Theme) {
  const summary = dialog.locator('.dt-status-summary');
  const background = imageStats(await summary.screenshot());
  const textShot = imageStats(await summary.locator('strong').screenshot());
  const backgroundLum = percentile(background.lums, .5);
  const textLum = percentile(textShot.lums, theme === 'dark' ? .95 : .05);
  const ratio = (Math.max(backgroundLum, textLum) + .05) / (Math.min(backgroundLum, textLum) + .05);
  return { backgroundLum, textLum, ratio };
}

async function hitTestable(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) return false;
  return locator.evaluate((element, point) => {
    const hit = document.elementFromPoint(point.x, point.y);
    return !!hit && (hit === element || element.contains(hit));
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

test.beforeAll(async () => { await mkdir(evidence, { recursive: true }); });
test.setTimeout(90000);

/* ── A. Material, transmission, contrast, geometry, expand/collapse matrix ── */
for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`A. ${viewport.width}x${viewport.height} ${theme}: moon glass, transmission and expanded geometry`, async ({ page }, info) => {
      const { dialog, errors, protectedBefore } = await openDialog(page, viewport, theme);
      const tag = `${viewport.width}x${viewport.height}-${theme}`;

      await expect(dialog).toHaveAttribute('data-rune-glass-variant', 'moon');
      await expect(dialog).toHaveAttribute('data-rune-glass-scrim', 'local');
      await expect(dialog).toHaveAttribute('aria-modal', 'true');
      await expect(dialog.getByTestId('report-calendar')).toBeHidden();
      await expect(dialog.getByTestId('report-note')).toBeHidden();

      const compact = await dialog.evaluate((element) => {
        const shell = getComputedStyle(element);
        const body = getComputedStyle(element.querySelector('.dt-dock-body')!);
        const summary = getComputedStyle(element.querySelector('.dt-status-summary')!);
        const region = element.querySelector<HTMLElement>('.rp-calendar-region')!;
        const blurOwners = [element as HTMLElement, ...Array.from(element.querySelectorAll<HTMLElement>('*'))]
          .filter((node) => {
            const value = getComputedStyle(node).backdropFilter;
            return value && value !== 'none';
          })
          .map((node) => node.className || node.tagName);
        const rect = element.getBoundingClientRect();
        return {
          shellBackground: shell.backgroundColor,
          shellBackgroundImage: shell.backgroundImage,
          shellBlur: shell.backdropFilter,
          bodyBackground: body.backgroundColor,
          textColor: shell.color,
          summaryBackground: summary.backgroundColor,
          summaryBackgroundImage: summary.backgroundImage,
          summaryBlur: summary.backdropFilter,
          blurOwners,
          regionRows: getComputedStyle(region).gridTemplateRows,
          regionHeight: region.getBoundingClientRect().height,
          regionInert: region.getAttribute('inert') !== null,
          regionHidden: region.getAttribute('aria-hidden'),
          width: rect.width,
          height: rect.height,
          top: rect.top,
          bottom: rect.bottom,
          overflowX: element.scrollWidth - element.clientWidth,
          viewport: { width: innerWidth, height: innerHeight },
        };
      });

      expectColor(compact.shellBackground, TINT[theme].rgb, TINT[theme].alpha);
      expect(compact.shellBackgroundImage).toBe('none');
      expect(compact.shellBlur).toContain('blur(24px)');
      expectColor(compact.bodyBackground, LOCAL[theme].rgb, LOCAL[theme].alpha);
      expect(compact.summaryBackgroundImage).toBe('none');
      expect(compact.summaryBlur).toBe('none');
      expect(compact.blurOwners).toHaveLength(1);
      expect(compact.regionRows).toBe('0px');
      expect(compact.regionHeight).toBeLessThanOrEqual(1);
      expect(compact.regionInert).toBe(true);
      expect(compact.regionHidden).toBe('true');
      expect(compact.overflowX).toBeLessThanOrEqual(1);
      expect(compact.height).toBeLessThanOrEqual(520);
      expect(compact.top).toBeGreaterThanOrEqual(0);
      expect(compact.bottom).toBeLessThanOrEqual(viewport.height + 1);
      expect(await page.locator('.dt-sheet-backdrop').evaluate((element) => getComputedStyle(element).backdropFilter)).toBe('none');

      // Collapsed dates cannot take focus even though the calendar stays mounted.
      const collapsedCell = dialog.locator('[data-date-key]').first();
      await collapsedCell.evaluate((element) => (element as HTMLElement).focus());
      expect(await collapsedCell.evaluate((element) => document.activeElement === element)).toBe(false);

      const contrast = await contrastOverWallpaper(page, dialog, theme);
      expect(contrast.ratio).toBeGreaterThanOrEqual(4.5);

      const optical = await transmission(page, dialog, theme);
      expect(optical.total).toBeGreaterThanOrEqual(12);

      await page.screenshot({ path: `${evidence}/A-compact-${tag}-${info.project.name}.png` });

      await dialog.getByRole('button', { name: '查看詳細紀錄' }).click();
      await expect(dialog.getByTestId('report-calendar')).toBeVisible();
      await expect(dialog.getByTestId('report-note')).toBeVisible();
      await page.waitForTimeout(400);
      expect(await dialog.evaluate((element) => element.getAttribute('data-probe'))).toBeNull();
      await dialog.evaluate((element) => element.setAttribute('data-probe', 'same-host'));

      const expanded = await dialog.evaluate((element) => {
        const body = element.querySelector<HTMLElement>('.dt-dock-body')!;
        const region = element.querySelector<HTMLElement>('.rp-calendar-region')!;
        const rect = element.getBoundingClientRect();
        return {
          width: rect.width,
          height: rect.height,
          top: rect.top,
          bottom: rect.bottom,
          overflowX: element.scrollWidth - element.clientWidth,
          bodyOverflowX: body.scrollWidth - body.clientWidth,
          scrollable: body.scrollHeight > body.clientHeight + 1,
          regionRows: getComputedStyle(region).gridTemplateRows,
          regionInert: region.getAttribute('inert') !== null,
          regionHidden: region.getAttribute('aria-hidden'),
        };
      });
      expect(expanded.overflowX).toBeLessThanOrEqual(1);
      expect(expanded.bodyOverflowX).toBeLessThanOrEqual(1);
      expect(expanded.regionInert).toBe(false);
      expect(expanded.regionHidden).toBe('false');
      expect(Number.parseFloat(expanded.regionRows)).toBeGreaterThan(100);
      expect(expanded.height).toBeLessThanOrEqual(viewport.height - 20 + 1);
      expect(expanded.top).toBeGreaterThanOrEqual(0);
      expect(expanded.bottom).toBeLessThanOrEqual(viewport.height + 1);
      expect(await dialog.getAttribute('data-probe')).toBe('same-host');
      expect(await page.getByRole('dialog', { name: '每日報備', exact: true }).count()).toBe(1);
      expect(await hitTestable(dialog.getByRole('button', { name: '關閉', exact: true }))).toBe(true);
      expect(await hitTestable(dialog.getByRole('button', { name: '收合詳細紀錄' }))).toBe(true);

      await page.screenshot({ path: `${evidence}/A-expanded-${tag}-${info.project.name}.png` });

      await dialog.getByRole('button', { name: '收合詳細紀錄' }).click();
      await expect(dialog.getByTestId('report-calendar')).toBeHidden();
      await expect(dialog.getByTestId('report-note')).toBeHidden();
      await page.waitForTimeout(400);
      const collapsedAgain = await dialog.evaluate((element) => {
        const region = element.querySelector<HTMLElement>('.rp-calendar-region')!;
        return {
          height: element.getBoundingClientRect().height,
          rows: getComputedStyle(region).gridTemplateRows,
          inert: region.getAttribute('inert') !== null,
        };
      });
      expect(collapsedAgain.rows).toBe('0px');
      expect(collapsedAgain.inert).toBe(true);
      expect(Math.abs(collapsedAgain.height - compact.height)).toBeLessThanOrEqual(2);

      expect(await readProtected(page)).toEqual(protectedBefore);

      await writeFile(`${evidence}/metrics-A-${tag}-${info.project.name}.json`, JSON.stringify({
        viewport, theme, engine: info.project.name, compact, expanded, collapsedAgain, contrast, transmission: optical,
      }, null, 2));
      expectClean(errors.pageErrors, errors.consoleErrors);
    });
  }
}

/* ── B. Expanded record interaction at 390x844 ── */
test('B. expanded dates, stats, month navigation and collapse focus', async ({ page }, info) => {
  const { dialog, errors, protectedBefore } = await openDialog(page, { width: 390, height: 844 }, 'dark');
  const toggle = dialog.getByRole('button', { name: '查看詳細紀錄' });
  await toggle.click();
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();

  await expect(dialog.locator('.dt-panel-month-title')).toHaveText(/^\d{4} 年 \d{1,2} 月$/);
  await expect(dialog.getByTestId('report-rail-value')).toHaveText(/^\d+ \/ \d+$/);
  await expect(dialog.getByTestId('report-missed')).toContainText('×');
  const monthTitle = (await dialog.locator('.dt-panel-month-title').textContent())!.trim();

  const todayKey = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  const pastKey = await dialog.evaluate((element, today) => {
    const cells = Array.from(element.querySelectorAll<HTMLElement>('[data-date-key]'));
    return cells.map((cell) => cell.dataset.dateKey!).filter((key) => key < today).sort().at(-1) ?? null;
  }, todayKey);
  expect(pastKey).not.toBeNull();
  await dialog.locator(`[data-date-key="${pastKey}"]`).click();
  const detail = dialog.getByTestId('report-selected-date');
  await expect(detail.locator('strong')).toHaveText(pastKey!);
  await expect(detail.locator('time')).toHaveText(/^(\d{2}:\d{2}|--:--)$/);
  await expect(detail.locator('span')).toHaveText(/^(準時|遲到|漏簽|已報備)$/);
  await expect(dialog.locator('.dt-calendar-cell[aria-pressed="true"]')).toHaveCount(1);
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();

  const previous = dialog.getByRole('button', { name: '上個月' });
  await previous.focus();
  await previous.press('Enter');
  await expect(dialog.locator('.dt-panel-month-title')).not.toHaveText(monthTitle);
  await expect(detail).toHaveCount(0);
  const previousTitle = (await dialog.locator('.dt-panel-month-title').textContent())!.trim();
  await dialog.getByRole('button', { name: '下個月' }).click();
  await expect(dialog.locator('.dt-panel-month-title')).toHaveText(monthTitle);
  expect(previousTitle).not.toBe(monthTitle);

  const collapse = dialog.getByRole('button', { name: '收合詳細紀錄' });
  await collapse.focus();
  await collapse.press('Enter');
  await expect(dialog.getByTestId('report-calendar')).toBeHidden();
  await expect(dialog.getByRole('button', { name: '查看詳細紀錄' })).toBeFocused();
  expect(await dialog.evaluate((element) => element.getBoundingClientRect().height)).toBeLessThanOrEqual(520);

  await page.screenshot({ path: `${evidence}/B-expanded-records-390x844-${info.project.name}.png` });
  expect(await readProtected(page)).toEqual(protectedBefore);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── C. Short viewport: body scroll, close and collapse reachable ── */
test('C. short viewport 390x500 scrolls the body without losing close or collapse', async ({ page }, info) => {
  const { dialog, errors } = await openDialog(page, { width: 390, height: 500 }, 'dark');
  await dialog.getByRole('button', { name: '查看詳細紀錄' }).click();
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();

  const geometry = await dialog.evaluate((element) => {
    const body = element.querySelector<HTMLElement>('.dt-dock-body')!;
    const rect = element.getBoundingClientRect();
    return {
      top: rect.top,
      bottom: rect.bottom,
      height: rect.height,
      viewport: innerHeight,
      scrollable: body.scrollHeight > body.clientHeight + 1,
      bodyOverflowX: body.scrollWidth - body.clientWidth,
      overflowX: element.scrollWidth - element.clientWidth,
    };
  });
  expect(geometry.scrollable).toBe(true);
  expect(geometry.overflowX).toBeLessThanOrEqual(1);
  expect(geometry.bodyOverflowX).toBeLessThanOrEqual(1);
  expect(geometry.top).toBeGreaterThanOrEqual(0);
  expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewport + 1);

  const body = dialog.locator('.dt-dock-body');
  await body.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  expect(await hitTestable(dialog.getByRole('button', { name: '關閉', exact: true }))).toBe(true);
  await body.evaluate((element) => { element.scrollTop = 0; });
  expect(await hitTestable(dialog.getByRole('button', { name: '收合詳細紀錄' }))).toBe(true);

  await dialog.getByRole('button', { name: '收合詳細紀錄' }).click();
  await expect(dialog.getByTestId('report-calendar')).toBeHidden();
  await expect(dialog.getByRole('button', { name: '查看詳細紀錄' })).toBeVisible();
  await page.screenshot({ path: `${evidence}/C-short-390x500-${info.project.name}.png` });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── D. Wide viewport with the canonical 430 shell, keyboard and reduced motion ── */
test('D. wide 1440 + 430 shell, keyboard and reduced motion', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { dialog, errors, trigger, protectedBefore } = await openDialog(page, { width: 1440, height: 900 }, 'light');
  await page.locator('#app').evaluate((element) => {
    (element as HTMLElement).style.width = '430px';
    (element as HTMLElement).style.maxWidth = '430px';
  });
  await expect.poll(() => dialog.evaluate((element) => element.getBoundingClientRect().width)).toBeLessThanOrEqual(406);
  const motion = await dialog.evaluate((element) => {
    const region = element.querySelector<HTMLElement>('.rp-calendar-region')!;
    const style = getComputedStyle(region);
    return { duration: style.transitionDuration, overflowX: element.scrollWidth - element.clientWidth };
  });
  expect(motion.overflowX).toBeLessThanOrEqual(1);
  expect(motion.duration.split(',').every((value) => Number.parseFloat(value) <= .01)).toBe(true);

  const toggle = dialog.getByRole('button', { name: '查看詳細紀錄' });
  await toggle.focus();
  await toggle.press('Enter');
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  await page.screenshot({ path: `${evidence}/D-wide-1440-shell430-${info.project.name}.png` });
  const collapse = dialog.getByRole('button', { name: '收合詳細紀錄' });
  await collapse.focus();
  await collapse.press('Enter');
  await expect(dialog.getByTestId('report-calendar')).toBeHidden();
  await expect(dialog.getByRole('button', { name: '查看詳細紀錄' })).toBeFocused();

  await dialog.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => ({
    checkin: localStorage.getItem('lunartide-check-in'),
    mood: localStorage.getItem('lunartide-daily-mood-v1'),
  }))).toEqual({ checkin: protectedBefore['lunartide-check-in'], mood: protectedBefore['lunartide-daily-mood-v1'] });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── E. Reduced transparency degrades to a solid, non-transmitting shell ── */
for (const theme of ['light', 'dark'] as const) {
  test(`E. reduced transparency fallback — ${theme}`, async ({ page }, info) => {
    const { dialog, errors } = await openDialog(page, { width: 390, height: 844 }, theme);
    await dialog.evaluate((element) => element.setAttribute('data-rune-glass-transparency', 'reduced'));
    await page.waitForTimeout(250);
    const material = await dialog.evaluate((element) => ({
      background: getComputedStyle(element).backgroundColor,
      blur: getComputedStyle(element).backdropFilter,
      optics: getComputedStyle(element.querySelector('.rune-glass-surface__optics')!).display,
    }));
    expect(material.blur).toBe('none');
    expectColor(material.background, SOLID[theme], 1);
    expect(material.optics).toBe('none');

    const optical = await transmission(page, dialog, theme);
    expect(optical.total).toBeLessThanOrEqual(.6);
    await page.screenshot({ path: `${evidence}/E-reduced-${theme}-${info.project.name}.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

/* ── F. Check-in write, reload persistence, untouched neighbours ── */
test('F. check-in save survives reload and leaves mood/window data untouched', async ({ page }, info) => {
  const { dialog, errors, trigger, protectedBefore } = await openDialog(page, { width: 390, height: 844 }, 'dark');
  await dialog.getByTestId('report-action').click();
  await expect(dialog.getByTestId('report-today-result')).toHaveAttribute('aria-label', '今日已報備');
  await expect(dialog.getByTestId('report-today-result')).toContainText('已報備');
  await expect(dialog.getByTestId('report-streak')).toHaveText('1 天');
  await expect(dialog.getByTestId('report-note')).toHaveCount(0);

  const todayKey = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  const stored = await page.evaluate(() => localStorage.getItem('lunartide-check-in'));
  expect(stored).not.toBeNull();
  const envelope = JSON.parse(stored!);
  const records = envelope.state.records as Array<{ kind: string; date: string; clockInAt: string | null }>;
  const todayRecords = records.filter((record) => record.kind === 'clock_in' && record.date === todayKey);
  expect(todayRecords).toHaveLength(1);
  expect(todayRecords[0].clockInAt).toBeTruthy();
  expect(records.filter((record) => record.date !== todayKey)).toHaveLength(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-daily-mood-v1'))).toBe(protectedBefore['lunartide-daily-mood-v1']);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-daily-tide-window-position'))).toBe(protectedBefore['lunartide-daily-tide-window-position']);
  await page.screenshot({ path: `${evidence}/F-checkin-saved-390x844-${info.project.name}.png` });

  await page.reload();
  await prepareInteractiveApp(page);
  await trigger.click();
  const reloaded = page.getByRole('dialog', { name: '每日報備', exact: true });
  await expect(reloaded).toHaveAttribute('data-motion', 'open');
  await expect(reloaded.getByTestId('report-today-result')).toHaveAttribute('aria-label', '今日已報備');
  await expect(reloaded.getByTestId('report-today-result')).toContainText('已報備');
  await expect(reloaded.getByTestId('report-streak')).toHaveText('1 天');
  await reloaded.getByRole('button', { name: '查看詳細紀錄' }).click();
  await reloaded.locator(`[data-date-key="${todayKey}"]`).click();
  const detail = reloaded.getByTestId('report-selected-date');
  await expect(detail.locator('strong')).toHaveText('今天');
  await expect(detail.locator('time')).toHaveText(/^\d{2}:\d{2}$/);
  await expect(detail.locator('span')).toHaveText(/^(已報備|遲到)$/);
  await page.screenshot({ path: `${evidence}/F-checkin-reloaded-390x844-${info.project.name}.png` });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── G. Alpha 0.15 candidate vs the calibrated 0.18 production shell ── */
for (const theme of ['light', 'dark'] as const) {
  test(`G. alpha 0.15 vs 0.18 visual delta — ${theme}`, async ({ page }, info) => {
    const { dialog, errors } = await openDialog(page, { width: 390, height: 844 }, theme);
    const variant = (alpha: number) => `rgba(${TINT[theme].rgb.join(', ')}, ${alpha})`;

    await dialog.evaluate((element, value) => element.style.setProperty('--rune-glass-tint', value), variant(.15));
    await page.waitForTimeout(250);
    const computed015 = await dialog.evaluate((element) => getComputedStyle(element).backgroundColor);
    expectColor(computed015, TINT[theme].rgb, .15);
    const shot015 = await interiorShot(page, dialog);
    await page.screenshot({ path: `${evidence}/G-alpha-015-${theme}-${info.project.name}.png` });

    await dialog.evaluate((element) => element.style.removeProperty('--rune-glass-tint'));
    await page.waitForTimeout(250);
    const computed018 = await dialog.evaluate((element) => getComputedStyle(element).backgroundColor);
    expectColor(computed018, TINT[theme].rgb, .18);
    const shot018 = await interiorShot(page, dialog);
    await page.screenshot({ path: `${evidence}/G-alpha-018-${theme}-${info.project.name}.png` });

    const a = imageStats(shot015).mean;
    const b = imageStats(shot018).mean;
    const delta = a.map((value, index) => Math.abs(value - b[index])) as [number, number, number];
    const total = delta[0] + delta[1] + delta[2];
    expect(total).toBeGreaterThan(.4);

    await writeFile(`${evidence}/metrics-G-alpha-${theme}-${info.project.name}.json`, JSON.stringify({
      theme, engine: info.project.name, alpha015: a, alpha018: b, delta, total,
    }, null, 2));
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

/* ── H. Touch toggle and outside close ── */
test('H. touch activation, outside close and focus return', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const { dialog, errors, trigger } = await openDialog(page, { width: 390, height: 844 }, 'dark');
  const toggle = dialog.getByRole('button', { name: '查看詳細紀錄' });
  const box = await toggle.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();

  const backdrop = page.locator('.dt-sheet-backdrop');
  const backdropBox = await backdrop.boundingBox();
  expect(backdropBox).not.toBeNull();
  await page.touchscreen.tap(backdropBox!.x + 4, backdropBox!.y + 4);
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expectClean(errors.pageErrors, errors.consoleErrors);
  await context.close();
});

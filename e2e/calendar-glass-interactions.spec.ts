import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

const evidence = '/Users/shidaoxiang/Documents/Rune-Calendar-Glass-20261107';
// Test-only tool lives outside the application's dependencies.
const { AxeBuilder } = createRequire(import.meta.url)(`${evidence}/qa/node_modules/@axe-core/playwright`);
async function boot(page: Page, range = 'month') {
  await unlockWithDefaults(page);
  await page.goto(`/calendar?date=2026-11-07&range=${range}`);
  await prepareInteractiveApp(page);
  await expect(page.locator('#calendar-view')).toHaveAttribute('data-range', range);
  await page.waitForTimeout(750);
}
async function swipe(page: Page, dx: number, dy = 0, cancel = false) {
  const target = page.locator('.ct-month-swipe'), box = (await target.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + 150;
  await target.dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 8, isPrimary: true, button: 0, clientX: x, clientY: y });
  // Dispatch cannot grant capture to a synthetic pointer; use actual mouse drag below for capture coverage.
  await target.dispatchEvent('pointermove', { pointerType: 'touch', pointerId: 8, isPrimary: true, clientX: x + dx, clientY: y + dy });
  await target.dispatchEvent(cancel ? 'pointercancel' : 'pointerup', { pointerType: 'touch', pointerId: 8, isPrimary: true, clientX: x + dx, clientY: y + dy });
}

test('month manipulation, cancellation, vertical scroll and haptics fallback', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true }));
  await boot(page);
  const grid = page.locator('.ct-month-swipe'), box = (await grid.boundingBox())!;
  await page.mouse.move(box.x + 270, box.y + 120); await page.mouse.down();
  await page.mouse.move(box.x + 150, box.y + 120, { steps: 8 });
  const following = await page.locator('.ct-month-grid').evaluate(n => getComputedStyle(n).transform);
  expect(following).not.toBe('none');
  await page.screenshot({ path: `${evidence}/03-motion/drag-${info.project.name}.png` });
  await page.mouse.up();
  await expect(page.locator('.ct-month h1')).toHaveText('2026年12月');
  await page.waitForTimeout(800);
  const december = await page.locator('.ct-month h1').textContent();
  await swipe(page, 0, 70);
  await expect(page.locator('.ct-month h1')).toHaveText(december!);
  // A real captured drag cancelled by Escape-like pointer cancellation must snap back.
  await page.mouse.move(box.x + 100, box.y + 120); await page.mouse.down();
  await page.mouse.move(box.x + 180, box.y + 120, { steps: 6 });
  await grid.dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', isPrimary: true });
  await page.mouse.up();
  await expect(page.locator('.ct-month h1')).toHaveText(december!);
  await page.getByRole('button', { name: '上個月', exact: true }).click();
  await expect(page.locator('.ct-month h1')).toHaveText('2026年11月');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('selected-day agenda uses existing editor, categories and canonical date', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data')!);
    raw.state.customEvents = [
      { id: 'agenda-work', title: '下午會議', date: '2026-11-07', type: 'event', isAllDay: false, startTime: '14:00', endTime: '15:00', calendarId: 'work', completed: false, description: '保留備註' },
      { id: 'agenda-all', title: '全天安排', date: '2026-11-07', type: 'event', isAllDay: true, completed: false, description: '' },
      { id: 'other-day', title: '不應顯示', date: '2026-11-08', type: 'event', isAllDay: true, completed: false, description: '' },
    ];
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
  });
  await page.goto('/calendar?date=2026-11-07&range=month'); await prepareInteractiveApp(page);
  const agenda = page.locator('.ct-month-agenda');
  await expect(agenda.locator('.ct-month-agenda-event')).toHaveCount(2);
  await expect(agenda.locator('time').last()).toHaveText('14:00');
  await expect(agenda).not.toContainText('不應顯示');
  await page.getByRole('button', { name: '下個月', exact: true }).click();
  await expect(agenda).toBeHidden();
  await expect(page.getByRole('button', { name: '＋ 新增', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/date=2026-11-07/);
  await page.getByRole('button', { name: '上個月', exact: true }).click();
  await expect(agenda).toBeVisible();
  await expect(agenda).toContainText('下午會議');
  await agenda.getByRole('button', { name: /下午會議/ }).click();
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('下午會議');
  await page.getByRole('textbox', { name: '標題', exact: true }).fill('修改後的會議');
  await page.getByRole('button', { name: '儲存日程', exact: true }).click();
  await expect(agenda).toContainText('修改後的會議');
  await agenda.getByRole('button', { name: '＋ 新增', exact: true }).click();
  await page.getByRole('textbox', { name: '標題', exact: true }).fill('新安排');
  await page.getByRole('button', { name: '儲存日程', exact: true }).click();
  await expect(agenda.locator('.ct-month-agenda-event')).toHaveCount(3);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data')!).state.customEvents);
  expect(saved.find((e: { title: string }) => e.title === '新安排').date).toBe('2026-11-07');
  expect(saved.find((e: { id: string }) => e.id === 'agenda-work').description).toBe('保留備註');
});

test('FLIP continuity, highlight lerp and segmented keyboard operation', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 }); await boot(page);
  const card = page.locator('.ct-month');
  const pressCell = page.locator('[data-date="2026-11-12"] .ct-date-number');
  const pressBox = (await pressCell.boundingBox())!;
  await page.mouse.move(pressBox.x + pressBox.width / 2, pressBox.y + pressBox.height / 2);
  await page.mouse.down(); await page.waitForTimeout(90);
  const press = await pressCell.evaluate(n => ({ scale: new DOMMatrix(getComputedStyle(n).transform === 'none' ? undefined : getComputedStyle(n).transform).a, time: getComputedStyle(n).transitionDuration }));
  await page.mouse.move(pressBox.x + pressBox.width / 2, pressBox.y + 65); await page.mouse.up();
  expect(press.scale).toBeCloseTo(.86, 2); expect(press.time).toContain('0.07s');
  await expect.poll(() => pressCell.evaluate(n => getComputedStyle(n).transform)).toBe('none');
  expect(await pressCell.evaluate(n => getComputedStyle(n).transitionDuration)).toContain('0.36s');
  const ring = page.locator('.ct-month .is-selected .ct-date-number');
  expect(await ring.evaluate(n => getComputedStyle(n, '::after').animationDuration)).toBe('0.32s');
  await page.mouse.move(300, 400);
  await page.waitForTimeout(80);
  const early = await card.evaluate(n => getComputedStyle(n).getPropertyValue('--mx'));
  await page.waitForTimeout(450);
  const late = await card.evaluate(n => getComputedStyle(n).getPropertyValue('--mx'));
  expect(parseFloat(early)).toBeGreaterThan(18); expect(parseFloat(late)).toBeGreaterThan(parseFloat(early));
  const samples = await page.evaluate(async () => {
    (document.querySelector('[data-date="2026-11-12"]') as HTMLButtonElement).click();
    const samples: { transform: string; height: number }[] = [];
    for (let i = 0; i < 16; i++) {
      await new Promise(requestAnimationFrame);
      const n = document.querySelector('.ct-timeline-stage');
      if (n) samples.push({ transform: getComputedStyle(n).transform, height: n.getBoundingClientRect().height });
    }
    return samples;
  });
  writeFileSync(`${evidence}/03-motion/flip-${info.project.name}.json`, JSON.stringify(samples, null, 2));
  expect(samples.some(s => s.transform !== 'none')).toBe(true);
  await expect(page.locator('#calendar-view')).toHaveAttribute('data-range', 'day');
  await page.getByRole('button', { name: '開啟月視圖', exact: true }).click();
  await expect(page.locator('[data-date="2026-11-12"]')).toHaveAttribute('aria-pressed', 'true');
  const selectedTab = page.locator('.ct-toolbar [role="tab"][aria-selected="true"]');
  await selectedTab.focus(); await page.keyboard.press('Home');
  await expect(page.locator('.ct-toolbar [role="tab"][aria-selected="true"]')).toHaveText('日');
  await page.keyboard.press('End');
  await expect(page.locator('#calendar-view')).toHaveAttribute('data-range', 'month');
});

for (const width of [390, 1440]) test(`mouse hint stays below the dates at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await boot(page);
  const cell = page.locator('[data-date="2026-11-12"]');
  await expect(cell).not.toHaveAttribute('title', /./);
  await expect(cell).toHaveAttribute('aria-description', /Shift\+F10/);
  await cell.hover(); await page.waitForTimeout(300);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(page.getByRole('tooltip')).toBeVisible();
  const hint = page.getByRole('tooltip');
  await expect(hint).toHaveText('右鍵開啟日期操作');
  const gridBox = await page.locator('.ct-month-grid').boundingBox();
  const hintBox = await hint.boundingBox();
  expect(hintBox!.y).toBeGreaterThanOrEqual(gridBox!.y + gridBox!.height);
  await cell.click({ button: 'right' });
  await expect(page.getByRole('menu', { name: '日期操作' })).toBeVisible();
  await expect(hint).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.mouse.move(0, 0); await expect(page.getByRole('tooltip')).toHaveCount(0);
});

test('reduced motion removes spatial feedback and preserves 150ms fades', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ reducedMotion: 'reduce' }); await boot(page);
  await page.getByRole('button', { name: '下個月', exact: true }).click();
  await expect(page.locator('.ct-month h1')).toHaveText('2026年12月');
  const cell = page.locator('.ct-month-grid button').nth(15), box = (await cell.boundingBox())!;
  await page.mouse.move(box.x + 15, box.y + 15); await page.mouse.down();
  const styles = await cell.evaluate(n => ({ transform: getComputedStyle(n.querySelector('.ct-date-number')!).transform, transition: getComputedStyle(n).transitionDuration, highlight: getComputedStyle(document.querySelector('.ct-month')!).getPropertyValue('--mx') }));
  await page.mouse.up();
  expect(styles.transform).toBe('none'); expect(styles.transition).toBe('0.15s'); expect(styles.highlight).toBe('');
});

for (const width of [390, 430]) for (const theme of ['light', 'dark']) test(`contrast, material and frame ${width} ${theme}`, async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 932 }, hasTouch: true });
  const page = await context.newPage(); await boot(page);
  await page.evaluate(theme => {
    document.documentElement.setAttribute('data-theme', theme);
    // A deterministic busy wallpaper fixture exercises composited material legibility.
    const base = document.querySelector<HTMLElement>('.global-wallpaper__base')!;
    base.style.backgroundImage = 'repeating-conic-gradient(from 35deg, #735e99 0% 15%, #b4c9df 15% 30%, #ded2bf 30% 50%)';
    base.style.backgroundSize = '190px 210px';
    document.documentElement.dataset.wallpaperImage = 'true';
  }, theme);
  await page.waitForTimeout(200);
  const folder = `${evidence}/acceptance`; mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: `${folder}/${width}-${theme}-${info.project.name}.png` });
  const result = await new AxeBuilder({ page }).include('#calendar-view').withRules(['color-contrast']).analyze();
  writeFileSync(`${folder}/${width}-${theme}-${info.project.name}-axe.json`, JSON.stringify(result, null, 2));
  // Retain the complete unfiltered report; outside-month opacity is an explicit documented conflict.
  const unexpected = result.violations.flatMap((v: { nodes: { target: string[] }[] }) => v.nodes).filter((n: { target: string[] }) => !n.target.join(' ').includes('is-outside'));
  expect(unexpected).toEqual([]);
  const geometry = await page.evaluate(() => {
    const card = document.querySelector('.ct-month')!.getBoundingClientRect(), agenda = document.querySelector('.ct-month-agenda')!.getBoundingClientRect();
    const filters = [...document.querySelectorAll('*')].filter(n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0 && getComputedStyle(n).backdropFilter !== 'none'; });
    const ancestors: object[] = [];
    for (let n: Element | null = document.querySelector('.ct-month'); n; n = n.parentElement) {
      const s = getComputedStyle(n); ancestors.push({ tag: n.tagName, class: n.className, filter: s.filter, backdropFilter: s.backdropFilter, opacity: s.opacity, transform: s.transform, willChange: s.willChange, contain: s.contain, isolation: s.isolation });
    }
    return { height: card.height, bottom: card.bottom, agendaTop: agenda.top, filterCount: filters.length, overflow: document.documentElement.scrollWidth > innerWidth, textShadows: [...document.querySelectorAll('#calendar-view *')].filter(n => getComputedStyle(n).textShadow !== 'none').length, ancestors };
  });
  writeFileSync(`${folder}/${width}-${theme}-${info.project.name}-metrics.json`, JSON.stringify(geometry, null, 2));
  expect(geometry.height).toBeLessThanOrEqual(440); expect(geometry.agendaTop).toBeLessThan(width === 390 ? 744 : 832);
  expect(geometry.filterCount).toBeLessThanOrEqual(3); expect(geometry.overflow).toBe(false); expect(geometry.textShadows).toBe(0);
  const samples = await page.locator('.ct-month-grid button').evaluateAll(buttons => buttons.map(button => {
    const number = button.querySelector<HTMLElement>('.ct-date-number')!, rect = number.getBoundingClientRect();
    return { date: button.getAttribute('data-date'), outside: button.classList.contains('is-outside'), color: getComputedStyle(number).color, opacity: Number(getComputedStyle(button).opacity), x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }));
  const hiddenText = await page.addStyleTag({ content: '#calendar-view .ct-date-number { color:transparent!important; }' });
  const backgroundPng = (await page.screenshot()).toString('base64');
  await hiddenText.evaluate(node => node.remove());
  const pixelContrast = await page.evaluate(async ({ backgroundPng, samples }) => {
    const image = new Image(); image.src = `data:image/png;base64,${backgroundPng}`; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0);
    const ink = document.createElement('canvas').getContext('2d')!;
    const luminance = (rgb: number[]) => rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
    return samples.map(sample => {
      const bg = [...context.getImageData(Math.floor(sample.x), Math.floor(sample.y), 1, 1).data].slice(0, 3);
      ink.clearRect(0, 0, 1, 1); ink.fillStyle = sample.color; ink.fillRect(0, 0, 1, 1);
      const rgba = [...ink.getImageData(0, 0, 1, 1).data], alpha = rgba[3] / 255 * sample.opacity;
      const fg = rgba.slice(0, 3).map((v, i) => v * alpha + bg[i] * (1 - alpha));
      const a = luminance(fg), b = luminance(bg);
      return { ...sample, background: bg, ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) };
    });
  }, { backgroundPng, samples });
  writeFileSync(`${folder}/${width}-${theme}-${info.project.name}-pixel-contrast.json`, JSON.stringify(pixelContrast, null, 2));
  expect(Math.min(...pixelContrast.filter(s => !s.outside).map(s => s.ratio))).toBeGreaterThanOrEqual(4.5);
  await context.close();
});

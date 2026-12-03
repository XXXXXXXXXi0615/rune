import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

const evidence = process.env.CALENDAR_DIALOG_EVIDENCE ?? '/Users/shidaoxiang/Documents/Rune-Calendar-Dialogs-20261108/evidence';
const date = '2026-11-08';
const route = '/calendar?date=' + date + '&range=month';
const widthCases = [{ width: 390, height: 844 }, { width: 430, height: 932 }];

async function start(page: Page, path: string, theme: string) {
  await page.clock.setFixedTime(new Date('2026-11-08T02:00:00Z'));
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const persisted = JSON.parse(localStorage.getItem('lunartide_data')!);
    if (persisted.state.customEvents?.length) return;
    persisted.state.customEvents = [
      { id: 'dialog-test-next', date: '2026-11-08', title: '下次日程', type: 'event', startTime: '15:00', endTime: '16:00', calendarId: 'work', completed: false },
      { id: 'dialog-test-past', date: '2026-11-04', title: '過去日程', type: 'event', startTime: '10:00', endTime: '11:00', calendarId: 'default', completed: false },
    ];
    localStorage.setItem('lunartide_data', JSON.stringify(persisted));
  });
  await page.goto(path);
  await prepareInteractiveApp(page);
  await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
}

async function inspect(page: Page, selector: string) {
  const result = await page.locator(selector).evaluate(root => {
    const rect = root.getBoundingClientRect();
    const visible = [...document.querySelectorAll<HTMLElement>('body *')].filter(node => {
      const r = node.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(node).visibility !== 'hidden';
    });
    return {
      overflow: document.documentElement.scrollWidth > innerWidth || rect.left < 0 || rect.right > innerWidth + 1,
      filters: visible.filter(node => getComputedStyle(node).backdropFilter !== 'none').map(node => node.className),
      shadows: [root, ...root.querySelectorAll('*')].filter(node => getComputedStyle(node).textShadow !== 'none').map(node => node.className),
    };
  });
  expect(result.overflow).toBe(false);
  expect(result.filters.length, String(result.filters)).toBeLessThanOrEqual(3);
  expect(result.shadows).toEqual([]);
  return result;
}

async function inspectSwitch(page: Page, selector: string, count: number) {
  const switches = page.locator(selector);
  await expect(switches).toHaveCount(count);
  const sizes = await switches.evaluateAll(nodes => nodes.map(node => {
    const style = getComputedStyle(node);
    const thumb = getComputedStyle(node.querySelector('.rune-switch__thumb')!);
    return { width: style.width, height: style.height, thumb: thumb.width, bg: style.backgroundColor };
  }));
  for (const size of sizes) {
    expect(size).toMatchObject({ width: '52px', height: '32px', thumb: '28px' });
  }
  return sizes;
}

for (const viewport of widthCases) for (const theme of ['light', 'dark']) {
  test.describe(`${viewport.width} ${theme}`, () => {
    test.use({ viewport, hasTouch: true });
    test('calendar settings, context menu and editor', async ({ page }, info) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await start(page, route, theme);
      const prefix = `${evidence}/${viewport.width}-${theme}-${info.project.name}`;
      mkdirSync(evidence, { recursive: true });
      await expect(page.locator('.ct-month h1')).toHaveText(/2026/);
      await expect(page.locator('.ct-month-agenda h2')).toHaveText(/11月8日.*週日.*三十/);
      const agenda = await inspect(page, '.ct-month');
      await page.screenshot({ path: prefix + '-agenda.png', animations: 'disabled' });
      await page.getByRole('button', { name: '日曆設定', exact: true }).click();
      const panel = page.getByRole('dialog', { name: '日曆設定' });
      await expect(panel).toBeFocused();
      const settings = await inspect(page, '.ct-sheet-settings');
      const settingsSwitches = await inspectSwitch(page, '.ct-sheet-settings .rune-switch', 4);
      const work = panel.getByRole('switch', { name: '顯示工作日曆' });
      await work.focus();
      await page.keyboard.press('Space');
      await expect(work).toHaveAttribute('aria-checked', 'false');
      if (viewport.width === 390 && theme === 'light') {
        const box = (await work.boundingBox())!;
        const hit = await work.evaluate(node => {
          const rect = node.getBoundingClientRect();
          return document.elementFromPoint(rect.x + rect.width / 2, rect.top - 5) === node;
        });
        expect(hit).toBe(true);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await expect(work.locator('.rune-switch__thumb')).toHaveCSS('width', '36px');
        await page.mouse.move(box.x - 20, box.y);
        await page.mouse.up();
        await expect(work.locator('.rune-switch__thumb')).toHaveCSS('width', '28px');
      }
      await page.screenshot({ path: prefix + '-settings.png', animations: 'disabled' });
      await panel.getByRole('button', { name: /一週開始/ }).click();
      const weekMenu = panel.getByRole('menu');
      await expect(weekMenu).toBeVisible();
      await weekMenu.getByRole('menuitemradio', { name: '週日' }).click();
      await panel.getByRole('button', { name: /格內次要資訊/ }).click();
      await panel.getByRole('menuitemradio', { name: '干支五行', exact: true }).click();
      await expect(panel.getByRole('button', { name: /格內次要資訊/ })).toHaveText(/干支/);
      await panel.getByRole('button', { name: /格內次要資訊/ }).click();
      await panel.getByRole('menuitemradio', { name: '農曆', exact: true }).click();
      await panel.getByRole('switch', { name: /干支/ }).press('Enter');
      await expect(panel.getByRole('switch', { name: /干支/ })).toHaveAttribute('aria-checked', 'true');
      await page.keyboard.press('Escape');
      await expect(page.locator('.ct-month-grid>span').first()).toHaveText('日');
      await expect(page.getByRole('button', { name: '日曆設定', exact: true })).toBeFocused();

      await expect(page.getByRole('group', { name: '生活', exact: true })).toHaveCount(0);
  const cell = page.locator('[data-date="2026-11-12"]');
      await cell.press('Shift+F10');
      const menu = page.getByRole('menu', { name: '日期操作' });
      await expect(menu).toBeVisible();
      const menuStyles = await inspect(page, '.ct-date-surface');
      await expect(menu.getByRole('menuitem')).toHaveCount(4);
      await expect(menu).not.toContainText(/撤銷|復原|重做|完成/);
      await page.screenshot({ path: prefix + '-date-menu.png', animations: 'disabled' });
      await page.keyboard.press('ArrowDown');
      await expect(menu.getByRole('menuitem', { name: '建立全天日程' })).toBeFocused();
      await page.keyboard.press('Enter');
      const editor = page.getByRole('dialog', { name: '新增日程' });
      await expect(editor).toBeVisible();
      const editorStyles = await inspect(page, '.ct-editor');
      const editorSwitches = await inspectSwitch(page, '.ct-editor .rune-switch', 2);
      const allDay = editor.getByRole('switch', { name: '全天', exact: true });
      const privateSwitch = editor.getByRole('switch', { name: '私人', exact: true });
      await expect(allDay).toHaveAttribute('aria-checked', 'true');
      await allDay.press('Space');
      await expect(allDay).toHaveAttribute('aria-checked', 'false');
      await expect(editor.getByRole('button', { name: /開始時間/ })).toBeVisible();
      await allDay.press('Enter');
      await privateSwitch.press('Space');
      await expect(privateSwitch).toHaveAttribute('aria-checked', 'true');
      await privateSwitch.scrollIntoViewIfNeeded();
      await page.screenshot({ path: prefix + '-editor.png', animations: 'disabled' });
      expect(errors).toEqual([]);
      writeFileSync(prefix + '-layout.json', JSON.stringify({ agenda, settings, settingsSwitches, menuStyles, editorStyles, editorSwitches }, null, 2));
    });
  });
}

for (const theme of ['light', 'dark']) {
  test(`period privacy switch at 390 ${theme}`, async ({ page }, info) => {
    await page.setViewportSize(widthCases[0]);
    await start(page, '/period', theme);
    const privacy = page.locator('.pb-privacy-switch .rune-switch');
    await expect(privacy).toBeVisible();
    await privacy.scrollIntoViewIfNeeded();
    await inspectSwitch(page, '.pb-privacy-switch .rune-switch', 1);
    await expect(privacy).toHaveAttribute('aria-checked', 'false');
    await page.screenshot({ path: `${evidence}/390-${theme}-${info.project.name}-period.png`, animations: 'disabled' });
    await privacy.press('Space');
    await expect(privacy).toHaveAttribute('aria-checked', 'true');
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(privacy).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
}

test('date context, search and undo use existing records', async ({ page }, info) => {
  await page.setViewportSize(widthCases[0]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page, route, 'light');
  await expect(page.getByRole('group', { name: '生活', exact: true })).toHaveCount(0);
  const cell = page.locator('[data-date="2026-11-12"]');
  await cell.click({ button: 'right' });
  const menu = page.getByRole('menu', { name: '日期操作' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(cell).toBeFocused();
  await cell.dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 21, clientX: 228, clientY: 337 });
  await expect(menu).toBeVisible();
  await page.getByRole('menuitem', { name: '在這天記錄' }).click();
  await page.getByRole('menuitem', { name: '記錄經期' }).click();
  await expect(page.getByTestId('period-record-sheet')).toContainText(/11\s*(?:月|[./-])\s*12/);
  await inspect(page, '.period-composer');
  await page.keyboard.press('Escape');
  await cell.click({ button: 'right' });
  await page.getByRole('menuitem', { name: '在這天記錄' }).click();
  await page.getByRole('menuitem', { name: '紀念日', exact: true }).click();
  await page.getByRole('button', { name: /新增重要日期/ }).click();
  await expect(page.locator('.cde-trigger--date')).toContainText(/11\s*(?:月|[./-])\s*12/);
  await inspect(page, '.cde-sheet');
  await page.getByRole('dialog', { name: '建立倒數' }).getByRole('button', { name: '取消', exact: true }).click();
  await cell.click({ button: 'right' });
  await page.getByRole('menuitem', { name: '在這天記錄' }).click();
  await page.getByRole('menuitem', { name: '物品', exact: true }).click();
  await page.getByRole('button', { name: /加入物品/ }).click();
  await expect(page.locator('.olm-collapse-trigger')).toContainText('2026-11-12');
  await page.getByRole('button', { name: '取消', exact: true }).last().click();
  await expect(page.getByRole('button', { name: /加入物品/ })).toBeFocused();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: '搜尋日程', exact: true }).click();
  const search = page.getByRole('dialog', { name: '搜尋日程' });
  await expect(search).toContainText('下次日程');
  await expect(search).not.toContainText('過去日程');
  await inspect(page, '.ct-sheet-search');
  await search.getByRole('searchbox').fill('過去');
  await search.getByRole('button', { name: /過去日程/ }).click();
  const edit = page.getByRole('dialog', { name: '編輯日程' });
  await expect(edit).toBeVisible();
  const sw = edit.getByRole('switch', { name: '全天' });
  expect(await sw.evaluate(node => getComputedStyle(node).transitionDuration)).toMatch(/0.15s/);
  const toast = page.locator('.ct-history-toast');
  await edit.getByRole('textbox', { name: '標題' }).fill('已編輯日程');
  await edit.getByRole('button', { name: '儲存日程' }).click();
  await expect(toast).toContainText('已更新「已編輯日程」');
  await toast.getByRole('button', { name: '復原' }).click();
  await page.getByRole('button', { name: '搜尋日程', exact: true }).click();
  await search.getByRole('button', { name: /過去日程/ }).click();
  await edit.getByRole('button', { name: '刪除日程' }).click();
  await expect(toast).toContainText('已刪除「過去日程」');
  await page.screenshot({ path: `${evidence}/390-light-${info.project.name}-undo.png`, animations: 'disabled' });
  await toast.getByRole('button', { name: '復原' }).click();
  await expect(toast).toContainText('已復原');
  await page.keyboard.press('Control+Shift+z');
  await expect(toast).toContainText('已重做');
  await page.keyboard.press('Control+z');
  await expect(toast).toContainText('已復原');
  await expect(toast).toHaveCount(0, { timeout: 6500 });
});

test('short viewport date menu falls back to a dismissible sheet', async ({ page }) => {
  await page.setViewportSize(widthCases[0]);
  await start(page, route, 'light');
  await page.setViewportSize({ width: 390, height: 360 });
  await expect(page.getByRole('group', { name: '生活', exact: true })).toHaveCount(0);
  const cell = page.locator('[data-date="2026-11-12"]');
  await cell.scrollIntoViewIfNeeded();
  await cell.press('Shift+F10');
  const sheet = page.locator('.ct-date-surface.is-sheet');
  await expect(sheet).toBeVisible();
  const grip = sheet.locator('.ct-glass-grip');
  const box = (await grip.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 92, { steps: 8 });
  await page.mouse.up();
  await expect(sheet).toHaveCount(0);
  await expect(cell).toBeFocused();
});

for (const viewport of widthCases) for (const theme of ['light', 'dark']) {
  test(`date contrast ${viewport.width} ${theme}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await start(page, route, theme);
    await page.evaluate(() => {
      const base = document.querySelector<HTMLElement>('.global-wallpaper__base')!;
      base.style.backgroundImage = 'repeating-conic-gradient(from 35deg, #735e99 0% 15%, #b4c9df 15% 30%, #ded2bf 30% 50%)';
      base.style.backgroundSize = '190px 210px';
      document.documentElement.dataset.wallpaperImage = 'true';
    });
    await page.waitForTimeout(850);
    const folder = `${evidence}/contrast`;
    mkdirSync(folder, { recursive: true });
    const prefix = `${folder}/${viewport.width}-${theme}-${info.project.name}`;
    const axeModule = process.env.CALENDAR_AXE_MODULE ?? '/Users/shidaoxiang/Documents/Rune-Calendar-Glass-20261107/qa/node_modules/@axe-core/playwright';
    const { AxeBuilder } = createRequire(import.meta.url)(axeModule);
    const result = await new AxeBuilder({ page }).include('.ct-month').withRules(['color-contrast']).analyze();
    writeFileSync(prefix + '-axe.json', JSON.stringify(result, null, 2));
    const samples = await page.locator('.ct-month-grid button :is(.ct-date-number, small)').evaluateAll(nodes => nodes.map(node => {
      const rect = node.getBoundingClientRect();
      const cell = node.closest('button')!;
      return { day: cell.dataset.date, outside: cell.classList.contains('is-outside'), lunar: node.tagName === 'SMALL',
        color: getComputedStyle(node).color, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }));
    const hide = await page.addStyleTag({ content: '#calendar-view .ct-month-grid button :is(.ct-date-number, small) { color: transparent !important; }' });
    const screenshot = (await page.screenshot()).toString('base64');
    await hide.evaluate(node => node.remove());
    const ratios = await page.evaluate(async ({ screenshot, samples }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + screenshot;
      await img.decode();
      const bg = document.createElement('canvas').getContext('2d')!;
      bg.canvas.width = img.width;
      bg.canvas.height = img.height;
      bg.drawImage(img, 0, 0);
      const ink = document.createElement('canvas').getContext('2d')!;
      const luma = (rgb: number[]) => rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
        .reduce((sum, v, index) => sum + v * [.2126, .7152, .0722][index], 0);
      return samples.map(sample => {
        const back = [...bg.getImageData(Math.floor(sample.x), Math.floor(sample.y), 1, 1).data].slice(0, 3);
        ink.clearRect(0, 0, 1, 1);
        ink.fillStyle = sample.color;
        ink.fillRect(0, 0, 1, 1);
        const color = [...ink.getImageData(0, 0, 1, 1).data];
        const alpha = color[3] / 255;
        const front = color.slice(0, 3).map((v, index) => v * alpha + back[index] * (1 - alpha));
        const a = luma(front), b = luma(back);
        return { ...sample, ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) };
      });
    }, { screenshot, samples });
    writeFileSync(prefix + '-pixels.json', JSON.stringify(ratios, null, 2));
    await page.screenshot({ path: prefix + '.png' });
    expect(Math.min(...ratios.filter(item => !item.outside).map(item => item.ratio))).toBeGreaterThanOrEqual(4.5);
    expect(Math.min(...ratios.filter(item => item.outside).map(item => item.ratio))).toBeGreaterThanOrEqual(3);
  });
}

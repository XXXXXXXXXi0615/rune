import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const matrix = [
  { width: 360, height: 800 }, { width: 390, height: 844 },
  { width: 430, height: 932 }, { width: 1440, height: 900 },
];

async function ready(page: Page, route = '/settings') {
  await unlockWithDefaults(page); await page.goto(route); await prepareInteractiveApp(page);
}

test('final IA, icon family and separated Exit Rune contract', async ({ page }) => {
  const errors = collectErrors(page); await ready(page);
  const ia = await page.locator('[data-settings-group]').evaluateAll((groups) => groups.map((group) => ({
    key: group.getAttribute('data-settings-group'),
    label: group.querySelector('header h2')?.textContent,
    rows: [...group.querySelectorAll<HTMLElement>('[data-settings-row]')].map((row) => row.innerText.split('\n')[0]),
  })));
  expect(ia).toEqual([
    { key: 'us', label: '我們', rows: ['我的資料', 'Rune 的資料'] },
    { key: 'appearance', label: '外觀', rows: ['主題與背景', '字體與排版', '色彩與透明度', '首頁時鐘', '節假日地區', '底部導覽列'] },
    { key: 'chat', label: '聊天與陪伴', rows: ['桌寵', 'Provider', '模型', 'Rune 可使用的功能'] },
    { key: 'memory', label: '記憶', rows: ['記憶與世界書'] },
    { key: 'data', label: '資料', rows: ['儲存空間', '匯出資料', '匯入資料', '清除本機資料'] },
    { key: 'advanced', label: '進階', rows: ['API 使用量', 'MCP 連線', '關於 Rune'] },
  ]);
  await expect(page.locator('[data-settings-row="user-profile"]')).toHaveCount(1);
  await expect(page.locator('[data-settings-row="rune-profile"]')).toHaveCount(1);
  await expect(page.getByText(/應用管理|隱私|CLAWD|Developer Options/, { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-testid="user-signature"]')).toHaveCount(0);
  const icons = await page.locator('.settings-inset-row .ios-row-icon').evaluateAll((nodes) => nodes.map((node) => {
    const box = node.getBoundingClientRect(); const svg = node.querySelector('svg')!.getBoundingClientRect();
    return { box: [box.width, box.height], svg: [svg.width, svg.height], stroke: getComputedStyle(node.querySelector('svg')!).strokeWidth };
  }));
  expect(icons.every((icon) => icon.box[0] === 34 && icon.box[1] === 34 && icon.svg[0] === 18 && icon.svg[1] === 18)).toBe(true);
  const exit = page.getByTestId('exit-rune-row');
  await expect(exit).toBeVisible(); expect(await exit.evaluate((node) => node.closest('[data-settings-group]'))).toBeNull();
  await exit.click(); await expect(page.getByRole('alertdialog', { name: '退出 Rune' })).toBeVisible();
  await page.getByTestId('exit-rune-cancel').click(); await expect(page).toHaveURL(/\/settings$/);
  expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]);
});

test('representative detail pages share one header geometry and normal Back route', async ({ page }) => {
  await ready(page, '/settings/appearance/fonts');
  const first = await page.locator('.settings-shared-header').evaluate((header) => {
    const box = header.getBoundingClientRect(); const button = header.querySelector('button')!.getBoundingClientRect();
    const title = getComputedStyle(header.querySelector('h1')!); return { height: box.height, button: [button.width, button.height], titleSize: title.fontSize };
  });
  expect(first.button).toEqual([44, 44]); expect(parseFloat(first.titleSize)).toBeLessThanOrEqual(29);
  for (const route of ['/settings/data/storage', '/settings/about']) {
    await page.goto(route); await prepareInteractiveApp(page);
    const geometry = await page.locator('.settings-shared-header').evaluate((header) => {
      const box = header.getBoundingClientRect(); const button = header.querySelector('button')!.getBoundingClientRect();
      return { height: box.height, button: [button.width, button.height] };
    });
    expect(geometry).toEqual({ height: first.height, button: first.button });
  }
  await page.locator('.settings-back-button').click(); await expect(page).toHaveURL(/\/settings$/);
});

for (const viewport of matrix) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${viewport.width}x${viewport.height} ${theme} final glass geometry`, async ({ page }) => {
      const errors = collectErrors(page); await page.setViewportSize(viewport); await ready(page);
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      const rows = await page.locator('[data-settings-row]').evaluateAll((nodes) => nodes.map((node) => {
        const box = node.getBoundingClientRect(); return { left: box.left, right: box.right, height: box.height };
      }));
      expect(rows.every((box) => box.left >= 0 && box.right <= viewport.width && box.height >= 54 && box.height <= 58)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      const dock = page.locator('.mobile-tab-bar');
      if (await dock.isVisible().catch(() => false)) {
        await page.getByTestId('exit-rune-row').scrollIntoViewIfNeeded();
        const [exitBox, dockBox] = await Promise.all([page.getByTestId('exit-rune-row').boundingBox(), dock.boundingBox()]);
        expect(exitBox && dockBox && exitBox.y + exitBox.height <= dockBox.y).toBeTruthy();
      }
      const utility = page.getByRole('button', { name: '開啟 Rune 快捷工具' });
      if (await utility.isVisible().catch(() => false)) {
        const [utilityBox, rowBox] = await Promise.all([utility.boundingBox(), page.locator('[data-settings-row]').first().boundingBox()]);
        expect(utilityBox && rowBox && (utilityBox.x + utilityBox.width <= rowBox.x || utilityBox.x >= rowBox.x + rowBox.width || utilityBox.y + utilityBox.height <= rowBox.y || utilityBox.y >= rowBox.y + rowBox.height)).toBeTruthy();
      }
      expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]);
    });
  }
}

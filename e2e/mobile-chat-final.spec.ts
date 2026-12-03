import { expect, test, type Page } from '@playwright/test';
import { openGroupBuilder } from './helpers/chatNavigation';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = resolve('artifacts/mobile-chat-final');

async function openChat(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/chat');
  await prepareInteractiveApp(page);
}

const overlaps = (a:{x:number;y:number;width:number;height:number},b:{x:number;y:number;width:number;height:number}) => a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;

test.beforeAll(async () => mkdir(OUT, { recursive: true }));

for (const [width, height] of [[360,800],[390,844],[430,932]] as const) {
  test(`${width}px list and conversation use separate mobile screens`, async ({ page }) => {
    const errors = collectErrors(page);
    await openChat(page, width, height);
    await expect(page.locator('[data-chat-screen="list"]')).toBeVisible();
    await expect(page.locator('.chat-workspace')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '新建私聊' })).toBeVisible();
    await expect(page.getByRole('button', { name: '建立群聊' })).toHaveCount(0);
    const menu = page.getByRole('button', { name: '開啟聊天導航' });
    await menu.click();
    const drawer = page.getByRole('dialog', { name: '聊天導航' });
    await expect(drawer.getByRole('button', { name: '建立群聊' })).toBeVisible();
    await drawer.getByRole('button', { name: '關閉聊天導航' }).click();
    await expect(menu).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.screenshot({ path: resolve(OUT, `chat-list-${width}x${height}.png`), fullPage: true });

    await page.getByRole('button', { name: '新建私聊' }).click();
    await expect(page).toHaveURL(/\/chat\/[^/]+$/);
    await expect(page.locator('.chat-workspace')).toBeVisible();
    await expect(page.locator('.cw-sidebar')).toHaveCount(0);
    await expect(page.locator('.conv-list')).toHaveCount(0);
    await expect(page.locator('.chat-composer-shell')).toBeVisible();
    await expect(page.locator('.mobile-tab-bar')).toHaveCount(0);
    await page.getByRole('textbox', { name: '輸入訊息' }).fill('幾何驗證');
    const send = page.getByTestId('composer-send');
    const sendBox = (await send.boundingBox())!;
    expect(sendBox.width).toBeGreaterThanOrEqual(44);
    expect(sendBox.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const pet = await page.locator('.companion-pet').boundingBox();
    const composer = (await page.locator('.chat-composer-shell').boundingBox())!;
    const headerControls = await page.locator('.cw-pill-header button').evaluateAll((items) => items.map((el) => { const r=el.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; }));
    if (pet) {
      expect(overlaps(pet, composer)).toBe(false);
      for (const control of headerControls) expect(overlaps(pet, control)).toBe(false);
    }
    await page.screenshot({ path: resolve(OUT, `chat-detail-${width}x${height}.png`), fullPage: true });
    await page.getByRole('button', { name: '返回聊天列表' }).click();
    await expect(page).toHaveURL('/chat');
    await expect(page.locator('[data-chat-screen="list"]')).toBeVisible();
    await expect(page.locator('.mobile-tab-bar')).toBeVisible();
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('group entry, model setup state, themes and reduced motion remain valid', async ({ page }) => {
  const errors = collectErrors(page);
  await openChat(page, 390, 844);
  const setup = page.getByTestId('ai-status-compact');
  if (await setup.count()) await expect(setup).toContainText('尚未連結 AI 模型');
  await openGroupBuilder(page);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '關閉' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  for (const theme of ['light','dark'] as const) {
    await page.evaluate((next) => { document.documentElement.dataset.theme = next; }, theme);
    await expect(page.locator('[data-chat-screen="list"]')).toBeVisible();
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: '新建私聊' }).click();
  await expect(page.locator('.cw-main')).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('1440 remains a centered mobile preview and global call UI stays inside it', async ({ page }) => {
  const errors = collectErrors(page);
  await openChat(page, 1440, 900);
  const shell = (await page.locator('#app').boundingBox())!;
  expect(Math.abs(shell.x + shell.width / 2 - 720)).toBeLessThan(2);
  expect(shell.width).toBeLessThan(600);
  await page.getByRole('button', { name: '新建私聊' }).click();
  await expect(page.locator('.cw-sidebar')).toHaveCount(0);
  const call = page.getByRole('button', { name: /語音通話/ });
  await expect(call).toBeVisible();
  const callBox = (await call.boundingBox())!;
  expect(callBox.x).toBeGreaterThanOrEqual(shell.x);
  expect(callBox.x + callBox.width).toBeLessThanOrEqual(shell.x + shell.width);
  await page.screenshot({ path: resolve(OUT, 'chat-1440x900.png'), fullPage: true });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

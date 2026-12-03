import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';
const themeKey = 'lunartide-chat-theme-v1';
const studio = (p: Page) => p.getByRole('dialog', { name: '聊天外觀編輯器', exact: true });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('stash-studio-move')) return;
    sessionStorage.setItem('stash-studio-move', '1'); sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme: 'light', language: 'zh-TW', profile: { displayName: 'Studio QA' }, partner: { name: 'Rune' }, conversations: [{ id: 'theme-qa', title: 'Theme QA', messages: [], createdAt: 1, updatedAt: 1 }], activeConversationId: 'theme-qa', messages: [{ id: 'theme-message', type: 'text', sender: 'me', content: '這是主題驗證訊息', time: new Date(0).toISOString(), status: 'read', conversationId: 'theme-qa' }], providers: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [] }, version: 0 }));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [] }, version: 1 }));
  });
  await page.route('**://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
});
async function open(page: Page) { await page.goto('/stash'); await prepareInteractiveApp(page); await page.getByRole('tab', { name: '聊天外觀', exact: true }).click(); await page.getByRole('button', { name: '開啟聊天氣泡工作台', exact: true }).click(); await expect(studio(page)).toBeVisible(); }
for (const width of [320,390,430,800,1440]) test(`Stash workbench ${width}: Chinese labels, layout and focus return`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 }); await open(page);
  const root = studio(page);
  expect(await page.getByRole('tablist', { name: '素材類型' }).getByRole('tab').allTextContents()).toEqual(['顏文字','指針','Prompt','聊天外觀']);
  const modal = await root.boundingBox();
  if (width >= 768) {
    expect(modal!.width).toBe(Math.min(960, Math.max(700, width * .8)));
    expect(modal!.height).toBe(750);
    expect(await root.locator('.cts-controls').evaluate(el => el.getBoundingClientRect().width)).toBe(320);
  } else { expect(modal!.width).toBe(width); expect(modal!.height).toBe(900); }
  expect(await root.evaluate(el => getComputedStyle(el).borderRadius)).toBe(width >= 768 ? '16px' : '0px');
  for (const label of ['我的氣泡','對方的氣泡','聊天背景','氣泡外觀','已存主題']) await expect(root.getByRole('button', { name: label, exact: true })).toBeVisible();
  await expect(root.getByLabel('我的氣泡 顏色 HEX')).toBeVisible();
  await expect(root).not.toContainText('Choose from Rune Stash'); await expect(root).not.toContainText('My Bubble');
  const blocks = await root.locator('.cts-controls,.cts-preview').evaluateAll(ns => ns.map(n => { const r = n.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }));
  if (width < 768) expect(blocks[1].bottom).toBeLessThanOrEqual(blocks[0].top + 1); else expect(blocks[0].right).toBeLessThanOrEqual(blocks[1].left + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await expect.poll(() => root.locator('.message-bubble').first().evaluate(el => Number(getComputedStyle(el).opacity))).toBe(1);
  expect(await root.locator('.message-row.friend .message-bubble').first().evaluate(el => getComputedStyle(el).color)).toBe('rgb(41, 39, 42)');
  await page.screenshot({ path: info.outputPath(`stash-theme-${width}.png`), fullPage: true, animations: 'disabled' });
  await root.getByRole('button', { name: '關閉', exact: true }).click(); await expect(page).toHaveURL(/\/stash$/);
  await expect(page.getByRole('button', { name: '開啟聊天氣泡工作台', exact: true })).toBeFocused();
  await expect(page.getByRole('heading', { name: '還沒有顏文字', exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Prompt', exact: true }).focus(); await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: '聊天外觀', exact: true })).toHaveAttribute('aria-selected','true');
  await page.screenshot({ path: info.outputPath(`stash-category-${width}.png`), fullPage: true });
});
test('edit/save in Stash persists in same owner; direct Chat reload consumes it without editor menu', async ({ page }) => {
  await open(page); await studio(page).getByLabel('我的氣泡 顏色 HEX').fill('#123456');
  const theme = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).state.currentTheme, themeKey);
  expect(theme.myBubble.fill.color).toBe('#123456');
  await studio(page).getByRole('button', { name: '已存主題', exact: true }).click();
  page.once('dialog', dialog => dialog.accept('夜航測試'));
  await studio(page).getByRole('button', { name: '儲存目前主題', exact: true }).click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).state.savedThemes.some((t: { name: string }) => t.name === '夜航測試'), themeKey)).toBe(true);
  await page.goto('/chat/theme-qa'); await prepareInteractiveApp(page); await page.reload(); await prepareInteractiveApp(page);
  const view = page.locator('#chat-view'); await expect(view).toHaveAttribute('data-chat-theme-active', 'true');
  const styles = await view.evaluate(el => ({ fill: el.style.getPropertyValue('--chat-theme-my-bg'), css: getComputedStyle(el).getPropertyValue('--chat-theme-my-bg') }));
  expect(styles.css).toMatch(/rgba?\(18[ ,]+52[ ,]+86/); // RGB(18,52,86), resolved by the canonical theme style.
  await page.getByRole('button', { name: '更多對話操作' }).click();
  await expect(page.getByRole('menuitem', { name: /Chat Theme Studio|聊天外觀編輯器/ })).toHaveCount(0);
});
test('old studio bookmark redirects to Stash and opens Chinese editor', async ({ page }) => {
  await page.goto('/chat/theme-studio'); await prepareInteractiveApp(page);
  await expect(page).toHaveURL(/\/stash\?studio=chat$/); await expect(studio(page)).toBeVisible();
  await page.keyboard.press('Escape'); await expect(studio(page)).toHaveCount(0); await expect(page).toHaveURL(/\/stash$/);
});

test('legacy Stash color seed remains a cancel-safe draft in the new owner', async ({ page }) => {
  await page.addInitScript(() => {
    if (location.pathname !== '/chat/theme-studio') return;
    history.replaceState({ usr: { chatThemeDraftSeed: { source: 'rune-stash', colors: ['#5B717C'] }, returnTo: '/stash', stashContext: { filter: 'color', workspaceTab: 'library', scrollY: 0 } }, key: 'seed' }, '');
  });
  await page.goto('/chat/theme-studio'); await prepareInteractiveApp(page);
  await expect(studio(page)).toBeVisible();
  const before = await page.evaluate(key => localStorage.getItem(key), themeKey);
  await expect(studio(page).getByLabel('我的氣泡 顏色 HEX')).toHaveValue('#5B717C');
  await studio(page).getByLabel('我的氣泡 顏色 HEX').fill('#334455');
  expect(await page.evaluate(key => localStorage.getItem(key), themeKey)).toBe(before);
  await studio(page).getByRole('button', { name: '關閉', exact: true }).click();
  expect(await page.evaluate(key => localStorage.getItem(key), themeKey)).toBe(before);
});

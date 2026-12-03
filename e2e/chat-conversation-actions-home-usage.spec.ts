import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

async function seed(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('conversation-actions-seeded')) return;
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
    const now = Date.now();
    raw.state.conversations = [
      { id:'action-a', title:'第一段對話', kind:'private', messages:[{ id:'m1', type:'text', content:'內容 A', sender:'me', timestamp:now }], updatedAt:now, lastMessageAt:now, pinned:false, archived:false },
      { id:'action-b', title:'第二段對話', kind:'private', messages:[], updatedAt:now-1000, lastMessageAt:now-1000, pinned:false, archived:false },
    ];
    raw.state.activeConversationId = 'action-a';
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('conversation-actions-seeded', 'true');
  });
  await page.goto('/chat');
  await expect(page.locator('.conv-card.compact')).toHaveCount(2);
}

async function openMenu(page: Page, title: string) {
  await page.getByRole('button', { name: `${title}的更多操作`, exact:true }).click();
  return page.getByRole('menu', { name: `${title}的操作選單` });
}

test('compact rows manage canonical conversation state without navigating', async ({ page }) => {
  await page.setViewportSize({ width:390, height:844 });
  await seed(page);
  const before = page.url();
  let menu = await openMenu(page, '第一段對話');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name:'分享' })).toBeVisible();
  await page.screenshot({ path:'e2e/screenshots/chat-conversation-actions-mobile.png' });
  expect(page.url()).toBe(before);
  await menu.getByRole('menuitem', { name:'重新命名' }).click();
  const rename = page.getByRole('dialog', { name:'重新命名聊天' });
  await expect(rename.getByRole('textbox', { name:'聊天名稱' })).toHaveValue('第一段對話');
  await rename.getByRole('textbox', { name:'聊天名稱' }).fill('  新名稱  ');
  await rename.getByRole('textbox', { name:'聊天名稱' }).press('Enter');
  await expect(page.getByText('新名稱', { exact:true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('新名稱', { exact:true })).toBeVisible();

  menu = await openMenu(page, '新名稱');
  await menu.getByRole('menuitem', { name:'釘選聊天' }).click();
  await expect(page.locator('.conv-section-label', { hasText:'釘選' })).toBeVisible();
  menu = await openMenu(page, '新名稱');
  await expect(menu.getByRole('menuitem', { name:'取消釘選聊天' })).toBeVisible();
  await menu.getByRole('menuitem', { name:'封存' }).click();
  await expect(page.getByText('新名稱', { exact:true })).toHaveCount(0);
  await expect(page.getByRole('button', { name:/封存對話/ })).toBeVisible();

  menu = await openMenu(page, '第二段對話');
  await menu.getByRole('menuitem', { name:'刪除' }).click();
  const confirm = page.getByRole('alertdialog', { name:'刪除「第二段對話」？' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name:'刪除' }).click();
  await expect(page.getByText('第二段對話', { exact:true })).toHaveCount(0);
});

test('Share uses canonical Web Share API payload (clipboard fallback kept)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    (window as unknown as { __sharedPayload: unknown }).__sharedPayload = null;
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data: { title: string; text: string }) => {
        (window as unknown as { __sharedPayload: unknown }).__sharedPayload = data;
        return Promise.resolve();
      },
    });
  });
  await seed(page);
  const menu = await openMenu(page, '第一段對話');
  await menu.getByRole('menuitem', { name: '分享' }).click();
  const payload = await page.evaluate(() => (window as unknown as { __sharedPayload: { title: string; text: string } | null }).__sharedPayload);
  expect(payload).not.toBeNull();
  expect(payload?.title).toBe('第一段對話');
  expect(typeof payload?.text).toBe('string');
  expect(payload?.text).toContain('內容 A');
});

test('Utility Island is shell-wide while the global lock host remains mounted', async ({ page }) => {
  await seed(page);
  // Phase D.1: the Utility Island lives in the SystemTopBar as the primary
  // capsule, so it is present on every StandardShell route (the retired model had
  // a Home-only trigger). The global lock host stays mounted everywhere.
  for (const route of ['/chat', '/chat/moments', '/chat/moments/any-post', '/chat/action-a', '/calendar', '/music', '/quests', '/settings']) {
    await page.goto(route);
    await expect(page.getByTestId('usage-ctrl-orb')).toHaveCount(1);
    await expect(page.locator('.usage-ctrl-panel')).toHaveCount(1);
    const island = await page.getByTestId('top-utility-island').boundingBox();
    expect(island?.width ?? 0).toBeGreaterThan(120);
  }
  await page.goto('/');
  await expect(page.getByTestId('usage-ctrl-orb')).toBeVisible();
});

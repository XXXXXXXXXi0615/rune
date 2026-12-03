import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, unlockWithDefaults } from './helpers/unlock';

const conversation = (id: string, title: string, offset = 0) => ({
  id, title, kind: 'direct', type: 'direct', messages: [{ id: `${id}-m`, type: 'text', content: `${title}內容`, sender: 'me', time: new Date().toISOString(), status: 'sent' }],
  createdAt: Date.now() - offset, updatedAt: Date.now() - offset, lastMessageAt: Date.now() - offset, pinned: false, archived: false,
});

async function seed(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(({ conversations }) => {
    if (sessionStorage.getItem('chat-projects-seeded')) return;
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
    raw.state.conversations = conversations;
    raw.state.chatProjects = [];
    raw.state.activeConversationId = null;
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('chat-projects-seeded', 'true');
  }, { conversations: [conversation('alpha', 'Alpha'), conversation('beta', 'Beta', 1000)] });
  await page.goto('/chat');
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
  await expect(page.locator('#pre-splash')).toBeHidden();
}

async function openProjects(page: Page) {
  await page.getByRole('tab', { name: '專案' }).click();
  await expect(page.getByRole('button', { name: '＋ 建立專案' })).toBeVisible();
}

test('create, rename, move, create chat and delete preserve canonical conversations', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = collectErrors(page);
  await seed(page);
  await openProjects(page);

  await page.getByRole('button', { name: '＋ 建立專案' }).click();
  const createDialog = page.getByRole('dialog', { name: '建立專案' });
  await createDialog.getByLabel('專案名稱').fill('月潮計畫');
  await createDialog.getByRole('button', { name: '建立專案' }).click();
  await expect(page.getByRole('button', { name: /收合月潮計畫/ })).toBeVisible();

  await page.getByRole('tab', { name: '最近' }).click();
  await page.getByRole('button', { name: 'Alpha的更多操作', exact: true }).click();
  await page.getByRole('menu', { name: 'Alpha的操作選單' }).getByRole('menuitem', { name: '移至專案' }).click();
  await page.getByRole('dialog', { name: '移至專案' }).getByRole('button', { name: '月潮計畫' }).click();

  await openProjects(page);
  await expect(page.locator('[data-project-id] .conv-card-title', { hasText: 'Alpha' })).toBeVisible();
  const beforeMove = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'alpha'));
  expect(beforeMove.id).toBe('alpha');
  expect(beforeMove.messages[0].content).toBe('Alpha內容');

  await page.locator('[data-project-id]').getByRole('button', { name: '＋ 新對話' }).click();
  await expect(page).toHaveURL(/\/chat\/.+/);
  const newConversation = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
    return state.conversations.find((item: { id: string }) => item.id === state.activeConversationId);
  });
  expect(newConversation.projectId).toBeTruthy();

  await page.goto('/chat');
  await openProjects(page);
  await expect(page.getByText('月潮計畫', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '月潮計畫的更多操作' }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: '重新命名' }).click();
  const renameDialog = page.getByRole('dialog', { name: '重新命名專案' });
  await renameDialog.getByLabel('專案名稱').fill('月潮專案');
  await renameDialog.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText('月潮專案', { exact: true })).toBeVisible();

  await page.screenshot({ path: 'docs/reports/evidence/chat-projects-phase1/projects-390.png', fullPage: true });
  await page.getByRole('button', { name: '月潮專案的更多操作' }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: '刪除專案' }).click();
  const deleteDialog = page.getByRole('alertdialog', { name: '刪除「月潮專案」？' });
  await expect(deleteDialog).toContainText('刪除專案不會刪除其中的聊天。聊天會移回未分類。');
  await deleteDialog.getByRole('button', { name: '刪除專案' }).click();
  await page.locator('.chat-project-group.is-unassigned .chat-project-toggle').click();
  await expect(page.getByText('Alpha', { exact: true })).toBeVisible();
  const finalState = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
  expect(finalState.chatProjects).toEqual([]);
  expect(finalState.conversations.find((item: { id: string }) => item.id === 'alpha').messages[0].content).toBe('Alpha內容');
  expect(finalState.conversations.every((item: { projectId?: string }) => item.projectId === undefined)).toBe(true);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const viewport of [{ width: 360, height: 800 }, { width: 430, height: 932 }, { width: 1440, height: 1000 }]) {
  test(`project projection has no horizontal overflow at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seed(page);
    await openProjects(page);
    await page.getByRole('button', { name: '＋ 建立專案' }).click();
    const dialog = page.getByRole('dialog', { name: '建立專案' });
    await dialog.getByLabel('專案名稱').fill('一個很長但仍然必須安全截斷的專案名稱');
    await dialog.getByRole('button', { name: '建立專案' }).click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    const targets = await page.locator('.chat-project-toggle, .chat-project-more, .chat-project-create, .chat-project-new-chat').evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
    expect(targets.every((height) => height >= 44)).toBe(true);
    await page.screenshot({ path: `docs/reports/evidence/chat-projects-phase1/projects-${viewport.width}.png`, fullPage: true });
  });
}

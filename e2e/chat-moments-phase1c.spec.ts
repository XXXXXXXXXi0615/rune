import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

type HarnessResult = { ok: boolean; code?: string; postId?: string; commentId?: string; posts?: Array<{ id: string; actor: { actorId: string; displayName: string } }> };

async function boot(page: Page, path = '/chat/moments') {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as Window & { __momentsUnhandled?: string[] }).__momentsUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __momentsUnhandled?: string[] }).__momentsUnhandled?.push(String(event.reason)));
  });
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
  await page.evaluate(() => window.__store?.setState((state) => ({
    partner: { ...state.partner, id: 'agent-default', name: 'agent', displayName: '潮汐觀察員', avatarInitial: '潮' },
  })));
}

async function permit(page: Page, permissions: { momentsRead: boolean; momentsWrite: boolean; momentsInteract: boolean }) {
  await page.evaluate((value) => window.__store?.setState({ momentsAgentPermissions: value }), permissions);
}

async function invoke(page: Page, input: Record<string, unknown>): Promise<HarnessResult> {
  return page.evaluate(async (value) => {
    if (!window.__LUNARTIDE_MOMENTS_AGENT_TEST__) throw new Error('Moments DEV harness missing');
    return window.__LUNARTIDE_MOMENTS_AGENT_TEST__.invoke(value as never) as Promise<HarnessResult>;
  }, input);
}

async function publishUserPost(page: Page, text: string, onlyMe = false) {
  await page.getByRole('button', { name: /發一條動態|發第一條/ }).first().click();
  await page.getByLabel('動態內容').fill(text);
  if (onlyMe) await page.getByLabel('誰可以看').selectOption('only-me');
  await page.getByRole('button', { name: '發佈', exact: true }).click();
  const post = page.locator('.moment-post').filter({ hasText: text });
  await expect(post).toBeVisible();
  return await post.getAttribute('data-post-id') as string;
}

async function expectRuntimeClean(page: Page, errors: ReturnType<typeof collectErrors>) {
  expect(await page.evaluate(() => (window as Window & { __momentsUnhandled?: string[] }).__momentsUnhandled ?? [])).toEqual([]);
  expectClean(errors.pageErrors, errors.consoleErrors);
}

test('Current Agent creates, persists, likes idempotently, comments, replies and remains user-controlled', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  await permit(page, { momentsRead: true, momentsWrite: true, momentsInteract: true });
  const userPostId = await publishUserPost(page, '使用者的公開片段');
  const agentCreate = await invoke(page, { action: 'create', text: '智能體留下的潮聲' });
  expect(agentCreate).toMatchObject({ ok: true });
  const agentPost = page.locator(`[data-post-id="${agentCreate.postId}"]`);
  await expect(agentPost.getByText('潮汐觀察員', { exact: true })).toBeVisible();
  await expect(agentPost.getByText('智能體留下的潮聲', { exact: true })).toBeVisible();
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.locator(`[data-post-id="${agentCreate.postId}"]`)).toBeVisible();

  expect(await invoke(page, { action: 'like', postId: userPostId })).toMatchObject({ ok: true });
  expect(await invoke(page, { action: 'like', postId: userPostId })).toMatchObject({ ok: true });
  const userPost = page.locator(`[data-post-id="${userPostId}"]`);
  await expect(userPost.locator('.moment-likes')).toContainText('潮汐觀察員');
  await userPost.getByRole('button', { name: '讚', exact: true }).click();
  await expect(userPost.locator('.moment-likes')).toContainText('shuri');
  await expect(userPost.locator('.moment-likes')).toContainText('潮汐觀察員');
  const storedLikes = await page.evaluate(async (postId) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('lunartide-moments-v1'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const post = await new Promise<{ likedBy: string[] }>((resolve, reject) => { const request = db.transaction('posts').objectStore('posts').get(postId); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    db.close(); return post.likedBy;
  }, userPostId);
  expect(storedLikes.filter((id) => id === 'agent:agent-default')).toHaveLength(1);

  const agentComment = await invoke(page, { action: 'comment', postId: userPostId, text: '智能體留言' });
  expect(agentComment).toMatchObject({ ok: true });
  const reply = await invoke(page, { action: 'reply', postId: userPostId, commentId: agentComment.commentId, text: '智能體平面回覆' });
  expect(reply).toMatchObject({ ok: true });
  await expect(userPost.getByText(/潮汐觀察員：智能體留言/)).toBeVisible();
  await expect(userPost.getByText(/潮汐觀察員 回覆 潮汐觀察員：智能體平面回覆/)).toBeVisible();
  expect(await invoke(page, { action: 'unlike', postId: userPostId })).toMatchObject({ ok: true });
  await expect(userPost.locator('.moment-likes')).not.toContainText('潮汐觀察員');

  await page.locator(`[data-post-id="${agentCreate.postId}"]`).getByRole('button', { name: '動態選項' }).click();
  await page.locator(`[data-post-id="${agentCreate.postId}"]`).getByRole('menuitem', { name: '刪除動態' }).click();
  await page.getByRole('button', { name: '刪除', exact: true }).last().click();
  await expect(page.locator(`[data-post-id="${agentCreate.postId}"]`)).toHaveCount(0);
  await expectRuntimeClean(page, errors);
});

test('permissions are independent, only-me is user-only, and tool API has no delete', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  const privatePostId = await publishUserPost(page, '只給自己看的片段', true);

  expect(await invoke(page, { action: 'list' })).toMatchObject({ ok: false, code: 'permission_denied' });
  expect(await invoke(page, { action: 'create', text: '不可發佈' })).toMatchObject({ ok: false, code: 'permission_denied' });
  expect(await invoke(page, { action: 'like', postId: privatePostId })).toMatchObject({ ok: false, code: 'permission_denied' });

  await permit(page, { momentsRead: true, momentsWrite: false, momentsInteract: false });
  const list = await invoke(page, { action: 'list' });
  expect(list).toMatchObject({ ok: true, posts: [] });
  expect(await invoke(page, { action: 'read', postId: privatePostId })).toMatchObject({ ok: false, code: 'not_found' });
  expect(await invoke(page, { action: 'create', text: '仍不可發佈' })).toMatchObject({ ok: false, code: 'permission_denied' });

  await permit(page, { momentsRead: true, momentsWrite: true, momentsInteract: false });
  expect(await invoke(page, { action: 'create', text: '可以發佈' })).toMatchObject({ ok: true });
  expect(await invoke(page, { action: 'comment', postId: privatePostId, text: '不可留言' })).toMatchObject({ ok: false, code: 'permission_denied' });
  expect(await invoke(page, { action: 'delete', postId: privatePostId })).toMatchObject({ ok: false, code: 'invalid_input' });
  await expectRuntimeClean(page, errors);
});

test('existing Agent capabilities settings persist three conservative Moments controls', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, '/settings/privacy/agent-capabilities');
  const group = page.getByTestId('agent-moments-permissions');
  for (const label of ['允許智能體查看朋友圈', '允許智能體發布動態', '允許智能體點讚與留言']) await expect(group.getByLabel(label)).not.toBeChecked();
  await group.getByLabel('允許智能體查看朋友圈').check();
  await group.getByLabel('允許智能體點讚與留言').check();
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.getByTestId('agent-moments-permissions').getByLabel('允許智能體查看朋友圈')).toBeChecked();
  await expect(page.getByTestId('agent-moments-permissions').getByLabel('允許智能體發布動態')).not.toBeChecked();
  await expect(page.getByTestId('agent-moments-permissions').getByLabel('允許智能體點讚與留言')).toBeChecked();
  await expectRuntimeClean(page, errors);
});

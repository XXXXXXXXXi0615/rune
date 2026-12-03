import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/chat-message-action-bar-phase1';

async function seed(page: Page, options: { theme?: 'light' | 'dark'; long?: boolean } = {}) {
  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', () => {
      sessionStorage.setItem('chat-task-unhandled', String(Number(sessionStorage.getItem('chat-task-unhandled') || '0') + 1));
    });
  });
  await page.addInitScript(({ theme, long }) => {
    if (sessionStorage.getItem('chat-message-action-seeded')) return;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { (window as Window & { __copiedMessage?: string }).__copiedMessage = text; } },
    });
    const now = Date.now();
    const filler = long ? Array.from({ length: 28 }, (_, index) => ({
      id: `edge-${index}`,
      sender: index % 2 ? 'me' : 'assistant',
      type: 'text',
      content: `邊界訊息 ${index}`,
      time: new Date(now - (30 - index) * 1000).toISOString(),
      status: 'sent',
      controlSource: index % 2 ? 'user' : 'ai',
    })) : [];
    const messages = [
      ...filler,
      { id: 'action-own', sender: 'me', type: 'text', content: '自己的訊息動作', time: new Date(now - 1000).toISOString(), status: 'sent', controlSource: 'user' },
      { id: 'action-rune', sender: 'assistant', type: 'text', content: 'Rune 的訊息動作', time: new Date(now).toISOString(), status: 'sent', controlSource: 'ai' },
    ];
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      theme, language: 'zh-TW', userName: '測試',
      profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
      partner: { id: 'agent-default', name: 'agent', displayName: 'Rune', status: '' },
      conversations: [{ id: 'action-chat', title: 'Rune', kind: 'direct', messages, createdAt: now, updatedAt: now, participants: [] }],
      activeConversationId: 'action-chat', messages: [...messages], chatContacts: [], providers: [], aiRoles: {},
      memoryEntries: [], todos: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
      aiConfig: { enabled: false, mode: 'proxy', provider: 'openai', model: '', apiKey: '', baseUrl: '', proxyUrl: '', temperature: .7, maxTokens: 2048, topP: 1, reasoningEffort: 'medium', reasoningSummary: 'off', systemPrompt: '', memoryContextEnabled: false, devMockEnabled: false },
    }, version: 2 }));
    sessionStorage.setItem('chat-message-action-seeded', '1');
  }, { theme: options.theme ?? 'light', long: options.long ?? false });
  await page.goto('/chat/action-chat');
  await prepareInteractiveApp(page);
  await expect(page.locator('#msg-action-own')).toBeVisible();
}

function collectErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', error => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function rightClick(page: Page, id: 'action-own' | 'action-rune') {
  await page.locator(`#msg-${id}`).click({ button: 'right' });
  const bar = page.getByRole('menu', { name: '訊息操作' });
  await expect(bar).toBeVisible();
  await page.waitForTimeout(180);
  return bar;
}

async function longPress(page: Page, id: 'action-own' | 'action-rune') {
  const row = page.locator(`#msg-${id}`);
  const box = await row.boundingBox();
  if (!box) throw new Error(`Missing message row ${id}`);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await row.dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 7, isPrimary: true, button: 0, clientX: point.x, clientY: point.y });
  await page.waitForTimeout(560);
  await row.dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 7, isPrimary: true, button: 0, clientX: point.x, clientY: point.y });
  const bar = page.getByRole('menu', { name: '訊息操作' });
  await expect(bar).toBeVisible();
  await page.waitForTimeout(180);
  return bar;
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

test('desktop own and Rune right-click use one horizontal action bar with More', async ({ page, browserName }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  const own = await rightClick(page, 'action-own');
  const primaryLabels = await own.locator(':scope > .msg-action-button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
  expect(primaryLabels).toEqual(['回覆', '複製', '釘選訊息', '加入待辦', '加入記憶庫', '更多訊息操作']);
  await expect(own.getByRole('button', { name: '刪除訊息' })).toHaveCount(0);
  const ownGeometry = await own.evaluate(element => {
    const buttons = [...element.querySelectorAll<HTMLElement>(':scope > .msg-action-button')].map(button => button.getBoundingClientRect());
    const rect = element.getBoundingClientRect();
    return { topSpread: Math.max(...buttons.map(box => box.top)) - Math.min(...buttons.map(box => box.top)), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: innerWidth, height: innerHeight };
  });
  expect(ownGeometry.topSpread).toBeLessThanOrEqual(1);
  expect(ownGeometry.left).toBeGreaterThanOrEqual(8);
  expect(ownGeometry.right).toBeLessThanOrEqual(ownGeometry.width - 8);
  await page.screenshot({ path: `${EVIDENCE}/A-desktop-own-${browserName}.png`, fullPage: true });

  await own.getByRole('button', { name: '更多訊息操作' }).click();
  const more = page.getByRole('menu', { name: '更多訊息操作' });
  await expect(more.getByRole('button', { name: '刪除訊息' })).toBeVisible();
  await expect(page.locator('.msg-action-bar')).toHaveCount(1);
  await page.screenshot({ path: `${EVIDENCE}/E-more-${browserName}.png`, fullPage: true });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu', { name: '訊息操作' })).toHaveCount(0);
  await expect(page.locator('#msg-action-own')).toBeFocused();

  const rune = await rightClick(page, 'action-rune');
  await page.screenshot({ path: `${EVIDENCE}/B-desktop-rune-${browserName}.png`, fullPage: true });
  await page.mouse.click(4, 4);
  await expect(rune).toHaveCount(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('primary handlers keep reply, copy, pin, todo and memory behavior', async ({ page }) => {
  const errors = collectErrors(page);
  await seed(page);

  let bar = await rightClick(page, 'action-own');
  await bar.getByRole('button', { name: '回覆' }).click();
  await expect(page.locator('.reply-bar')).toContainText('自己的訊息動作');
  await page.getByRole('button', { name: '取消回覆' }).evaluate(button => (button as HTMLButtonElement).click());

  bar = await rightClick(page, 'action-own');
  await bar.getByRole('button', { name: '複製' }).click();
  await expect.poll(() => page.evaluate(() => (window as Window & { __copiedMessage?: string }).__copiedMessage)).toBe('自己的訊息動作');

  bar = await rightClick(page, 'action-own');
  await bar.getByRole('button', { name: '釘選訊息' }).click();
  await expect(page.locator('#msg-action-own .msg-pin-badge')).toBeVisible();

  bar = await rightClick(page, 'action-own');
  await bar.getByRole('button', { name: '加入待辦' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-quests') || '{}')?.state?.quests?.some((quest: { title?: string; chatMessageRef?: { conversationId: string; messageId: string } }) => quest.title === '自己的訊息動作' && quest.chatMessageRef?.conversationId === 'action-chat' && quest.chatMessageRef?.messageId === 'action-own'))).toBe(true);

  bar = await rightClick(page, 'action-own');
  await bar.getByRole('button', { name: '加入記憶庫' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}')?.state?.memoryEntries?.some((memory: { source?: string; content?: string }) => memory.source === 'chat' && memory.content === '自己的訊息動作'))).toBe(true);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('message task follows the canonical Quest through completion, reload, reopening and cancellation', async ({ page }) => {
  const errors = collectErrors(page);
  await seed(page);
  const message = page.locator('#msg-action-own');
  await (await rightClick(page, 'action-own')).getByRole('button', { name: '加入待辦' }).click();
  await expect(message.getByRole('button', { name: '完成待辦' })).toBeVisible();
  const questId = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests.find((quest: { chatMessageRef?: { messageId: string } }) => quest.chatMessageRef?.messageId === 'action-own').id as string);
  await (await rightClick(page, 'action-own')).getByRole('button', { name: '加入待辦' }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests.filter((quest: { chatMessageRef?: { messageId: string } }) => quest.chatMessageRef?.messageId === 'action-own').length)).toBe(1);
  await message.getByRole('button', { name: '完成待辦' }).click();
  await expect(message.locator('.text-bubble-content')).toHaveClass(/is-task-completed/);
  await (await rightClick(page, 'action-own')).getByRole('button', { name: '複製' }).click();
  await expect.poll(() => page.evaluate(() => (window as Window & { __copiedMessage?: string }).__copiedMessage)).toBe('自己的訊息動作');
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(message.getByRole('button', { name: '恢復待辦' })).toBeVisible();
  await message.getByRole('button', { name: '恢復待辦' }).click();
  await expect(message.locator('.text-bubble-content')).not.toHaveClass(/is-task-completed/);

  const date = await page.evaluate(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  await page.goto(`/calendar?date=${date}&view=schedule`);
  await prepareInteractiveApp(page);
  const calendarRow = page.locator(`.calendar-todo-row[data-quest-id="${questId}"]`);
  await expect(calendarRow).toHaveAttribute('data-completed', 'false');
  await calendarRow.getByRole('button', { name: '完成：自己的訊息動作' }).click();
  await expect(calendarRow).toHaveAttribute('data-completed', 'true');
  await page.goto('/chat/action-chat');
  await prepareInteractiveApp(page);
  await expect(message.getByRole('button', { name: '恢復待辦' })).toBeVisible();
  await expect(message.locator('.text-bubble-content')).toHaveClass(/is-task-completed/);
  await message.getByRole('button', { name: '解除訊息待辦連結' }).click();
  await expect(message).toBeFocused();
  await expect(message.locator('.text-bubble-content')).not.toHaveClass(/is-task-completed/);
  await expect(message.getByRole('button', { name: '完成待辦' })).toHaveCount(0);
  await expect(message.locator('.text-bubble-content')).toHaveText('自己的訊息動作');
  expect(await page.evaluate((id) => {
    const quest = JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests.find((item: { id: string }) => item.id === id);
    return { retained: Boolean(quest), detached: quest?.chatMessageDetached };
  }, questId)).toEqual({ retained: true, detached: true });
  await (await rightClick(page, 'action-own')).getByRole('button', { name: '加入待辦' }).click();
  await expect(message.getByRole('button', { name: '恢復待辦' })).toBeVisible();
  expect(await page.evaluate((id) => JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests.filter((quest: { id: string }) => quest.id === id).length, questId)).toBe(1);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(await page.evaluate(() => Number(sessionStorage.getItem('chat-task-unhandled') || '0'))).toBe(0);
});

test('Rune-authored text can be linked without changing message data', async ({ page }) => {
  await seed(page);
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations[0].messages.find((message: { id: string }) => message.id === 'action-rune'));
  await (await rightClick(page, 'action-rune')).getByRole('button', { name: '加入待辦' }).click();
  await expect(page.locator('#msg-action-rune').getByRole('button', { name: '完成待辦' })).toBeVisible();
  await page.locator('#msg-action-rune').getByRole('button', { name: '完成待辦' }).click();
  await expect(page.locator('#msg-action-rune .text-bubble-content')).toHaveClass(/is-task-completed/);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations[0].messages.find((message: { id: string }) => message.id === 'action-rune'));
  expect(after).toEqual(before);
});

test('message edit and soft deletion do not retarget or erase its task', async ({ page }) => {
  await seed(page);
  await (await rightClick(page, 'action-own')).getByRole('button', { name: '加入待辦' }).click();
  const taskId = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests.find((quest: { chatMessageRef?: { messageId: string } }) => quest.chatMessageRef?.messageId === 'action-own').id as string);
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    const message = saved.state.conversations[0].messages.find((item: { id: string }) => item.id === 'action-own');
    message.content = '修改後的原訊息';
    localStorage.setItem('lunartide_data', JSON.stringify(saved));
  });
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('#msg-action-own .text-bubble-content')).toHaveText('修改後的原訊息');
  await expect(page.locator('#msg-action-own').getByRole('button', { name: '完成待辦' })).toBeVisible();
  await (await rightClick(page, 'action-own')).getByRole('button', { name: '更多訊息操作' }).click();
  await page.getByRole('menu', { name: '更多訊息操作' }).getByRole('button', { name: '刪除訊息' }).click();
  await page.getByRole('dialog', { name: '刪除訊息' }).getByLabel('僅為我刪除').check();
  await page.getByRole('dialog', { name: '刪除訊息' }).getByRole('button', { name: '刪除', exact: true }).click();
  await expect(page.locator('#msg-action-own')).toHaveCount(0);
  expect(await page.evaluate((id) => JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests.some((quest: { id: string }) => quest.id === id), taskId)).toBe(true);
});

test('identical text in separate conversations creates independent message-linked tasks', async ({ page }) => {
  await seed(page);
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    const original = saved.state.conversations[0];
    saved.state.conversations.push({ ...original, id: 'action-chat-group', kind: 'group', title: 'Group', messages: [{ ...original.messages[0], id: 'same-text-second' }] });
    localStorage.setItem('lunartide_data', JSON.stringify(saved));
  });
  await page.reload();
  await prepareInteractiveApp(page);
  await (await rightClick(page, 'action-own')).getByRole('button', { name: '加入待辦' }).click();
  await page.goto('/chat/action-chat-group');
  await prepareInteractiveApp(page);
  await expect(page.locator('#msg-same-text-second')).toBeVisible();
  await page.locator('#msg-same-text-second').click({ button: 'right' });
  await page.getByRole('menu', { name: '訊息操作' }).getByRole('button', { name: '加入待辦' }).click();
  const refs = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests.filter((quest: { title?: string }) => quest.title === '自己的訊息動作').map((quest: { chatMessageRef?: { conversationId: string; messageId: string } }) => quest.chatMessageRef));
  expect(refs).toEqual(expect.arrayContaining([
    { conversationId: 'action-chat', messageId: 'action-own' },
    { conversationId: 'action-chat-group', messageId: 'same-text-second' },
  ]));
  expect(refs).toHaveLength(2);
});

for (const width of [360, 390, 430, 1024, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`message task controls ${width}px ${theme} remain usable`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
      await seed(page, { theme });
      const bar = await rightClick(page, 'action-own');
      const iconContract = await bar.evaluate(element => {
        const buttons = [...element.querySelectorAll<HTMLElement>(':scope > .msg-action-button')];
        const bounds = element.getBoundingClientRect();
        const frame = document.querySelector<HTMLElement>('.cw-main')?.getBoundingClientRect();
        const canvas = document.querySelector<HTMLElement>('.cw-message-canvas')?.getBoundingClientRect();
        return {
          buttonCount: buttons.length,
          icons: buttons.every(button => button.querySelector('svg') && !button.querySelector('span') && button.getAttribute('aria-label')),
          targets: buttons.every(button => { const rect = button.getBoundingClientRect(); return rect.width >= 44 && rect.height >= 44; }),
          withinFrame: Boolean(frame && bounds.left >= frame.left + 7 && bounds.right <= frame.right - 7),
          belowHeader: Boolean(canvas && bounds.top >= canvas.top + 7),
          frameBounds: frame ? { left: frame.left, right: frame.right, barLeft: bounds.left, barRight: bounds.right } : null,
          oneRow: Math.max(...buttons.map(button => button.getBoundingClientRect().top)) - Math.min(...buttons.map(button => button.getBoundingClientRect().top)) <= 1,
        };
      });
      expect(iconContract.withinFrame, JSON.stringify(iconContract.frameBounds)).toBe(true);
      expect(iconContract.belowHeader).toBe(true);
      expect({ buttonCount: iconContract.buttonCount, icons: iconContract.icons, targets: iconContract.targets, oneRow: iconContract.oneRow }).toEqual({ buttonCount: 6, icons: true, targets: true, oneRow: true });
      await bar.getByRole('button', { name: '加入待辦' }).click();
      const controls = page.locator('#msg-action-own .message-task-action');
      await expect(controls).toHaveCount(2);
      const geometry = await controls.evaluateAll((nodes) => nodes.map((node) => { const box = node.getBoundingClientRect(); return { width: box.width, height: box.height }; }));
      expect(geometry.every((box) => box.width >= 44 && box.height >= 44)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await controls.first().focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('#msg-action-own .text-bubble-content')).toHaveClass(/is-task-completed/);
      expect(errors.consoleErrors).toEqual([]);
      expect(errors.pageErrors).toEqual([]);
      expect(await page.evaluate(() => Number(sessionStorage.getItem('chat-task-unhandled') || '0'))).toBe(0);
    });
  }
}

test('delete remains inside More and keeps the existing confirmation semantics', async ({ page, browserName }) => {
  const errors = collectErrors(page);
  await seed(page);
  const bar = await rightClick(page, 'action-own');
  await bar.getByRole('button', { name: '更多訊息操作' }).click();
  await page.getByRole('menu', { name: '更多訊息操作' }).getByRole('button', { name: '刪除訊息' }).click();
  const dialog = page.getByRole('dialog', { name: '刪除訊息' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: '刪除', exact: true })).toBeDisabled();
  await page.screenshot({ path: `${EVIDENCE}/F-delete-${browserName}.png`, fullPage: true });
  await dialog.getByLabel('僅為我刪除').check();
  await dialog.getByRole('button', { name: '刪除', exact: true }).click();
  await expect(page.locator('#msg-action-own')).toHaveCount(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('390px long-press keeps six icon actions without overflow', async ({ page, browserName }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, { theme: 'dark' });

  let bar = await longPress(page, 'action-own');
  await expect(bar.locator(':scope > .msg-action-button:visible')).toHaveCount(6);
  await expect(bar.locator(':scope > .msg-action-memory')).toBeVisible();
  const geometry = await bar.evaluate(element => ({
    rect: element.getBoundingClientRect().toJSON(),
    targets: [...element.querySelectorAll<HTMLElement>(':scope > .msg-action-button')]
      .filter(button => button.offsetParent !== null)
      .map(button => ({ width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height })),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  expect(geometry.rect.left).toBeGreaterThanOrEqual(7);
  expect(geometry.rect.right).toBeLessThanOrEqual(383);
  expect(geometry.targets.every(target => target.width >= 44 && target.height >= 44)).toBe(true);
  expect(await bar.locator(':scope > .msg-action-button > span').count()).toBe(0);
  expect(await bar.locator(':scope > .msg-action-button > svg').count()).toBe(6);
  expect(await bar.getByRole('button', { name: '回覆' }).evaluate(button => getComputedStyle(button, '::after').display)).toBe('none');
  expect(geometry.overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${EVIDENCE}/C-mobile-own-${browserName}.png`, fullPage: true });
  await page.keyboard.press('Escape');

  bar = await longPress(page, 'action-rune');
  await page.screenshot({ path: `${EVIDENCE}/D-mobile-rune-${browserName}.png`, fullPage: true });
  await bar.getByRole('button', { name: '更多訊息操作' }).click();
  const more = page.getByRole('menu', { name: '更多訊息操作' });
  await expect(more.getByRole('button', { name: '加入記憶庫' })).toBeVisible();
  await expect(more.getByRole('button', { name: '刪除訊息' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('viewport-edge anchoring avoids neighboring bubbles and stays above the composer', async ({ page, browserName }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, { long: true });
  await page.locator('#msg-action-own').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => {
    const element = document.querySelector<HTMLElement>('#msg-action-own')!;
    return { width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height, offsetTop: element.offsetTop };
  });
  await rightClick(page, 'action-own');
  const geometry = await page.evaluate(() => {
    const element = document.querySelector<HTMLElement>('.msg-action-bar')!;
    const row = document.querySelector<HTMLElement>('#msg-action-own')!;
    const barRect = element.getBoundingClientRect();
    const composerRect = document.querySelector('.chat-composer-shell')?.getBoundingClientRect();
    const overlapCount = [...document.querySelectorAll<HTMLElement>('.message-bubble')]
      .filter(bubble => !row.contains(bubble))
      .filter(bubble => { const rect = bubble.getBoundingClientRect(); return barRect.left < rect.right && barRect.right > rect.left && barRect.top < rect.bottom && barRect.bottom > rect.top; }).length;
    return {
      row: { width: row.getBoundingClientRect().width, height: row.getBoundingClientRect().height, offsetTop: row.offsetTop },
      left: barRect.left, right: barRect.right, top: barRect.top, bottom: barRect.bottom,
      composerTop: composerRect?.top ?? innerHeight, viewportWidth: innerWidth, overlapCount,
    };
  });
  expect({ width: geometry.row.width, height: geometry.row.height }).toEqual({ width: before.width, height: before.height });
  expect(geometry.left).toBeGreaterThanOrEqual(8);
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth - 8);
  expect(geometry.bottom).toBeLessThanOrEqual(geometry.composerTop - 7);
  expect(geometry.overlapCount).toBe(0);
  await page.screenshot({ path: `${EVIDENCE}/G-viewport-edge-${browserName}.png`, fullPage: true });
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`1440 ${theme} theme keeps the action bar readable and keyboard reachable`, async ({ page, browserName }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seed(page, { theme });
    const bar = await rightClick(page, 'action-own');
    await expect(bar.getByRole('button', { name: '回覆' })).toBeFocused();
    await bar.getByRole('button', { name: '回覆' }).hover();
    expect(await bar.getByRole('button', { name: '回覆' }).evaluate(button => getComputedStyle(button, '::after').visibility)).toBe('visible');
    await page.keyboard.press('ArrowRight');
    await expect(bar.getByRole('button', { name: '複製' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(bar.getByRole('button', { name: '更多訊息操作' })).toBeFocused();
    expect(await bar.getByRole('button', { name: '更多訊息操作' }).evaluate(button => getComputedStyle(button, '::after').visibility)).toBe('visible');
    await page.screenshot({ path: `${EVIDENCE}/H-${theme}-${browserName}.png`, fullPage: true });
    await page.keyboard.press('Escape');
    await expect(page.locator('#msg-action-own')).toBeFocused();
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
}

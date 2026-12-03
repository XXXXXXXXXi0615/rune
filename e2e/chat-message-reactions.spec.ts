import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';
const EVIDENCE='/Users/shidaoxiang/Documents/Codex/Rune Chat Reactions Review';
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
      { id: 'action-rune', sender: 'assistant', type: 'text', content: 'Rune 的長訊息動作，用來確認多行內容不會被反應工具列遮住。這段合成文字只存在隔離測試資料中。', time: new Date(now).toISOString(), status: 'sent', controlSource: 'ai' },
      { id: 'action-image', sender: 'assistant', type: 'image', assetId: 'synthetic-missing-image', fileName: '合成圖片.png', fileType: 'image/png', createdAt: new Date(now + 1000).toISOString(), time: new Date(now + 1000).toISOString(), status: 'sent', controlSource: 'ai' },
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



for (const width of [360, 390, 430, 1440]) for (const theme of ['light', 'dark'] as const) {
 test(`${width} ${theme} reactions, persistence, keyboard and existing actions`, async ({page}) => {
  const errors:string[]=[]; page.on('pageerror',e=>errors.push(String(e)));
  await page.clock.install({time:new Date('2026-11-12T10:00:00+08:00')});
  await page.setViewportSize({width,height:900}); await seed(page,{theme});
  const row=page.locator('#msg-action-own'); const trigger=row.getByRole('button',{name:'表情反應',exact:true});
  await trigger.focus(); await page.keyboard.press('Enter');
  const picker=page.getByRole('dialog',{name:'選擇表情反應'}); await expect(picker).toBeVisible();
  await expect(picker.getByRole('button',{name:'讚',exact:true})).toBeFocused();
  const box=await picker.boundingBox(); expect(box!.x).toBeGreaterThanOrEqual(8);expect(box!.x+box!.width).toBeLessThanOrEqual(width-8);
  const composer=await page.locator('.chat-composer-shell').boundingBox();expect(box!.y+box!.height).toBeLessThanOrEqual(composer!.y);
  await picker.getByRole('button',{name:'讚',exact:true}).click();
  await expect(row.getByRole('button',{name:'取消讚反應'})).toBeVisible();
  await expect(trigger).toBeFocused();
  await page.reload();await prepareInteractiveApp(page);
  await expect(row.getByRole('button',{name:'取消讚反應'})).toBeVisible();
  await trigger.click();await picker.getByRole('button',{name:'更多表情',exact:true}).click();
  await expect(picker.getByRole('button',{name:'月亮',exact:true})).toBeVisible();
  await picker.getByRole('button',{name:'月亮',exact:true}).click();
  await expect(row.getByRole('button',{name:'取消月亮反應'})).toBeVisible();
  await row.getByRole('button',{name:'取消讚反應'}).click();await expect(row.getByRole('button',{name:'取消讚反應'})).toHaveCount(0);
  await trigger.click();await page.keyboard.press('Escape');await expect(picker).toHaveCount(0);await expect(trigger).toBeFocused();
  await trigger.click();await page.mouse.click(2,2);await expect(picker).toHaveCount(0);
  await row.getByRole('button',{name:'回覆訊息',exact:true}).click();await expect(page.locator('.reply-bar')).toContainText('自己的訊息動作');
  await page.getByRole('button',{name:'取消回覆',exact:true}).focus();await page.keyboard.press('Enter');
  await row.getByRole('button',{name:'訊息更多操作',exact:true}).click();await expect(page.getByRole('menu',{name:'訊息操作',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#msg-action-rune').getByRole('button',{name:'表情反應',exact:true}).click();
  await picker.getByRole('button',{name:'愛心',exact:true}).click();
  await expect(page.locator('#msg-action-rune').getByRole('button',{name:'取消愛心反應'})).toBeVisible();
  await page.locator('#msg-action-image').getByRole('button',{name:'表情反應',exact:true}).click();
  await picker.getByRole('button',{name:'慶祝',exact:true}).click();
  await expect(page.locator('#msg-action-image').getByRole('button',{name:'取消慶祝反應'})).toBeVisible();
  const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('lunartide_data')!).state);
  expect(data.conversations.find((c:{id:string})=>c.id==='action-chat').messages).toHaveLength(3);
  expect(errors).toEqual([]);
 });
}

for (const width of [390, 1440]) for (const theme of ['light', 'dark'] as const) {
 test(`visual ${width} ${theme}`, async ({page,browserName}) => {
  await page.setViewportSize({width,height:900}); await seed(page,{theme});
  await page.locator('#msg-action-own').getByRole('button',{name:'表情反應',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'選擇表情反應'})).toBeVisible();
  await page.screenshot({path:`${EVIDENCE}/after-${width}-${theme}-${browserName}.png`});
 });
}

test('reduced motion keeps controls usable without reaction transitions', async ({page}) => {
 await page.emulateMedia({reducedMotion:'reduce'}); await seed(page);
 const trigger=page.locator('#msg-action-own').getByRole('button',{name:'表情反應',exact:true});
 await trigger.click();
 const choice=page.getByRole('dialog',{name:'選擇表情反應'}).getByRole('button',{name:'大笑',exact:true});
 await expect(choice).toHaveCSS('transition-duration','0s'); await choice.click();
 await expect(page.locator('#msg-action-own').getByRole('button',{name:'取消大笑反應'})).toBeVisible();
});

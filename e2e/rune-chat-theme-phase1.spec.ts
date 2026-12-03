import { expect, test, type Page } from '@playwright/test';

const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const collected: string[] = []; errors.set(page, collected);
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // External-font route aborts surface as ERR_FAILED; environmental noise.
    if (/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) return;
    collected.push(`console.error:${message.text()}`);
  });
  page.on('pageerror', (error) => collected.push(`pageerror:${error.message}`));
  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason));
    if (sessionStorage.getItem('chat-theme-phase1-seeded')) return;
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme: 'light', language: 'zh-TW', profile: { displayName: 'Theme QA', avatarInitial: 'T', avatarColor: 'user' }, partner: { name: 'LUNARIS' }, conversations: [{ id: 'theme', title: 'Theme QA', messages: [], createdAt: now, updatedAt: now }], activeConversationId: 'theme', messages: [], chatContacts: [], providers: [], aiRoles: {}, mcpConnections: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [
      { id: 'coral', type: 'color', title: 'Coral Moon', value: '#CC785C', tags: ['warm'], favorite: true, createdAt: 1, updatedAt: 1 },
      { id: 'tide', type: 'color', title: 'Tide', value: '#5DB8A6', tags: ['cool'], favorite: false, createdAt: 2, updatedAt: 2 },
      { id: 'ink', type: 'color', title: 'Ink', value: '#171515', tags: ['dark'], favorite: false, createdAt: 3, updatedAt: 3 },
      { id: 'cream', type: 'color', title: 'Cream', value: '#FAF9F5', tags: ['light'], favorite: false, createdAt: 4, updatedAt: 4 },
      { id: 'palette', type: 'palette', title: 'Moon Tide', value: 'Moon Tide', tags: ['chat'], favorite: false, colorIds: ['cream','coral','tide','ink'], createdAt: 5, updatedAt: 5 },
    ] }, version: 1 }));
    localStorage.removeItem('lunartide-chat-theme-v1');
    sessionStorage.setItem('chat-theme-phase1-seeded', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true'); localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

async function openStudio(page: Page, viewport = { width: 1440, height: 900 }) {
  // Block external Google Fonts so dev HMR does not stall / skew layout in
  // network-restricted or font-latency environments.
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await page.setViewportSize(viewport);
  await page.goto('/chat/theme');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: 'Chat Theme Studio' }).click();
  await expect(page.getByRole('dialog', { name: 'Chat Theme Studio' })).toBeVisible();
}

test('solid, Stash copy, independent bubbles, contrast and source deletion persistence', async ({ page }) => {
  await openStudio(page);
  const studio = page.getByRole('dialog', { name: 'Chat Theme Studio' });
  await studio.getByLabel('My Bubble Color HEX').fill('#123456');
  await studio.getByLabel('My Bubble Background Alpha').fill('0.45');
  await studio.getByRole('button', { name: 'Choose from Rune Stash' }).first().click();
  await page.getByLabel('Search Rune Stash').fill('warm');
  await page.getByRole('button', { name: /Coral Moon/ }).click();
  await studio.getByRole('button', { name: 'Agent Bubble' }).click();
  await studio.getByRole('button', { name: 'More appearance' }).click();
  await studio.getByLabel('Agent Bubble Color HEX').fill('#ABCDEF');
  await studio.getByLabel('Agent Bubble Text Color HEX').fill('#ABCDEF');
  await expect(studio.getByText('Low Contrast')).toBeVisible();
  await studio.getByRole('button', { name: 'Auto Contrast' }).click();
  await expect(studio.getByText('Good')).toBeVisible();
  await studio.getByRole('button', { name: 'Saved Themes' }).click();
  page.once('dialog', (dialog) => dialog.accept('Moon Custom'));
  await studio.getByRole('button', { name: 'Save current theme' }).click();
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-chat-theme-v1') || '{}'));
  expect(before.state.currentTheme.myBubble.fill.color).toBe('#CC785C');
  await page.evaluate(() => { const raw=JSON.parse(localStorage.getItem('lunartide-rune-stash-v1')||'{}'); raw.state.items=raw.state.items.filter((item:{id:string})=>item.id!=='coral'); localStorage.setItem('lunartide-rune-stash-v1',JSON.stringify(raw)); });
  await page.reload();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-chat-theme-v1') || '{}'));
  expect(after.state.currentTheme.myBubble.fill.color).toBe('#CC785C');
});

test('gradient and glass controls update real MessageBubble preview', async ({ page }) => {
  await openStudio(page);
  const studio = page.getByRole('dialog', { name: 'Chat Theme Studio' });
  await studio.getByRole('button', { name: 'GRADIENT' }).click();
  await studio.getByRole('button', { name: 'More appearance' }).click();
  await studio.getByLabel('My Bubble Angle').fill('220');
  await studio.getByLabel('My Bubble Stop A').fill('12');
  await studio.getByLabel('My Bubble Stop B').fill('88');
  await studio.getByRole('button', { name: 'Agent Bubble' }).click();
  await studio.getByRole('button', { name: 'GLASS' }).click();
  await studio.getByRole('button', { name: 'More appearance' }).click();
  await studio.getByLabel('Agent Bubble Backdrop Blur').fill('24');
  await studio.getByLabel('Agent Bubble Saturation').fill('1.2');
  // React commits the theme patch asynchronously; poll until the preview
  // reflects the applied vars instead of reading an intermediate frame
  // (WebKit can lag one paint behind the final fill).
  const meBubble = studio.locator('.cts-preview .message-row.me .message-bubble').first();
  const friendBubble = studio.locator('.cts-preview .message-row.friend .message-bubble').first();
  await expect.poll(async () => meBubble.evaluate((node) => getComputedStyle(node).backgroundImage)).toContain('linear-gradient');
  await expect.poll(async () => friendBubble.evaluate((node) => getComputedStyle(node).backdropFilter)).toContain('24px');
  const geometry = await studio.locator('.cts-preview').evaluate((preview) => ({ bubbles: preview.querySelectorAll('.message-bubble').length }));
  expect(geometry.bubbles).toBe(4);
});

test('palette mapping applies only after confirmation', async ({ page }) => {
  await openStudio(page);
  const studio = page.getByRole('dialog', { name: 'Chat Theme Studio' });
  const before = await page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1'));
  await studio.getByRole('button', { name: 'Choose from Rune Stash' }).first().click();
  await page.getByRole('button', { name: 'Moon Tide' }).click();
  await expect(page.getByRole('dialog', { name: 'Palette mapping' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1'))).toBe(before);
  await page.getByRole('dialog', { name: 'Palette mapping' }).getByRole('button', { name: 'Apply' }).click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-chat-theme-v1') || '{}'));
  expect(stored.state.currentTheme.myBubble.fill.kind).toBe('gradient');
});

test('saved theme switch duplicate rename delete and Rune Default reset', async ({ page }) => {
  await openStudio(page);
  const studio = page.getByRole('dialog', { name: 'Chat Theme Studio' });
  await studio.getByLabel('My Bubble Color HEX').fill('#445566');
  await studio.getByRole('button', { name: 'Saved Themes' }).click();
  page.once('dialog', (dialog) => dialog.accept('First'));
  await studio.getByRole('button', { name: 'Save current theme' }).click();
  await studio.getByRole('button', { name: 'Duplicate' }).click();
  const copy = studio.locator('.cts-saved article').filter({ hasText: 'First Copy' });
  page.once('dialog', (dialog) => dialog.accept('Renamed'));
  await copy.getByRole('button', { name: 'Rename' }).click();
  const renamed = studio.locator('.cts-saved article').filter({ has: page.getByText('Renamed', { exact: true }) });
  await renamed.getByRole('button', { name: 'Set Active' }).click();
  await renamed.getByRole('button', { name: 'Delete' }).click();
  await studio.getByRole('button', { name: 'Reset to Rune Default' }).click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-chat-theme-v1') || '{}'));
  expect(stored.state.currentTheme.name).toBe('Rune Default');
});

test('theme edits preserve chat records and blocking Studio preserves Pet position', async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/chat/theme');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  const pet = page.locator('.companion-pet');
  await expect(pet).toBeVisible();
  const before = await page.evaluate(() => {
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
    const companion = JSON.parse(localStorage.getItem('lunartide-companion-pet-v1') || '{}').state?.preferences;
    return { conversations: app.conversations, messages: app.messages, position: companion?.position };
  });
  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: 'Chat Theme Studio' }).click();
  const studio = page.getByRole('dialog', { name: 'Chat Theme Studio' });
  await expect(studio).toBeVisible();
  await expect(pet).toHaveCount(0);
  await studio.getByLabel('My Bubble Color HEX').fill('#334455');
  await studio.getByRole('button', { name: '關閉' }).click();
  await expect(pet).toBeVisible();
  const after = await page.evaluate(() => {
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
    const companion = JSON.parse(localStorage.getItem('lunartide-companion-pet-v1') || '{}').state?.preferences;
    return { conversations: app.conversations, messages: app.messages, position: companion?.position };
  });
  expect(after).toEqual(before);
});

test('390, 430 and desktop stay overflow safe in light and dark', async ({ page }, testInfo) => {
  for (const theme of ['light','dark']) for (const viewport of [{width:390,height:844},{width:430,height:844},{width:1440,height:900}]) {
    await openStudio(page, viewport);
    await page.evaluate((mode) => document.documentElement.setAttribute('data-theme', mode), theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const studio = page.getByRole('dialog', { name: 'Chat Theme Studio' });
    const overlap = await studio.evaluate((node) => { const preview=node.querySelector('.cts-preview')!.getBoundingClientRect(); const controls=node.querySelector('.cts-controls')!.getBoundingClientRect(); return preview.left < controls.right && preview.right > controls.left && preview.top < controls.bottom && preview.bottom > controls.top && innerWidth >= 768; });
    expect(overlap).toBe(false);
    await page.screenshot({ path: `artifacts/chat-theme-${theme}-${viewport.width}-${testInfo.project.name}.png`, fullPage: false });
    await studio.getByRole('button', { name: '關閉' }).click();
  }
});

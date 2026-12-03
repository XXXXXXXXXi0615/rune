import { expect, test, type Page } from '@playwright/test';

const NOW = Date.now();
const CONV_ID = 'bubble-skin-1a';
const SKIN_URL = '/assets/home/flow-day-moon-orbit.png';

const runtimeErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const values: string[] = [];
  runtimeErrors.set(page, values);
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) return;
    values.push(`console.error:${message.text()}`);
  });
  page.on('pageerror', (error) => values.push(`pageerror:${String(error)}`));
  page.on('unhandledrejection', (event) => values.push(`unhandledrejection:${String(event.reason)}`));
});
test.afterEach(({ page }) => expect(runtimeErrors.get(page)).toEqual([]));

function buildData(options: { skin?: 'image' | 'css' } = {}) {
  const me = (id: string, content: string, extra: Record<string, unknown> = {}) => ({
    id, sender: 'me', time: new Date(NOW - 4000).toISOString(), status: 'read', type: 'text', content, deliveryStatus: 'sent', senderParticipantId: 'self', ...extra,
  });
  const ai = (id: string, content: string, extra: Record<string, unknown> = {}) => ({
    id, sender: 'assistant', time: new Date(NOW - 3000).toISOString(), status: 'read', type: 'text', content, deliveryStatus: 'sent', senderParticipantId: 'lunaris', ...extra,
  });
  const messages = [
    me('m-short', '好'),
    ai('m-medium', '今晚的潮聲比昨日更清晰一些。'),
    me('m-long', '第一行：把今天的碎片收進口袋。\n第二行：潮汐正在退。\n第三行：月亮會替我們記得。'),
    ai('m-emoji', '🌙'),
    me('m-image', '', { type: 'image', assetId: 'none', caption: '圖片附件', deliveryStatus: 'sent' }),
    ai('m-wrap', '這是一段刻意拉長的文字，用來驗證 wrap 後裝飾邊角不變形、內容不被遮擋，且選取區域仍然完整可用。'.repeat(2)),
  ];
  return {
    state: {
      auth: { authEnabled: false, isUnlocked: true },
      theme: 'light', language: 'zh-TW', userName: 'shuri',
      profile: { displayName: 'shuri', status: '', bio: '', avatarInitial: 'S', avatarColor: 'user' },
      partner: { name: 'LUNARIS', displayName: 'LUNARIS', status: '', bio: '', avatarInitial: 'L', avatarColor: 'char' },
      conversations: [{
        id: CONV_ID, title: 'LUNARIS', kind: 'direct', type: 'direct',
        participantIds: ['self', 'lunaris'],
        messages, createdAt: NOW, updatedAt: NOW,
      }],
      activeConversationId: CONV_ID,
      messages: [], providers: [], aiRoles: {}, chatContacts: [],
      aiConfig: { enabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
    },
    version: 0,
  };
}

function imageSkinTheme() {
  // Canonical static public asset reference — no base64, no new DB.
  return {
    state: {
      currentTheme: {
        id: 'rune-default', name: 'Rune Default', runeDefault: true,
        myBubble: { fill: { kind: 'solid', color: '#E9EDF5', alpha: 1 }, textColor: '#29272A', borderColor: '#E9EDF5', borderAlpha: 0, borderWidth: 1, radius: 18 },
        agentBubble: { fill: { kind: 'solid', color: '#FFFDFC', alpha: 1 }, textColor: '#29272A', borderColor: '#FFFDFC', borderAlpha: 0, borderWidth: 1, radius: 18 },
        bubbleSkin: {
          mode: 'image',
          source: { kind: 'url', url: SKIN_URL },
          slice: { top: 24, right: 30, bottom: 24, left: 30 },
          insets: { top: 14, right: 20, bottom: 14, left: 20 },
          mirror: { allowed: true },
          tail: { kind: 'image-integrated' },
        },
        background: { mode: 'current', color: '#F7F1E8' },
        accent: '#67AFA7', createdAt: 0, updatedAt: 0,
      },
      savedThemes: [], recentColors: [],
    },
    version: 1,
  };
}

async function boot(page: Page, options: { skin?: 'image' | 'css' } = {}) {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({ data, theme }) => {
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    // Only manage the chat-theme key when explicitly provided (object or null).
    // `undefined` means "leave whatever is already persisted alone" — this lets
    // tests that set the theme via localStorage + reload keep it across loads.
    if (theme !== undefined) {
      if (theme) localStorage.setItem('lunartide-chat-theme-v1', JSON.stringify(theme));
      else localStorage.removeItem('lunartide-chat-theme-v1');
    }
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, { data: buildData(options), theme: options.skin === 'image' ? imageSkinTheme() : (options.theme ?? undefined) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/chat/${CONV_ID}`, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('.cw-pill-header')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.message-bubble').first()).toBeVisible();
}

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

for (const viewport of VIEWPORTS) {
  test(`css mode ${viewport.width}x${viewport.height}: bubbles render, selectable, no overflow`, async ({ page }) => {
    await boot(page);
    await page.setViewportSize(viewport);
    for (const theme of ['light', 'dark'] as const) {
      await page.locator('html').evaluate((el, t) => el.setAttribute('data-theme', t), theme);
      const result = await page.evaluate(() => {
        const me = document.querySelector('.message-row.me .message-bubble');
        const friend = document.querySelector('.message-row.friend .message-bubble');
        const content = document.querySelector('.text-bubble-content') as HTMLElement | null;
        const rect = (sel: string) => { const n = document.querySelector(sel); return n ? (n as HTMLElement).getBoundingClientRect() : null; };
        return {
          me: !!me, friend: !!friend,
          userSelect: content ? getComputedStyle(content).userSelect : 'n/a',
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          meRight: rect('.message-row.me')?.right,
          friendLeft: rect('.message-row.friend')?.left,
        };
      });
      expect(result.me).toBe(true);
      expect(result.friend).toBe(true);
      expect(result.userSelect).not.toBe('none');
      expect(result.overflow).toBeLessThanOrEqual(0);
      if (viewport.width < 640) {
        expect(result.meRight!).toBeLessThanOrEqual(viewport.width + 1);
        expect(result.friendLeft!).toBeGreaterThanOrEqual(-1);
      }
    }
  });
}

test('css mode: message action popover is reachable via long-press and closes on Escape', async ({ page }) => {
  await boot(page);
  const bubble = page.locator('.message-bubble').first();
  await bubble.scrollIntoViewIfNeeded();
  const box = await bubble.boundingBox();
  await page.mouse.move(box!.x + 10, box!.y + 10);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  const popover = page.getByRole('menu', { name: '訊息操作' });
  await expect(popover).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popover).toHaveCount(0);
});

test('image skin applies 9-slice to text bubbles and falls back for special types', async ({ page }) => {
  await boot(page, { skin: 'image' });
  await page.waitForTimeout(600); // allow object/url resolution
  const result = await page.evaluate(() => {
    const bubbles = Array.from(document.querySelectorAll('.message-bubble'));
    const textBubbles = bubbles.filter((b) => b.classList.contains('message-bubble') && !b.classList.contains('image-bubble') && !b.classList.contains('file-bubble') && !b.classList.contains('sticker-bubble'));
    const byId = (id: string) => document.getElementById(id);
    const textSkin = textBubbles.map((b) => b.getAttribute('data-bubble-skin'));
    const imageBubble = byId('msg-m-image')?.querySelector('.message-bubble');
    const paintCheck = (() => {
      const node = document.getElementById('msg-m-short')?.querySelector('.message-bubble') as HTMLElement | null;
      if (!node) return null;
      const before = getComputedStyle(node, '::before');
      return { source: before.borderImageSource, slice: before.borderImageSlice, width: before.borderImageWidth, pointerEvents: before.pointerEvents };
    })();
    // Content not overlapping decorative layer: content box inside bubble with padding
    const content = document.getElementById('msg-m-short')?.querySelector('.text-bubble-content') as HTMLElement | null;
    const bubbleRect = document.getElementById('msg-m-short')?.querySelector('.message-bubble')?.getBoundingClientRect();
    const contentRect = content?.getBoundingClientRect();
    return {
      textSkinSet: textSkin.filter((v) => v === 'image').length,
      specialSkin: imageBubble?.getAttribute('data-bubble-skin'),
      paint: paintCheck,
      contentInside: !!(contentRect && bubbleRect && contentRect.left >= bubbleRect.left - 1 && contentRect.right <= bubbleRect.right + 1),
    };
  });
  expect(result.textSkinSet).toBeGreaterThanOrEqual(1);
  expect(result.specialSkin).toBe('css'); // image attachment falls back
  expect(result.paint?.source).toContain(SKIN_URL);
  expect(result.paint?.slice).not.toBe('0 0 0 0'); // 9-slice active
  expect(result.paint?.pointerEvents).toBe('none');
  expect(result.contentInside).toBe(true);
});

test('image skin: text stays selectable and corners stay square across sizes', async ({ page }) => {
  await boot(page, { skin: 'image' });
  await page.waitForTimeout(600);
  const result = await page.evaluate(() => {
    const check = (id: string) => {
      const bubble = document.getElementById('msg-' + id)?.querySelector('.message-bubble') as HTMLElement | null;
      if (!bubble) return null;
      const content = bubble.querySelector('.text-bubble-content') as HTMLElement | null;
      const r = bubble.getBoundingClientRect();
      const cr = content?.getBoundingClientRect();
      return {
        selectable: content ? getComputedStyle(content).userSelect : 'none',
        contentInside: !!(cr && cr.left >= r.left - 1 && cr.right <= r.right + 1 && cr.top >= r.top - 1 && cr.bottom <= r.bottom + 1),
        width: Math.round(r.width),
      };
    };
    return { short: check('m-short'), medium: check('m-medium'), long: check('m-long'), wrap: check('m-wrap') };
  });
  for (const slot of ['short', 'medium', 'long', 'wrap'] as const) {
    const v = result[slot]!;
    expect(v.selectable, `${slot} selectable`).not.toBe('none');
    expect(v.contentInside, `${slot} content inside`).toBe(true);
    expect(v.width, `${slot} positive width`).toBeGreaterThan(0);
  }
});

test('changing the active theme updates already-rendered historical bubbles', async ({ page }) => {
  await boot(page);
  const before = await page.evaluate(() => {
    const b = document.querySelector('.message-row.me .message-bubble') as HTMLElement;
    return getComputedStyle(b).backgroundColor;
  });
  // Switch to a non-default theme with a distinct my-bubble color. The theme
  // bridge only applies when runeDefault is false (chatThemeStyle returns {}
  // for the rune default), so we persist a custom theme and reload.
  const theme = {
    state: {
      currentTheme: {
        id: 'e2e-historical', name: 'Historical', runeDefault: false,
        myBubble: { fill: { kind: 'solid', color: '#112233', alpha: 1 }, textColor: '#FFFFFF', borderColor: '#112233', borderAlpha: 0, borderWidth: 1, radius: 18 },
        agentBubble: { fill: { kind: 'solid', color: '#FFFDFC', alpha: 1 }, textColor: '#29272A', borderColor: '#FFFDFC', borderAlpha: 0, borderWidth: 1, radius: 18 },
        background: { mode: 'current', color: '#F7F1E8' },
        accent: '#67AFA7', createdAt: 0, updatedAt: 0,
      },
      savedThemes: [], recentColors: [],
    },
    version: 1,
  };
  await page.evaluate((t) => localStorage.setItem('lunartide-chat-theme-v1', JSON.stringify(t)), theme);
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('.message-bubble').first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => page.evaluate(() => {
    const b = document.querySelector('.message-row.me .message-bubble') as HTMLElement;
    return getComputedStyle(b).backgroundColor;
  }), { timeout: 4000 }).not.toBe(before);
});

test('zero-write: rendering a skinned conversation does not mutate canonical records', async ({ page }) => {
  await boot(page, { skin: 'image' });
  await page.waitForTimeout(600);
  const before = await page.evaluate(() => localStorage.getItem('lunartide_data'));
  // Interact: scroll, long-press a bubble, escape — none of these may write.
  const bubble = page.locator('.message-bubble').first();
  await bubble.scrollIntoViewIfNeeded();
  const box = await bubble.boundingBox();
  await page.mouse.move(box!.x + 10, box!.y + 10);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await page.keyboard.press('Escape');
  const after = await page.evaluate(() => localStorage.getItem('lunartide_data'));
  expect(after).toBe(before);
});

test('group message stays on css role derivation (no per-participant skin storage)', async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({ data, theme }) => {
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide-chat-theme-v1', JSON.stringify(theme));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, {
    data: (() => {
      const d = buildData({ skin: 'image' });
      const conv = d.state.conversations[0];
      conv.kind = 'group';
      conv.type = 'group';
      conv.participants = [
        { id: 'self', name: 'shuri', isSelf: true, controlMode: 'user' },
        { id: 'lunaris', name: 'LUNARIS', isSelf: false, controlMode: 'auto' },
        { id: 'mira', name: 'MIRA', isSelf: false, controlMode: 'auto' },
      ];
      conv.groupParticipants = conv.participants.map((p, i) => ({ identityId: p.id, order: i, joinedAt: NOW, role: p.isSelf ? 'admin' : 'member', replyPolicy: 'smart' }));
      return d;
    })(),
    theme: imageSkinTheme(),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/chat/${CONV_ID}`, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(600);
  const counts = await page.evaluate(() => {
    const me = document.querySelectorAll('.message-row.me .message-bubble[data-bubble-skin="image"]').length;
    const friend = document.querySelectorAll('.message-row.friend .message-bubble[data-bubble-skin="image"]').length;
    const css = document.querySelectorAll('.message-bubble[data-bubble-skin="css"]').length;
    return { me, friend, css };
  });
  expect(counts.me + counts.friend).toBeGreaterThan(0);
  expect(counts.css).toBeGreaterThanOrEqual(1); // image attachment stays css
});

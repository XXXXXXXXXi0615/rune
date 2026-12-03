import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

/**
 * Chat Dark Surface Runtime Parity Closure.
 *
 * Automated evidence previously passed while the real runtime still showed a
 * mixed theme in Direct chat: header/composer dark, message stage cream. The
 * audit (computed styles on the live DOM) located the owner:
 *
 *   #chat-view[data-chat-theme-active=true] .cw-message-canvas { background-color: var(--chat-theme-background) }
 *
 * `--chat-theme-background` is a theme-agnostic colour from the Chat Theme
 * Studio (solid-mode presets ship a cream `#F7F1E8`), so dark mode got a cream
 * message viewport with dark-theme foreground text on top of it.
 *
 * Fix: in dark mode the Studio colour may only tint the canonical dark stage.
 *
 * Presentation only: no message runtime, persistence, wallpaper store, composer,
 * companion or group-chat UX change.
 */

const PALETTE = ['#F7F1E8', '#EDF1F7'];
const WALLPAPER_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

type Theme = 'light' | 'dark';

const bubble = (color: string, textColor: string) => ({
  fill: { kind: 'solid', color, alpha: 1 }, textColor, borderColor: color, borderAlpha: 0, borderWidth: 0, radius: 18,
});

/** A Studio theme whose background is a solid (theme-agnostic) colour. */
function studioTheme(background: string | null) {
  return {
    id: 'parity-theme', name: 'Parity Theme', runeDefault: false,
    myBubble: bubble('#E9EDF5', '#29272A'), agentBubble: bubble('#FFFDFC', '#29272A'),
    background: background ? { mode: 'solid', color: background } : { mode: 'current', color: '#F7F1E8' },
    accent: '#67AFA7', createdAt: 0, updatedAt: 0,
  };
}

async function seed(page: Page, opts: { theme: Theme; background?: string | null; wallpaper?: boolean; messages?: number; group?: boolean }) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ theme, background, wallpaper, messages, group, png }) => {
    const now = Date.now();
    const make = (id: string, kind: string, displayName: string) => ({ id, kind, displayName, avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now });
    const members = ['self', 'lunaris', ...Array.from({ length: 6 }, (_, index) => `m${index + 1}`)];
    localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: [make('self', 'user', '我'), make('lunaris', 'ai', 'LUNARIS'), ...Array.from({ length: 6 }, (_, index) => make(`m${index + 1}`, 'ai', `成員 ${index + 1}`))] }, version: 0 }));
    const list = Array.from({ length: messages }, (_, index) => ({
      id: `p${index}`,
      type: 'text',
      sender: index % 2 === 0 ? 'me' : 'assistant',
      senderParticipantId: index % 2 === 0 ? 'self' : 'lunaris',
      senderSnapshot: { identityId: index % 2 === 0 ? 'self' : 'lunaris', displayName: index % 2 === 0 ? '我' : 'LUNARIS', fallbackSeed: 'x', kind: index % 2 === 0 ? 'user' : 'ai' },
      content: `訊息 ${index + 1}`,
      time: new Date(now - (messages - index) * 60000).toISOString(),
      status: 'read',
    }));
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme,
      auth: { authEnabled: true, username: 't', passwordHash: 't', isUnlocked: false },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations: [
        { id: 'parity-direct', kind: 'direct', type: 'direct', title: 'LUNARIS', messages: list, createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'] },
        { id: 'parity-empty', kind: 'direct', type: 'direct', title: 'LUNARIS', messages: [], createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'] },
        { id: 'parity-group', kind: 'group', type: 'group', title: '潮汐議事廳', messages: list, createdAt: now, updatedAt: now,
          participantIds: members,
          participants: members.map((id) => ({ id, name: id, isSelf: id === 'self' })),
          groupParticipants: members.map((identityId, order) => ({ identityId, order, joinedAt: now, role: 'member', replyPolicy: 'mention' })),
          currentSpeakerParticipantId: 'self', replyPolicy: 'mention' },
      ],
      activeConversationId: 'parity-direct', messages: [], userName: 't',
    }, version: 0 }));
    localStorage.setItem('lunartide-chat-theme-v1', JSON.stringify({ state: { currentTheme: {
      id: 'parity-theme', name: 'Parity Theme', runeDefault: false,
      myBubble: { fill: { kind: 'solid', color: '#E9EDF5', alpha: 1 }, textColor: '#29272A', borderColor: '#E9EDF5', borderAlpha: 0, borderWidth: 0, radius: 18 },
      agentBubble: { fill: { kind: 'solid', color: '#FFFDFC', alpha: 1 }, textColor: '#29272A', borderColor: '#FFFDFC', borderAlpha: 0, borderWidth: 0, radius: 18 },
      background: background ? { mode: 'solid', color: background } : { mode: 'current', color: '#F7F1E8' },
      accent: '#67AFA7', createdAt: 0, updatedAt: 0,
    }, savedThemes: [], recentColors: [] }, version: 1 }));
    if (wallpaper) {
      localStorage.setItem('lunartide_chat_bg_v2', JSON.stringify({ state: { settings: { global: { source: 'custom', assetId: 'parity-wall', overlayOpacity: 0.55, blurPx: 0, positionX: 50, positionY: 50, scale: 100, updatedAt: 1 } } }, version: 3 }));
    }
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    const request = indexedDB.open('lunartide-assets', 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('assets')) request.result.createObjectStore('assets', { keyPath: 'id' }); };
    request.onsuccess = () => {
      const bytes = Uint8Array.from(atob(png), (character) => character.charCodeAt(0));
      request.result.transaction('assets', 'readwrite').objectStore('assets').put({ id: 'parity-wall', data: new Blob([bytes], { type: 'image/png' }), fileType: 'image/png', createdAt: new Date().toISOString() });
    };
    if (group) localStorage.setItem('lunartide_last_route', '/chat/parity-group');
  }, { theme: opts.theme, background: opts.background ?? null, wallpaper: opts.wallpaper ?? false, messages: opts.messages ?? 0, group: opts.group ?? false, png: WALLPAPER_PNG });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function openChat(page: Page, route: string) {
  await page.route('**://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto(`/chat/${route}`);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
  await expect(page.locator('.cw-pill-header')).toBeVisible();
  await page.waitForTimeout(220);
}

function parse(value: string): [number, number, number, number] {
  const modern = value.match(/color\(srgb\s+([^)]+)\)/);
  if (modern) {
    const parts = modern[1].split(/[\s/]+/).filter(Boolean).map(Number);
    return [(parts[0] ?? 0) * 255, (parts[1] ?? 0) * 255, (parts[2] ?? 0) * 255, parts[3] ?? 1];
  }
  const match = value.match(/rgba?\(([^)]+)\)/);
  if (!match) return [0, 0, 0, 0];
  const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
}

/** Contrast of a translucent colour composited over a given background. */
function contrastOver(foreground: string, background: string): number {
  const luminance = (rgb: number[]) => {
    const channel = (value: number) => {
      const scaled = value / 255;
      return scaled <= 0.03928 ? scaled / 12.92 : Math.pow((scaled + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  };
  const fg = parse(foreground);
  const bg = parse(background);
  const composited = fg[3] >= 1 ? fg : [
    fg[0] * fg[3] + bg[0] * (1 - fg[3]),
    fg[1] * fg[3] + bg[1] * (1 - fg[3]),
    fg[2] * fg[3] + bg[2] * (1 - fg[3]),
    1,
  ];
  const a = luminance(composited) + 0.05;
  const b = luminance(bg) + 0.05;
  return Math.max(a, b) / Math.min(a, b);
}

async function snapshot(page: Page) {
  return page.evaluate(() => {
    const read = (selector: string, prop = 'backgroundColor') => {
      const element = document.querySelector(selector) as HTMLElement | null;
      return element ? getComputedStyle(element)[prop as 'backgroundColor'] : 'MISSING';
    };
    const root = getComputedStyle(document.documentElement);
    return {
      themeAttr: document.documentElement.getAttribute('data-theme'),
      canvas: read('.cw-message-canvas'),
      workspace: read('.chat-workspace'),
      list: read('.message-list'),
      empty: read('.chat-empty-state'),
      emptyTitle: read('.chat-empty-greeting-title', 'color'),
      emptyHint: read('.chat-empty-greeting-hint', 'color'),
      header: read('.cw-pill-header'),
      composer: read('.cw-main .tg-composer'),
      own: read('.message-row.me .message-bubble'),
      other: read('.message-row.friend .message-bubble'),
      chatThemeActive: document.querySelector('#chat-view')?.getAttribute('data-chat-theme-active'),
      chatThemeBackground: (document.querySelector('#chat-view') as HTMLElement | null)?.style.getPropertyValue('--chat-theme-background').trim(),
      stageToken: root.getPropertyValue('--chat-stage').trim(),
      elevatedToken: root.getPropertyValue('--chat-stage-elevated').trim(),
      scrimToken: root.getPropertyValue('--chat-background-scrim').trim(),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

function expectDarkStage(probe: Awaited<ReturnType<typeof snapshot>>, label: string) {
  const [r, g, b, a] = parse(probe.canvas);
  expect(a, `${label} canvas must be painted`).toBeGreaterThan(0.3);
  for (const [name, value] of [['r', r], ['g', g], ['b', b]] as const) {
    expect(value, `${label} canvas.${name} must stay dark`).toBeLessThan(110);
  }
  const [hr, hg, hb] = parse(probe.header);
  expect(hr + hg + hb, `${label} header must be dark`).toBeLessThan(200);
  const [cr, cg, cb] = parse(probe.composer);
  expect(cr + cg + cb, `${label} composer must be dark`).toBeLessThan(200);
}

test.describe('Chat Dark Runtime Parity Closure', () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
    test(`direct dark stage at ${viewport.width}x${viewport.height}: empty / messages / wallpaper`, async ({ page, browserName }) => {
      const runtime = monitor(page);
      await page.setViewportSize(viewport);

      // A. empty direct with a solid (theme-agnostic) Studio background
      await seed(page, { theme: 'dark', background: PALETTE[0] });
      await openChat(page, 'parity-empty');
      let probe = await snapshot(page);
      expect(probe.chatThemeActive).toBe('true');
      expect(probe.chatThemeBackground).toBe(PALETTE[0]);
      expectDarkStage(probe, `direct empty ${viewport.width}`);
      // C. readable empty state on the dark stage
      expect(contrastOver(probe.emptyTitle, probe.canvas)).toBeGreaterThanOrEqual(4.5);
      expect(contrastOver(probe.emptyHint, probe.canvas)).toBeGreaterThanOrEqual(3);
      if (viewport.width === 1440) {
        // 8. manual-parity evidence: header → stage → composer, no light rectangle.
        await page.screenshot({ path: 'docs/reports/evidence/chat-dark-runtime-parity/direct-empty-dark-1440.png' });
      }

      // B. direct with messages
      await seed(page, { theme: 'dark', background: PALETTE[1], messages: 14 });
      await openChat(page, 'parity-direct');
      probe = await snapshot(page);
      expectDarkStage(probe, `direct messages ${viewport.width}`);
      expect(probe.own).not.toBe(probe.other);
      await page.screenshot({ path: `docs/reports/evidence/chat-dark-runtime-parity/direct-messages-dark-${viewport.width}.png` });

      // C. wallpaper (blob-backed ⇒ Chromium-owned coverage)
      if (browserName === 'chromium') {
        await seed(page, { theme: 'dark', background: PALETTE[0], wallpaper: true, messages: 6 });
        await openChat(page, 'parity-direct');
        await expect(page.locator('[data-testid="chat-background-layer"]')).toBeVisible();
        probe = await snapshot(page);
        expectDarkStage(probe, `direct wallpaper ${viewport.width}`);
        const scrim = await page.locator('.chat-background-layer__overlay').evaluate((element) => getComputedStyle(element).backgroundColor);
        expect(contrastOver(scrim, 'rgb(255, 255, 255)')).toBeGreaterThanOrEqual(3);
        // 5. foreground opacity untouched
        const ownOpacity = await page.locator('.message-row.me .message-bubble').first().evaluate((element) => getComputedStyle(element).opacity);
        expect(ownOpacity).toBe('1');
      }

      expect(probe.overflow).toBeLessThanOrEqual(0);
      expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
      expect(runtime.pageErrors).toEqual([]);
    });
  }

  test('B/C. light parity: the Studio background still paints in light, and dark/group regress', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });

    await seed(page, { theme: 'light', background: PALETTE[0] });
    await openChat(page, 'parity-empty');
    const light = await snapshot(page);
    expect(light.themeAttr).toBe('light');
    expect(parse(light.canvas)[0]).toBeCloseTo(247, -1);
    expect(parse(light.canvas)[1]).toBeCloseTo(241, -1);
    expect(parse(light.canvas)[2]).toBeCloseTo(232, -1);

    // Direct and group resolve the exact same contract tokens inside one theme
    // (parity), and both switch with the theme (no second dark palette).
    expect(light.stageToken).toBe('color-mix(in srgb, #f7f1e7 72%, transparent)');
    await seed(page, { theme: 'dark', background: PALETTE[0] });
    await openChat(page, 'parity-empty');
    const directDark = await snapshot(page);
    expectDarkStage(directDark, 'direct dark');

    await seed(page, { theme: 'dark', background: PALETTE[0], messages: 6 });
    await openChat(page, 'parity-group');
    const group = await snapshot(page);
    expectDarkStage(group, 'group dark');
    for (const key of ['stageToken', 'elevatedToken', 'scrimToken'] as const) {
      expect(group[key], `${key} must be shared by direct and group`).toBe(directDark[key]);
    }
    expect(group.stageToken).not.toBe(light.stageToken);
    expect(group.stageToken.length).toBeGreaterThan(0);
    await page.screenshot({ path: 'docs/reports/evidence/chat-dark-runtime-parity/group-messages-dark-390.png' });

    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('F/G. theme switch keeps the conversation mounted and the scroll position', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, { theme: 'light', background: PALETTE[0], messages: 40 });
    await openChat(page, 'parity-direct');

    const before = await page.evaluate(() => {
      const list = document.querySelector('.message-list') as HTMLElement;
      list.scrollTop = 320;
      list.dataset.parityProbe = 'mounted';
      return {
        url: location.pathname,
        conversationId: JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.activeConversationId,
        messageCount: document.querySelectorAll('.message-chunk').length,
        storedMessages: JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'parity-direct').messages.length,
        scrollTop: list.scrollTop,
      };
    });
    expect(before.scrollTop).toBeGreaterThan(0);

    const toggle = page.getByRole('button', { name: /切換至/ }).first();
    await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const dark = await snapshot(page);
    expectDarkStage(dark, 'after switch to dark');

    await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const after = await page.evaluate(() => {
      const list = document.querySelector('.message-list') as HTMLElement;
      const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
      return {
        url: location.pathname,
        conversationId: state.activeConversationId,
        messageCount: document.querySelectorAll('.message-chunk').length,
        storedMessages: state.conversations.find((item: { id: string }) => item.id === 'parity-direct').messages.length,
        scrollTop: list.scrollTop,
        remountProbe: list.dataset.parityProbe || 'LOST',
      };
    });
    expect(after.url).toBe(before.url);
    expect(after.conversationId).toBe(before.conversationId);
    expect(after.messageCount).toBe(before.messageCount);
    expect(after.storedMessages).toBe(before.storedMessages);
    expect(after.remountProbe, 'conversation must not remount').toBe('mounted');
    expect(Math.abs(after.scrollTop - before.scrollTop), 'scroll position preserved').toBeLessThanOrEqual(4);

    await page.screenshot({ path: 'docs/reports/evidence/chat-dark-runtime-parity/direct-messages-dark-390.png' });
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});

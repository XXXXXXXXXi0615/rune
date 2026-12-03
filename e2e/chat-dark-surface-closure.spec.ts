import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

/**
 * Chat Dark Surface Closure.
 *
 * Fixes the dark-theme leak where only the header/composer darkened while the
 * message viewport / empty state kept a light surface — most visibly with a
 * custom wallpaper, whose scrim was a hardcoded warm white.
 *
 * Presentation only: no message runtime, persistence, group logic, sender
 * identity, composer behavior, companion behavior, chat projects or providers.
 */

const MEMBER_NAMES = ['星河', 'AHRI', 'Owl', '阿澈', 'Nova', '小滿', 'Kaede', '凛', 'Milo'];
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 390, height: 500 },
  { width: 1440, height: 900 },
];

async function seed(page: Page, theme: 'light' | 'dark', wallpaper: boolean) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ seededTheme, names, png, wallpaper: withWallpaper }) => {
    const now = Date.now();
    const make = (id: string, kind: string, displayName: string) => ({ id, kind, displayName, avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now });
    const memberIds = ['self', ...names.map((_: string, index: number) => 'm' + (index + 1))];
    localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: [make('self', 'user', '我'), make('lunaris', 'ai', 'LUNARIS'), ...names.map((name: string, index: number) => make('m' + (index + 1), 'ai', name))] }, version: 0 }));
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme: seededTheme,
      auth: { authEnabled: true, username: '測試', passwordHash: 'test', isUnlocked: false },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations: [
        { id: 'empty-direct', kind: 'direct', type: 'direct', title: '空白私聊', messages: [], createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'] },
        { id: 'msg-direct', kind: 'direct', type: 'direct', title: '私聊', messages: [
          { id: 'd1', type: 'text', sender: 'me', senderParticipantId: 'self', senderSnapshot: { identityId: 'self', displayName: '我', fallbackSeed: 'self', kind: 'user' }, content: '我的訊息', time: new Date(now - 60000).toISOString(), status: 'read' },
          { id: 'd2', type: 'text', sender: 'assistant', senderParticipantId: 'lunaris', senderSnapshot: { identityId: 'lunaris', displayName: 'LUNARIS', fallbackSeed: 'lunaris', kind: 'ai' }, content: '對方的訊息', time: new Date(now - 30000).toISOString(), status: 'read' },
        ], createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'] },
        { id: 'stage-group', kind: 'group', type: 'group', title: '潮汐議事廳', customTitle: '潮汐議事廳', messages: [
          { id: 'g1', type: 'text', sender: 'me', senderParticipantId: 'self', senderSnapshot: { identityId: 'self', displayName: '我', fallbackSeed: 'self', kind: 'user' }, content: '群內我的訊息', time: new Date(now - 60000).toISOString(), status: 'read' },
          { id: 'g2', type: 'text', sender: 'assistant', senderParticipantId: 'm1', senderSnapshot: { identityId: 'm1', displayName: '星河', fallbackSeed: 'm1', kind: 'ai' }, content: '群內對方訊息', time: new Date(now - 30000).toISOString(), status: 'read' },
        ], createdAt: now, updatedAt: now, participantIds: memberIds,
          participants: memberIds.map((id: string) => ({ id, name: id, isSelf: id === 'self' })),
          groupParticipants: memberIds.map((identityId: string, order: number) => ({ identityId, order, joinedAt: now, role: 'member', replyPolicy: 'mention' })),
          currentSpeakerParticipantId: 'self', replyPolicy: 'mention' },
      ],
      activeConversationId: 'stage-group', messages: [], userName: '測試',
    }, version: 0 }));
    if (withWallpaper) {
      localStorage.setItem('lunartide_chat_bg_v2', JSON.stringify({ state: { settings: { global: { source: 'custom', assetId: 'stage-wall', overlayOpacity: 0.55, blurPx: 0, positionX: 50, positionY: 50, scale: 100, updatedAt: 1 } } }, version: 3 }));
    }
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    const request = indexedDB.open('lunartide-assets', 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('assets')) request.result.createObjectStore('assets', { keyPath: 'id' }); };
    request.onsuccess = () => {
      const bytes = Uint8Array.from(atob(png), (character) => character.charCodeAt(0));
      const transaction = request.result.transaction('assets', 'readwrite');
      transaction.objectStore('assets').put({ id: 'stage-wall', data: new Blob([bytes], { type: 'image/png' }), fileType: 'image/png', createdAt: new Date().toISOString() });
    };
  }, { seededTheme: theme, names: MEMBER_NAMES, png: PNG, wallpaper });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function openChat(page: Page, route: string) {
  await page.route('**://fonts.googleapis.com/**', (route2) => route2.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto(`/chat/${route}`);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
  await expect(page.locator('.cw-pill-header')).toBeVisible();
}

/** sRGB relative luminance + WCAG contrast, enough for a readability gate. */
function contrast(foreground: string, background: string): number {
  const parse = (value: string): [number, number, number, number] => {
    // Chromium reports color-mix() results in the modern `color(srgb r g b / a)` form.
    const modern = value.match(/color\(srgb\s+([^)]+)\)/);
    if (modern) {
      const parts = modern[1].split(/[\s/]+/).filter(Boolean).map(Number);
      return [(parts[0] ?? 0) * 255, (parts[1] ?? 0) * 255, (parts[2] ?? 0) * 255, parts[3] ?? 1];
    }
    const match = value.match(/rgba?\(([^)]+)\)/);
    if (!match) return [0, 0, 0, 0];
    const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
  };
  const channel = (value: number) => {
    const scaled = value / 255;
    return scaled <= 0.03928 ? scaled / 12.92 : Math.pow((scaled + 0.055) / 1.055, 2.4);
  };
  const luminance = (rgb: [number, number, number, number]) =>
    0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  const blend = (foregroundRgba: [number, number, number, number], backgroundRgba: [number, number, number, number]): [number, number, number, number] => {
    const alpha = foregroundRgba[3];
    return [
      foregroundRgba[0] * alpha + backgroundRgba[0] * (1 - alpha),
      foregroundRgba[1] * alpha + backgroundRgba[1] * (1 - alpha),
      foregroundRgba[2] * alpha + backgroundRgba[2] * (1 - alpha),
      1,
    ];
  };
  const fg = parse(foreground);
  const bg = parse(background);
  const layered = fg[3] >= 1 ? fg : blend(fg, bg);
  const a = luminance(layered) + 0.05;
  const b = luminance(bg) + 0.05;
  return Math.max(a, b) / Math.min(a, b);
}

interface SurfaceProbe {
  workspace: string;
  list: string;
  canvas: string;
  header: string;
  composer: string;
  ownBubble: string;
  otherBubble: string;
  emptyTitle: string;
  emptyHint: string;
  scrim: string;
  scrimInLayer: boolean;
  bubbleFilter: string;
  overflow: number;
}

async function probeSurfaces(page: Page): Promise<SurfaceProbe> {
  return page.evaluate(() => {
    const color = (selector: string, property = 'backgroundColor') => {
      const element = document.querySelector(selector) as HTMLElement | null;
      return element ? getComputedStyle(element)[property as 'backgroundColor'] : 'MISSING';
    };
    const scrim = document.querySelector('.chat-background-layer__overlay') as HTMLElement | null;
    const layer = document.querySelector('.chat-background-layer') as HTMLElement | null;
    const bubble = document.querySelector('.message-row.me .message-bubble') as HTMLElement | null;
    return {
      workspace: color('.chat-workspace'),
      list: color('.message-list'),
      canvas: color('.cw-message-canvas'),
      header: color('.cw-pill-header'),
      composer: color('.cw-main .tg-composer'),
      ownBubble: color('.message-row.me .message-bubble'),
      otherBubble: color('.message-row.friend .message-bubble'),
      emptyTitle: color('.chat-empty-greeting-title', 'color'),
      emptyHint: color('.chat-empty-greeting-hint', 'color'),
      scrim: scrim ? getComputedStyle(scrim).backgroundColor : 'NONE',
      scrimInLayer: Boolean(scrim && layer?.contains(scrim)),
      bubbleFilter: bubble ? getComputedStyle(bubble).filter : 'MISSING',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

/** Parses rgba() and the modern color(srgb …) form Chromium reports for color-mix(). */
function parseColor(value: string): [number, number, number, number] {
  const modern = value.match(/color\(srgb\s+([^)]+)\)/);
  if (modern) {
    const parts = modern[1].split(/[\s/]+/).filter(Boolean).map(Number);
    return [(parts[0] ?? 0) * 255, (parts[1] ?? 0) * 255, (parts[2] ?? 0) * 255, parts[3] ?? 1];
  }
  const match = value.match(/rgba?\(([^)]+)\)/);
  if (!match) return [0, 0, 0, 0];
  const parts = match[1].split(/[\s/]+/).filter(Boolean).map(Number);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
}

/** All channels dark and at least partly opaque — no white/cream/light-paper hole. */
function expectDarkSurface(probe: SurfaceProbe, label: string) {
  for (const key of ['workspace', 'list', 'canvas', 'header', 'composer'] as const) {
    const value = probe[key];
    const [r, g, b, a] = parseColor(value);
    // A transparent layer is fine (the stage below carries the surface); a light
    // paper / white / cream layer is the leak this closure removes.
    const isLightPaper = a > 0.35 && r > 180 && g > 170 && b > 160;
    expect(isLightPaper, `${label} ${key} is a light surface: ${value}`).toBe(false);
  }
}

test.describe('Chat Dark Surface Closure', () => {
  for (const viewport of VIEWPORTS) {
    test(`dark stage holds at ${viewport.width}x${viewport.height} (group / direct / empty)`, async ({ page }) => {
      const runtime = monitor(page);
      await seed(page, 'dark', false);
      for (const route of ['stage-group', 'msg-direct', 'empty-direct']) {
        await openChat(page, route);
        const probe = await probeSurfaces(page);
        expectDarkSurface(probe, `dark ${route} ${viewport.width}`);
        // The stage keeps the same --bg ratio in dark as in light.
        expect(parseColor(probe.workspace)[3]).toBeCloseTo(0.72, 2);

        // B. header → stage → composer share the dark family (no light seam).
        for (const key of ['header', 'composer'] as const) {
          const match = probe[key].match(/rgba?\(([^)]+)\)/);
          const parts = match ? match[1].split(/[,\s/]+/).filter(Boolean).map(Number) : [255, 255, 255, 1];
          expect(parts[0], `${key} must be dark in ${route}`).toBeLessThan(90);
        }

        // C. empty state readability (no text-shadow crutch).
        if (route === 'empty-direct') {
          const titleContrast = contrast(probe.emptyTitle, probe.workspace);
          expect(titleContrast).toBeGreaterThanOrEqual(7);
          const hintContrast = contrast(probe.emptyHint, probe.workspace);
          expect(hintContrast).toBeGreaterThanOrEqual(4.5);
          const shadow = await page.locator('.chat-empty-greeting-title').evaluate((element) => getComputedStyle(element).textShadow);
          expect(shadow).toBe('none');
        }

        // D. own / other bubbles stay distinguishable.
        if (route !== 'empty-direct') {
          expect(probe.ownBubble).not.toBe(probe.otherBubble);
          expect(probe.ownBubble).toMatch(/0\.9|10, 132, 255|#0a84ff|srgb/);
        }

        expect(probe.overflow).toBeLessThanOrEqual(0);
      }
      await page.screenshot({ path: `docs/reports/evidence/chat-dark-surface-closure/dark-${viewport.width}x${viewport.height}.png` });
      expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
      expect(runtime.pageErrors).toEqual([]);
    });
  }

  test('E. wallpaper gets a dark scrim without dimming the content', async ({ page, browserName }) => {
    const runtime = monitor(page);
    test.skip(browserName === 'webkit', 'Playwright WebKit cannot persist Blobs in IndexedDB (project convention)');
    await seed(page, 'dark', true);
    await page.setViewportSize({ width: 390, height: 844 });
    await openChat(page, 'stage-group');
    await expect(page.locator('[data-testid="chat-background-layer"]')).toBeVisible();
    await page.waitForTimeout(400);
    const probe = await probeSurfaces(page);

    // The scrim is now the restrained dark token, driven by the user opacity.
    expect(probe.scrim).toMatch(/0\.047|0\.55/);
    // Blended over the worst-case white wallpaper the scrim must still darken the
    // stage (the previous warm-white veil measured ≈1.06 here).
    const scrimOverWhite = contrast(probe.scrim, 'rgb(255, 255, 255)');
    expect(scrimOverWhite).toBeGreaterThanOrEqual(3);
    expect(scrimOverWhite).toBeLessThan(8);

    // The scrim only lives inside the background layer.
    expect(probe.scrimInLayer).toBe(true);

    // Foreground content is never filtered/dimmed (a bare saturate(1) is fine).
    expect(probe.bubbleFilter).not.toMatch(/brightness|grayscale|invert/);
    const petFilter = await page.locator('.companion-pet img').first().evaluate((element) => getComputedStyle(element).filter);
    expect(petFilter).not.toMatch(/brightness|grayscale|invert/);

    // Readability over the dimmed wallpaper.
    const ownContrast = contrast(probe.ownBubble, probe.workspace);
    expect(ownContrast).toBeGreaterThan(1.4);
    await page.screenshot({ path: 'docs/reports/evidence/chat-dark-surface-closure/dark-wallpaper-390.png' });
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('F. light presentation is restored exactly', async ({ page, browserName }) => {
    const runtime = monitor(page);
    test.skip(browserName === 'webkit', 'Playwright WebKit cannot persist Blobs in IndexedDB (project convention)');
    await seed(page, 'light', true);
    await page.setViewportSize({ width: 390, height: 844 });
    await openChat(page, 'stage-group');
    await expect(page.locator('[data-testid="chat-background-layer"]')).toBeVisible();
    await page.waitForTimeout(400);
    const probe = await probeSurfaces(page);
    // Scrim is the original warm paper veil (channels compared engine-tolerantly).
    const scrim = parseColor(probe.scrim);
    expect(Math.round(scrim[0])).toBe(255);
    expect(Math.round(scrim[1])).toBe(248);
    expect(Math.round(scrim[2])).toBe(244);
    expect(scrim[3]).toBeCloseTo(0.55, 2);
    expect(probe.scrimInLayer).toBe(true);
    // Stage still derives from --bg exactly as before. With a wallpaper active
    // the workspace drops to 40% (pre-existing behavior, untouched here).
    const stage = parseColor(probe.workspace);
    expect(stage[3]).toBeCloseTo(0.4, 2);
    for (const channel of [stage[0], stage[1], stage[2]]) {
      expect(channel, 'light stage must stay light').toBeGreaterThan(180);
    }
    // Bubbles stay distinguishable (the active chat theme owns their exact tint).
    expect(probe.ownBubble).not.toBe(probe.otherBubble);
    const ownRgb = parseColor(probe.ownBubble);
    const otherRgb = parseColor(probe.otherBubble);
    expect(ownRgb[2]).toBeGreaterThan(ownRgb[0]);
    expect(otherRgb[2]).toBeLessThan(ownRgb[2]);
    await page.screenshot({ path: 'docs/reports/evidence/chat-dark-surface-closure/light-wallpaper-390.png' });
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});

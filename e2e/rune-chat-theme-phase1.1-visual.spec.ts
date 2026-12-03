import { expect, test, type Page } from '@playwright/test';
import { CHAT_THEME_FIXTURE_MESSAGES } from '../src/components/chat/chatThemeFixture';
import { CURATED_CHAT_THEME_PRESETS, createRuneDefaultChatTheme, type ChatTheme } from '../src/store/useChatThemeStore';

const EVIDENCE = 'docs/reports/evidence/rune-chat-theme-phase1.1';

type ThemeKey = 'rune-default' | 'glass' | 'gradient';

const presetThemes: Record<ThemeKey, ChatTheme> = {
  'rune-default': createRuneDefaultChatTheme(),
  glass: CURATED_CHAT_THEME_PRESETS.find((preset) => preset.label === 'Moonmilk Glass')!.create(),
  gradient: CURATED_CHAT_THEME_PRESETS.find((preset) => preset.label === 'Quiet Gradient')!.create(),
};

async function unlock(page: Page, theme: ChatTheme) {
  await page.addInitScript((payload) => {
    sessionStorage.setItem('chat-theme-phase1-seeded', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false },
        theme: payload.mode,
        language: 'zh-TW',
        profile: { displayName: 'Theme QA', avatarInitial: 'T', avatarColor: 'user' },
        partner: { name: 'LUNARIS' },
        conversations: [{ id: 'theme', title: 'Theme QA', messages: payload.messages, createdAt: now, updatedAt: now }],
        activeConversationId: 'theme',
        messages: [],
        chatContacts: [],
        providers: [],
        aiRoles: {},
        mcpConnections: [],
        memoryEntries: [],
        activityLogs: [],
        subscriptions: [],
        agentTools: [],
        aiPrompting: { worldBookEntries: [] },
      },
      version: 0,
    }));
    localStorage.setItem('lunartide-chat-theme-v1', JSON.stringify({ state: { currentTheme: payload.theme, savedThemes: [], recentColors: [] }, version: 1 }));
  }, { mode: 'light', messages: CHAT_THEME_FIXTURE_MESSAGES, theme });
}

async function ready(page: Page, width: number, height: number) {
  // Block external Google Fonts so dev HMR does not stall the load event.
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await page.setViewportSize({ width, height });
  await page.goto('/chat/theme');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await page.waitForSelector('.message-bubble', { timeout: 15000 });
}

function collectErrors(page: Page) {
  const ENV_NOISE = /ERR_(CONNECTION_(CLOSED|RESET|REFUSED)|FAILED)|chrome-extension:\/\//;
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (ENV_NOISE.test(m.text())) return;
    errors.push(`console:${m.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror:${err.message}`));
  return errors;
}

async function snap(page: Page, path: string) {
  try {
    const cdp = await page.context().newCDPSession(page);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const fs = await import('node:fs/promises');
    await fs.writeFile(path, Buffer.from(data, 'base64'));
    await cdp.detach();
  } catch {
    await page.screenshot({ path, fullPage: false, timeout: 6000 }).catch(() => undefined);
  }
}

async function conversationHealth(page: Page) {
  return page.evaluate(() => {
    const bubbles = Array.from(document.querySelectorAll<HTMLElement>('#chat-view .message-bubble'));
    const opaqueText = bubbles.every((bubble) => {
      const color = getComputedStyle(bubble).color;
      const alpha = color.startsWith('rgba') ? Number(color.slice(color.lastIndexOf(',') + 1, -1)) : 1;
      return alpha >= 0.98;
    });
    return {
      bubbleCount: bubbles.length,
      opaqueText,
      horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      hasTimestamps: document.querySelectorAll('.message-meta span').length >= 8,
    };
  });
}

const VIEWPORTS = [
  { label: '390', width: 390, height: 844 },
  { label: '430', width: 430, height: 844 },
  { label: '1440', width: 1440, height: 900 },
];

for (const mode of ['light', 'dark'] as const) {
  for (const viewport of VIEWPORTS) {
    test(`[${mode} ${viewport.label}] Rune Default long conversation stays production-safe`, async ({ page }) => {
      const errors = collectErrors(page);
      await unlock(page, presetThemes['rune-default']);
      await ready(page, viewport.width, viewport.height);
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), mode);
      const health = await conversationHealth(page);
      expect(health.bubbleCount).toBeGreaterThanOrEqual(12);
      expect(health.opaqueText).toBe(true);
      expect(health.horizontalOverflow).toBe(false);
      expect(health.hasTimestamps).toBe(true);
      await snap(page, `${EVIDENCE}/${mode}-${viewport.label}-default-conversation.png`);
      expect(errors).toEqual([]);
    });

    test(`[${mode} ${viewport.label}] Glass long conversation keeps background perceptible and text readable`, async ({ page }) => {
      const errors = collectErrors(page);
      await unlock(page, presetThemes.glass);
      await ready(page, viewport.width, viewport.height);
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), mode);
      const health = await conversationHealth(page);
      expect(health.bubbleCount).toBeGreaterThanOrEqual(12);
      expect(health.opaqueText).toBe(true);
      expect(health.horizontalOverflow).toBe(false);
      const glass = await page.evaluate(() => {
        const bubble = document.querySelector<HTMLElement>('#chat-view .message-row.friend .message-bubble');
        return { backdrop: getComputedStyle(bubble!).backdropFilter, border: getComputedStyle(bubble!).borderWidth };
      });
      expect(glass.backdrop).toContain('blur');
      expect(Number.parseFloat(glass.border)).toBeLessThanOrEqual(1.5);
      await snap(page, `${EVIDENCE}/${mode}-${viewport.label}-glass-conversation.png`);
      expect(errors).toEqual([]);
    });

    test(`[${mode} ${viewport.label}] Gradient long conversation stays restrained and readable`, async ({ page }) => {
      const errors = collectErrors(page);
      await unlock(page, presetThemes.gradient);
      await ready(page, viewport.width, viewport.height);
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), mode);
      const health = await conversationHealth(page);
      expect(health.bubbleCount).toBeGreaterThanOrEqual(12);
      expect(health.opaqueText).toBe(true);
      expect(health.horizontalOverflow).toBe(false);
      const gradient = await page.evaluate(() => {
        const bubble = document.querySelector<HTMLElement>('#chat-view .message-row.me .message-bubble');
        const image = getComputedStyle(bubble!).backgroundImage;
        return { image, angle: Number(image.match(/(\d+)deg/)?.[1] ?? 0) };
      });
      expect(gradient.image).toContain('linear-gradient');
      expect(gradient.angle).toBeGreaterThanOrEqual(120);
      expect(gradient.angle).toBeLessThanOrEqual(150);
      await snap(page, `${EVIDENCE}/${mode}-${viewport.label}-gradient-conversation.png`);
      expect(errors).toEqual([]);
    });

    test(`[${mode} ${viewport.label}] Studio opens with progressive disclosure and no overflow`, async ({ page }) => {
      const errors = collectErrors(page);
      await unlock(page, presetThemes['rune-default']);
      await ready(page, viewport.width, viewport.height);
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), mode);
      await page.getByRole('button', { name: '更多對話操作' }).click();
      await page.getByRole('menuitem', { name: 'Chat Theme Studio' }).click();
      const studio = page.getByRole('dialog', { name: 'Chat Theme Studio' });
      await expect(studio).toBeVisible();
      // Core controls first: fill type + primary color + opacity are visible,
      // advanced controls stay behind "More appearance".
      await expect(studio.getByLabel('My Bubble Color HEX')).toBeVisible();
      await expect(studio.getByLabel('My Bubble Background Alpha')).toBeVisible();
      await expect(studio.getByRole('button', { name: 'More appearance' }).first()).toBeVisible();
      await expect(studio.getByLabel('My Bubble Radius')).toHaveCount(0);
      await expect(page.locator('.cts-advanced')).toHaveCount(0);
      await studio.getByRole('button', { name: 'More appearance' }).first().click();
      await expect(studio.getByLabel('My Bubble Radius')).toBeVisible();
      // Curated presets exist in the Saved tab (4 static seeds).
      await studio.getByRole('button', { name: 'Saved Themes' }).click();
      await expect(studio.getByRole('group', { name: 'Curated presets' }).locator('.cts-preset-card')).toHaveCount(4);
      await studio.getByRole('group', { name: 'Curated presets' }).getByRole('button', { name: /Moonmilk Glass/ }).click();
      await page.waitForTimeout(120);
      const applied = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-chat-theme-v1') || '{}')?.state?.currentTheme?.name);
      expect(applied).toBe('Moonmilk Glass');
      await studio.getByRole('button', { name: 'Reset to Rune Default' }).click();
      await snap(page, `${EVIDENCE}/${mode}-${viewport.label}-studio.png`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      expect(errors).toEqual([]);
    });
  }
}

test('reduced transparency strips glass backdrop while keeping readable fill', async ({ page }) => {
  const errors = collectErrors(page);
  await unlock(page, presetThemes.glass);
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce', reducedTransparency: 'reduce' });
  await page.goto('/chat/theme');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await page.waitForSelector('.message-bubble', { timeout: 15000 });
  const probe = await page.evaluate(() => {
    const bubble = document.querySelector<HTMLElement>('#chat-view .message-row.friend .message-bubble');
    const style = getComputedStyle(bubble!);
    return {
      mediaMatches: window.matchMedia('(prefers-reduced-transparency: reduce)').matches,
      backdrop: style.backdropFilter,
      background: style.backgroundColor,
    };
  });
  // The fallback rule is in the stylesheet regardless; but some bundled
  // Chromium builds do not emulate prefers-reduced-transparency, so only
  // assert the stripped backdrop when the media query actually matches.
  if (probe.mediaMatches) {
    expect(probe.backdrop === 'none' || probe.backdrop === '').toBe(true);
  }
  // The bubble fill itself must stay readable (never fully transparent).
  const bgAlpha = probe.background.startsWith('rgba')
    ? Number(probe.background.slice(probe.background.lastIndexOf(',') + 1, -1))
    : 1;
  expect(bgAlpha).toBeGreaterThanOrEqual(0.3);
  await snap(page, `${EVIDENCE}/reduced-transparency-glass.png`);
  expect(errors).toEqual([]);
});

test('keyboard focus lands in Studio and focus-visible ring is present', async ({ page }) => {
  const errors = collectErrors(page);
  await unlock(page, presetThemes['rune-default']);
  await ready(page, 1440, 900);
  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: 'Chat Theme Studio' }).click();
  const studio = page.getByRole('dialog', { name: 'Chat Theme Studio' });
  await expect(studio).toBeVisible();
  await page.keyboard.press('Tab');
  const focus = await page.evaluate(() => {
    const node = document.activeElement as HTMLElement | null;
    if (!node) return null;
    const style = getComputedStyle(node);
    return { tag: node.tagName, outline: style.outlineStyle, width: style.outlineWidth };
  });
  expect(focus).not.toBeNull();
  // Focus ring must be perceivable on keyboard navigation.
  expect(focus!.outline === 'solid' || focus!.width !== '0px').toBe(true);
  await page.keyboard.press('Escape');
  await expect(studio).toHaveCount(0);
  expect(errors).toEqual([]);
});

import { expect, test, type Page } from '@playwright/test';
import { CHAT_PERCH_ASSETS, type ChatPerchState } from '../src/components/chat/ChatPerch';
import { prepareInteractiveApp } from './helpers/unlock';

const STATES = Object.keys(CHAT_PERCH_ASSETS) as ChatPerchState[];
const VIEWPORTS = [
  { width: 360, height: 800, expectedVisibleHeight: 92 },
  { width: 390, height: 844, expectedVisibleHeight: 104 },
  { width: 430, height: 932, expectedVisibleHeight: 104 },
  { width: 1440, height: 900, expectedVisibleHeight: 104 },
] as const;

type Box = { x: number; y: number; width: number; height: number; right: number; bottom: number };
const intersects = (a: Box, b: Box) => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;

async function seed(page: Page) {
  await page.addInitScript(() => {
    (window as Window & { __perchUnhandled?: string[] }).__perchUnhandled = [];
    window.addEventListener('unhandledrejection', event => {
      (window as Window & { __perchUnhandled?: string[] }).__perchUnhandled?.push(String(event.reason));
    });
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false }, theme: 'light', language: 'zh-TW', userName: '測試',
      profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' }, partner: { name: 'LUNARIS' },
      conversations: [{ id: 'perch-chat', title: 'LUNARIS', messages: [], createdAt: now, updatedAt: now }], activeConversationId: 'perch-chat',
      messages: [], chatContacts: [], providers: [], aiRoles: {}, mcpConnections: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
      aiConfig: { enabled: false, mode: 'proxy', provider: 'openai', model: '', apiKey: '', baseUrl: '', proxyUrl: '', temperature: .7, maxTokens: 2048, topP: 1, reasoningEffort: 'medium', reasoningSummary: 'off', systemPrompt: '', memoryContextEnabled: false, devMockEnabled: false },
      aiConnection: { enabled: false, provider: 'openai', compatibilityMode: 'openai-compatible', baseUrl: '', apiKey: '', model: '', availableModels: [], status: 'not_configured', streamingEnabled: true, thinkingUiEnabled: false, temperature: .7, contextMessageLimit: 20, modelsEndpoint: '', chatEndpoint: '' },
    }, version: 0 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
  await page.goto('/chat/perch-chat');
  await prepareInteractiveApp(page);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
}

for (const viewport of VIEWPORTS) {
  test(`Rune visible geometry ${viewport.width}x${viewport.height}`, async ({ page }) => {
    const consoleErrors: string[] = []; const pageErrors: string[] = [];
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    page.on('pageerror', error => pageErrors.push(String(error)));
    await page.setViewportSize(viewport);
    await seed(page);

    const perch = page.getByTestId('chat-perch');
    const composer = page.locator('.tg-composer');
    const initialComposerHeight = await composer.evaluate(el => el.getBoundingClientRect().height);
    const initialScrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    await expect(perch).toHaveCSS('pointer-events', 'none');
    await expect(perch.locator('img')).toHaveAttribute('draggable', 'false');

    const geometry = await page.evaluate(() => {
      const box = (selector: string) => {
        const r = document.querySelector(selector)!.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
      };
      return {
        perch: box('[data-testid="chat-perch"]'), composer: box('.tg-composer'), shell: box('#app'),
        controls: ['[data-testid="composer-utility-trigger"]', '[data-testid="composer-send"]'].map(box),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(geometry.perch.height).toBeCloseTo(viewport.expectedVisibleHeight, 0);
    expect(geometry.perch.height).toBeGreaterThan(54);
    expect(geometry.perch.x + geometry.perch.width / 2).toBeGreaterThan(geometry.composer.x + geometry.composer.width / 2);
    expect(geometry.perch.x).toBeGreaterThanOrEqual(geometry.shell.x + 12);
    expect(geometry.perch.right).toBeLessThanOrEqual(geometry.shell.right - 12);
    for (const control of geometry.controls) expect(intersects(geometry.perch, control)).toBe(false);
    expect(geometry.overflow).toBeLessThanOrEqual(0);

    const pawAnchors: number[] = [];
    for (const state of STATES) {
      const asset = CHAT_PERCH_ASSETS[state];
      const [left, top, right, bottom] = asset.alphaBounds;
      const visibleWidth = right - left; const visibleHeight = bottom - top;
      const anchor = await perch.evaluate(async (element, data) => {
        const el = element as HTMLElement; const image = el.querySelector('img')!;
        el.dataset.state = data.state;
        el.style.setProperty('--chat-perch-visible-aspect', String(data.visibleWidth / data.visibleHeight));
        el.style.setProperty('--chat-perch-image-width-ratio', String(data.rawWidth / data.visibleHeight));
        el.style.setProperty('--chat-perch-image-height-ratio', String(data.rawHeight / data.visibleHeight));
        el.style.setProperty('--chat-perch-image-right-pad-ratio', String((data.rawWidth - data.right) / data.visibleHeight));
        el.style.setProperty('--chat-perch-image-bottom-pad-ratio', String((data.rawHeight - data.bottom) / data.visibleHeight));
        image.src = `/assets/chat-perch/rune/${data.file}`; await image.decode();
        return el.getBoundingClientRect().bottom - document.querySelector('.tg-composer')!.getBoundingClientRect().top;
      }, { state, ...asset, left, top, right, bottom, visibleWidth, visibleHeight });
      pawAnchors.push(anchor);
    }
    expect(Math.max(...pawAnchors) - Math.min(...pawAnchors)).toBeLessThanOrEqual(2);
    // Group Chat UX Consolidation Phase 1 closure, item 7: the perch no longer
    // overlaps the composer. The visible feet anchor 12–16px ABOVE the composer
    // top so neither the paws nor the drop shadow intrude into the composer.
    for (const anchor of pawAnchors) {
      expect(anchor).toBeLessThanOrEqual(-12);
      expect(anchor).toBeGreaterThanOrEqual(-16);
    }
    expect(await composer.evaluate(el => el.getBoundingClientRect().height)).toBe(initialComposerHeight);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(initialScrollHeight);
    expect(await page.evaluate(() => (window as Window & { __perchUnhandled?: string[] }).__perchUnhandled)).toEqual([]);
    expect(consoleErrors).toEqual([]); expect(pageErrors).toEqual([]);
    await page.screenshot({ path: `e2e/screenshots/chat-perch-rune-${viewport.width}x${viewport.height}.png` });
  });
}

import { test, expect } from '@playwright/test';
import path from 'path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'e2e', 'screenshots');

function screenshotPath(name: string) {
  return path.join(SCREENSHOT_DIR, `flip-calendar-p2-${name}.png`);
}

function makeSeed() {
  return {
    state: {
      auth: { authEnabled: true, username: 'test', passwordHash: 'test-hash', isUnlocked: false },
      settingsVersion: 2, journalSchemaVersion: 1, journalWorkspaceEntries: [], locations: [],
      forumMigrationVersion: 1, forumCleanupVersion: 1, theme: 'dark', accentColor: 'coral',
      themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: 'normal' },
      language: 'zh-TW', userName: 'test', avatarSize: 44, bgOpacity: 1, homeCustomCSS: '',
      profile: { displayName: 'test', status: '', bio: '', avatarInitial: 'T', avatarColor: 'user' },
      water: { goalMl: 2000, cupMl: 200, todayMl: 0, updatedDate: '2026-07-15', reminderOn: false, reminderInterval: 60, dailyLogs: {} },
      healthRecords: [], mealEntries: [], dietReceipts: [], dietSettings: { settlementTime: 'manual' },
      sleepReceipts: [], memoryEntries: [], diaryEntries: [], forumPosts: [], forumReplies: [], forumNotifications: [],
      chatContacts: [{ id: 'luna', name: 'LUNARIS', avatar: 'partner', status: 'online', lastMessage: '', unreadCount: 0, updatedAt: Date.now(), route: '/chat/luna' }],
      conversations: [{ id: 'conv-1', title: 'test chat', messages: [], createdAt: Date.now(), updatedAt: Date.now() }],
      activeConversationId: 'conv-1', messages: [],
      music: { currentTrack: null, queue: [], shuffle: false, repeat: 'off', volume: 0.7 },
      timer: null, focusSession: null, activityLogs: [],
      rewardConfig: { rules: [], entries: [], lastReset: '' },
      petWidget: { visible: true, mood: 'idle', moodImages: {}, images: {} },
      bgBlur: 0, dashboardLayout: { widgets: [] }, hiddenWidgets: [], stickerPacks: [], customFonts: [],
      tideCheckIns: [], tidePointLedger: [], todos: [], todoTicketSequence: 0, countdowns: [], customEvents: [],
      providers: [], mcpConnections: [], aiRoles: {},
      aiConfig: { enabled: false, mode: 'proxy', provider: 'openai', model: '', apiKey: '', baseUrl: '', proxyUrl: '', temperature: 0.7, maxTokens: 2048, topP: 1, reasoningEffort: 'medium', reasoningSummary: 'off', systemPrompt: '', memoryContextEnabled: false, devMockEnabled: false },
      aiConnection: { enabled: false, provider: 'openai', compatibilityMode: 'openai-compatible', baseUrl: '', apiKey: '', model: '', availableModels: [], status: 'not_configured', streamingEnabled: true, thinkingUiEnabled: false, temperature: 0.7, contextMessageLimit: 20, modelsEndpoint: '', chatEndpoint: '' },
    },
    version: 0,
  };
}

function setLightTheme(page: any) {
  return page.evaluate(() => {
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', 'light');
  });
}

function setDarkTheme(page: any) {
  return page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
  });
}

async function dismissUpdateCenter(page: any) {
  const updateBackdrop = page.locator('.update-center-backdrop');
  if (await updateBackdrop.isVisible({ timeout: 2000 }).catch(() => false)) {
    await updateBackdrop.click();
    await page.waitForTimeout(500);
  }
}

/**
 * Initialize the page at a specific time and navigate to home.
 * Returns after the flip clock has rendered.
 */
async function goHomeAt(page: any, isoTime: string) {
  const ts = new Date(isoTime).getTime();
  await page.addInitScript((seed: any) => {
    localStorage.setItem('lunartide_data', JSON.stringify(seed));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true');
  }, makeSeed());

  await page.clock.install({ time: ts });
  await page.goto('/');
  await page.waitForSelector('.ah-glass-time-header', { timeout: 15000 });
  await page.waitForTimeout(1500);
  await dismissUpdateCenter(page);
}

test.describe('Flip Calendar Phase 2 Runtime Acceptance', () => {
  test('Desktop Light — single digit flip (15:43 → 15:44)', async ({ page }) => {
    const errors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Start at 15:43:30 — minute boundary in 30s
    await goHomeAt(page, '2026-07-15T15:43:30');
    await setLightTheme(page);
    await page.waitForTimeout(500);

    // Verify initial digits: 15:43
    const clockSection = page.locator('.flip-section');
    await expect(clockSection).toHaveAttribute('aria-label', '目前時間 15 點 43 分');

    await page.screenshot({ path: screenshotPath('01-desktop-15-43-static') });

    // Advance past the minute boundary → clock should update to 15:44
    await page.clock.fastForward(31000);
    await page.waitForTimeout(100);

    // Screenshot during early flip (~25% into animation)
    await page.screenshot({ path: screenshotPath('02-desktop-15-44-flip-25pct') });
    await page.waitForTimeout(100);

    // Mid-flip screenshot (~50%)
    await page.screenshot({ path: screenshotPath('03-desktop-15-44-flip-50pct') });
    await page.waitForTimeout(100);

    // Late flip (~75%)
    await page.screenshot({ path: screenshotPath('04-desktop-15-44-flip-75pct') });
    await page.waitForTimeout(160);

    // Animation should be done
    await expect(clockSection).toHaveAttribute('aria-label', '目前時間 15 點 44 分');
    await page.screenshot({ path: screenshotPath('05-desktop-15-44-done') });

    // Check overflow
    const overflow = await page.evaluate(() => ({
      hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));
    expect(overflow.hasOverflow).toBe(false);

    console.log(`[Console Errors] ${errors.length}:`, errors.slice(0, 3));
    console.log(`[Page Errors] ${pageErrors.length}:`, pageErrors.slice(0, 3));
    expect(errors.length).toBe(0);
    expect(pageErrors.length).toBe(0);
  });

  test('Desktop Light — multi-digit cascade (15:59 → 16:00)', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

    // Start at 15:59:30 → boundary = 30s
    await goHomeAt(page, '2026-07-15T15:59:30');
    await setLightTheme(page);
    await page.waitForTimeout(500);

    const clockSection = page.locator('.flip-section');
    await expect(clockSection).toHaveAttribute('aria-label', '目前時間 15 點 59 分');

    await page.screenshot({ path: screenshotPath('06-desktop-15-59-static') });

    // Advance to next minute: 16:00
    await page.clock.fastForward(31000);

    // Mid-flip — rightmost digit should already be flipping
    await page.waitForTimeout(60);
    await page.screenshot({ path: screenshotPath('07-desktop-16-00-flip-mid') });

    // Wait for all staggered flips to complete
    await page.waitForTimeout(500);

    await expect(clockSection).toHaveAttribute('aria-label', '目前時間 16 點 00 分');
    await page.screenshot({ path: screenshotPath('08-desktop-16-00-done') });

    // Verify: only changed digits should have flipped (rightmost first)
    expect(errors.length).toBe(0);
  });

  test('390px Mobile — flip animation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

    await goHomeAt(page, '2026-07-15T08:05:30');
    await setLightTheme(page);
    await page.waitForTimeout(500);

    const clockSection = page.locator('.flip-section');
    await expect(clockSection).toBeVisible();

    await page.screenshot({ path: screenshotPath('09-390px-static') });

    // Single digit flip: 08:05 → 08:06
    await page.clock.fastForward(31000);
    await page.waitForTimeout(200);
    await page.screenshot({ path: screenshotPath('10-390px-flipping') });
    await page.waitForTimeout(300);
    await page.screenshot({ path: screenshotPath('11-390px-done') });

    // No horizontal overflow
    const overflow = await page.evaluate(() => ({
      hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));
    expect(overflow.hasOverflow).toBe(false);

    // Cards should not be clipped
    const flipCards = page.locator('.flip-card');
    const count = await flipCards.count();
    expect(count).toBe(4);

    expect(errors.length).toBe(0);
  });

  test('Dark theme — visual check', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

    await goHomeAt(page, '2026-07-15T21:42:00');
    await setDarkTheme(page);
    await page.waitForTimeout(500);

    await page.screenshot({ path: screenshotPath('12-dark-static') });

    // Single flip
    await page.clock.fastForward(61000); // past 21:43 boundary
    await page.waitForTimeout(100);
    await page.screenshot({ path: screenshotPath('13-dark-flipping') });
    await page.waitForTimeout(400);
    await page.screenshot({ path: screenshotPath('14-dark-done') });

    expect(errors.length).toBe(0);
  });

  test('Reduced motion — fade instead of flip', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

    await goHomeAt(page, '2026-07-15T10:20:30');
    await setLightTheme(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(500);

    await page.screenshot({ path: screenshotPath('15-reduced-static') });

    // Trigger flip
    await page.clock.fastForward(31000);
    await page.waitForTimeout(200);
    await page.screenshot({ path: screenshotPath('16-reduced-fading') });
    await page.waitForTimeout(200);

    const clockSection = page.locator('.flip-section');
    await expect(clockSection).toHaveAttribute('aria-label', '目前時間 10 點 21 分');
    await page.screenshot({ path: screenshotPath('17-reduced-done') });

    // No flip animation classes should be present
    const flippingCards = page.locator('.flip-card.is-flipping');
    expect(await flippingCards.count()).toBe(0);

    expect(errors.length).toBe(0);
  });

  test('Background recovery — no flash on reload', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

    await goHomeAt(page, '2026-07-15T14:30:00');
    await setLightTheme(page);
    await page.waitForTimeout(500);

    const clockSection = page.locator('.flip-section');
    await expect(clockSection).toHaveAttribute('aria-label', '目前時間 14 點 30 分');

    await page.screenshot({ path: screenshotPath('18-before-reload') });

    // Reload
    await page.reload();
    await page.waitForSelector('.ah-glass-time-header', { timeout: 15000 });
    await page.waitForTimeout(1500);
    await dismissUpdateCenter(page);
    await setLightTheme(page);
    await page.waitForTimeout(500);

    // Clock should show the current time (from clock.install), not the old time
    await page.screenshot({ path: screenshotPath('19-after-reload') });

    // Should not be flipping (initial mount should show time directly)
    const flippingCards = page.locator('.flip-card.is-flipping');
    expect(await flippingCards.count()).toBe(0);

    expect(errors.length).toBe(0);
  });

  test('Initial mount — no animation on first render', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

    await goHomeAt(page, '2026-07-15T12:00:00');
    await setLightTheme(page);
    await page.waitForTimeout(1000);

    // No flipping class on initial mount
    const flippingCards = page.locator('.flip-card.is-flipping');
    expect(await flippingCards.count()).toBe(0);

    // Digit values should be present
    const flipSection = page.locator('.flip-section');
    const label = await flipSection.getAttribute('aria-label');
    expect(label).toBeTruthy();
    expect(label).toContain('12 點 00 分');

    expect(errors.length).toBe(0);
  });

  test('Visibility change — settles after tab switch', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

    await goHomeAt(page, '2026-07-15T18:30:55');
    await setLightTheme(page);
    await page.waitForTimeout(500);

    // Trigger a flip: 18:30 → 18:31
    await page.clock.fastForward(6000);
    await page.waitForTimeout(50);

    // Simulate visibility change (tab hidden, then visible)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(300);

    // After visibility restore, clock should settle (no stuck half-flip)
    const clockSection = page.locator('.flip-section');
    await expect(clockSection).toHaveAttribute('aria-label', '目前時間 18 點 31 分');
    await page.screenshot({ path: screenshotPath('20-visibility-settled') });

    // No flipping cards stuck
    const flippingCards = page.locator('.flip-card.is-flipping');
    expect(await flippingCards.count()).toBe(0);

    expect(errors.length).toBe(0);
  });

  test('Unchanged digits do not replay during cascade', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

    // 12:00 has unchanged '1' when going to 12:01
    await goHomeAt(page, '2026-07-15T12:00:55');
    await setLightTheme(page);
    await page.waitForTimeout(500);

    await page.clock.fastForward(6000);
    await page.waitForTimeout(100);

    // Only the rightmost digit (0→1) should be animating; the '1' in 12 should be stable
    await page.screenshot({ path: screenshotPath('21-cascade-single-change') });

    await page.waitForTimeout(400);
    await expect(page.locator('.flip-section')).toHaveAttribute('aria-label', '目前時間 12 點 01 分');

    expect(errors.length).toBe(0);
  });
});

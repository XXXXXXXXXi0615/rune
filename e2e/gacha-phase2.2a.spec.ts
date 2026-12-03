import { test, expect } from '@playwright/test';
import path from 'path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'e2e', 'screenshots');

function screenshotPath(name: string) {
  return path.join(SCREENSHOT_DIR, `gacha-phase2.2a-${name}.png`);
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

async function dismissUpdateCenter(page: any) {
  const updateBackdrop = page.locator('.update-center-backdrop');
  if (await updateBackdrop.isVisible({ timeout: 2000 }).catch(() => false)) {
    await updateBackdrop.click();
    await page.waitForTimeout(500);
  }
}

async function openGachaTab(page: any) {
  const plusBtn = page.locator('[aria-label="加入上下文"], .tg-btn-attach').first();
  await plusBtn.waitFor({ timeout: 5000 });
  await plusBtn.click();
  await page.waitForTimeout(800);

  const segmented = page.locator('.gacha-segmented-control');
  await expect(segmented).toBeVisible();
  const tabButtons = segmented.locator('.gacha-segmented-btn');
  const tabCount = await tabButtons.count();
  await tabButtons.nth(tabCount - 1).click();
  await page.waitForTimeout(600);
}

test.describe('Gacha Phase 2.2A Runtime Acceptance', () => {
  test('Desktop Light — full flow', async ({ page }) => {
    await page.addInitScript((seed: any) => {
      localStorage.setItem('lunartide_data', JSON.stringify(seed));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      sessionStorage.setItem('lunartide_session', 'true');
    }, makeSeed());

    const errors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/chat/luna');
    await page.waitForSelector('text=LUNARIS', { timeout: 15000 });
    await page.waitForTimeout(2000);
    await dismissUpdateCenter(page);
    await setLightTheme(page);
    await page.waitForTimeout(500);

    // Open gacha tab
    await openGachaTab(page);

    // Step 1: Create pool — click "建立第一個扭蛋池" or "建立扭蛋池" button
    const createPoolTrigger = page.locator('.gc-empty-btn').or(page.locator('.gc-pool-add-btn'));
    await createPoolTrigger.first().click();
    await page.waitForTimeout(500);

    // Fill pool name
    const nameInput = page.locator('.gc-editor-input').first();
    await nameInput.waitFor({ timeout: 3000 });
    await nameInput.fill('測試池 Phase2.2A');
    await page.waitForTimeout(200);

    // Click create pool button in footer
    const createPoolBtn = page.locator('.gc-editor-footer-btn--primary');
    await createPoolBtn.waitFor({ timeout: 3000 });
    await createPoolBtn.click();
    await page.waitForTimeout(800);

    // Verify we're in the editor with items section
    await expect(page.locator('.gc-quick-add-input')).toBeVisible({ timeout: 5000 });
    await page.screenshot({ path: screenshotPath('01-desktop-editor-empty') });

    // Step 2: Quick Add 5 items
    const quickAddInput = page.locator('.gc-quick-add-input');
    const quickAddBtn = page.locator('.gc-quick-add-btn');

    const items = ['火鍋', '拉麵', '咖哩', '壽司', '燒肉'];
    for (const item of items) {
      await quickAddInput.fill(item);
      await quickAddBtn.click();
      await page.waitForTimeout(200);
    }

    const itemCards = page.locator('.gc-item-card');
    const itemCount = await itemCards.count();
    expect(itemCount).toBeGreaterThanOrEqual(5);
    await page.screenshot({ path: screenshotPath('02-desktop-quick-add-5') });

    // Step 3: Bulk import 20 items
    const bulkBtn = page.locator('.gc-item-action-pill:has-text("批量加入")');
    await bulkBtn.click();
    await page.waitForTimeout(500);

    const bulkTextarea = page.locator('.gc-bulk-textarea');
    await bulkTextarea.waitFor({ timeout: 3000 });
    const bulkLines = Array.from({ length: 20 }, (_, i) => `批量選項 ${i + 1}`).join('\n');
    await bulkTextarea.fill(bulkLines);
    await page.waitForTimeout(200);
    await page.screenshot({ path: screenshotPath('03-desktop-bulk-input') });

    // Step 4: Preview
    const previewBtn = page.locator('text=預覽').first();
    await previewBtn.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: screenshotPath('04-desktop-import-preview') });

    // Step 5 & 6: Confirm import
    const confirmBtn = page.locator('text=確認加入').first();
    await confirmBtn.click();
    await page.waitForTimeout(800);

    // Verify items count increased
    const finalItemCount = await itemCards.count();
    expect(finalItemCount).toBeGreaterThanOrEqual(25);
    await page.screenshot({ path: screenshotPath('05-desktop-after-import') });

    // Step 7: Inline rename — double-click first item title
    const firstItemTitle = page.locator('.gc-item-title').first();
    await firstItemTitle.dblclick();
    await page.waitForTimeout(300);

    const inlineInput = page.locator('.gc-inline-edit-input');
    if (await inlineInput.isVisible({ timeout: 2000 })) {
      await inlineInput.fill('已改名選項');
      await inlineInput.press('Enter');
      await page.waitForTimeout(300);
    }
    await page.screenshot({ path: screenshotPath('06-desktop-inline-rename') });

    // Step 8: Enter management mode
    const manageBtn = page.locator('.gc-item-action-pill:has-text("管理")');
    await manageBtn.click();
    await page.waitForTimeout(500);

    // Select first 3 items
    const checkboxes = page.locator('.gc-item-checkbox');
    const checkboxCount = await checkboxes.count();
    for (let i = 0; i < Math.min(3, checkboxCount); i++) {
      await checkboxes.nth(i).click();
      await page.waitForTimeout(100);
    }

    // Bulk disable
    const disableBtn = page.locator('.gc-manage-btn:has-text("停用")').first();
    if (await disableBtn.isVisible({ timeout: 2000 })) {
      await disableBtn.click();
      await page.waitForTimeout(300);
    }
    await page.screenshot({ path: screenshotPath('07-desktop-bulk-disable') });

    // Step 9: Re-enter management and delete
    const manageBtn2 = page.locator('.gc-item-action-pill:has-text("管理")');
    await manageBtn2.click();
    await page.waitForTimeout(300);

    const checkboxes2 = page.locator('.gc-item-checkbox');
    const cbCount2 = await checkboxes2.count();
    for (let i = 0; i < Math.min(2, cbCount2); i++) {
      await checkboxes2.nth(i).click();
      await page.waitForTimeout(100);
    }

    // Delete
    const deleteBtn = page.locator('.gc-manage-btn--danger').first();
    if (await deleteBtn.isVisible({ timeout: 2000 })) {
      await deleteBtn.click();
      await page.waitForTimeout(300);
    }

    // Confirm delete dialog
    const confirmDeleteBtn = page.locator('.gc-confirm-btn--danger');
    if (await confirmDeleteBtn.isVisible({ timeout: 2000 })) {
      await confirmDeleteBtn.click();
      await page.waitForTimeout(500);
    }

    // Step 10: Undo toast should appear
    const undoToast = page.locator('.gc-undo-toast');
    if (await undoToast.isVisible({ timeout: 2000 })) {
      await page.screenshot({ path: screenshotPath('08-desktop-undo-toast') });
      const undoBtn = page.locator('.gc-undo-toast-btn');
      if (await undoBtn.isVisible({ timeout: 1000 })) {
        await undoBtn.click();
        await page.waitForTimeout(500);
      }
    }
    await page.screenshot({ path: screenshotPath('09-desktop-after-undo') });

    // Step 11: Save and refresh
    const saveBtn = page.locator('.gc-editor-footer-btn--primary');
    if (await saveBtn.isVisible({ timeout: 2000 })) {
      await saveBtn.click();
      await page.waitForTimeout(800);
    }

    // Verify we're back at pool list
    const poolCards = page.locator('.gc-pool-card');
    await expect(poolCards.first()).toBeVisible({ timeout: 5000 });

    await page.reload();
    await page.waitForTimeout(3000);
    await dismissUpdateCenter(page);
    await page.waitForTimeout(500);

    // Re-open gacha
    await openGachaTab(page);

    // Verify pool persists
    await expect(poolCards.first()).toBeVisible({ timeout: 5000 });
    await page.screenshot({ path: screenshotPath('10-desktop-after-refresh') });

    // Step 12: Draw once
    await poolCards.first().click();
    await page.waitForTimeout(500);

    const drawBtn = page.locator('.gc-draw-btn');
    if (await drawBtn.isVisible({ timeout: 3000 })) {
      await drawBtn.click();
      await page.waitForTimeout(2000);
    }
    await page.screenshot({ path: screenshotPath('11-desktop-draw-result') });

    // Final checks
    expect(errors.filter(e => !e.includes('favicon') && !e.includes('WebSocket'))).toHaveLength(0);
    expect(pageErrors).toHaveLength(0);

    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW + 1);
  });

  test('390px Mobile — full flow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((seed: any) => {
      localStorage.setItem('lunartide_data', JSON.stringify(seed));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      sessionStorage.setItem('lunartide_session', 'true');
    }, makeSeed());

    const errors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/chat/luna');
    await page.waitForSelector('text=LUNARIS', { timeout: 15000 });
    await page.waitForTimeout(2000);
    await dismissUpdateCenter(page);
    await page.waitForTimeout(500);

    // Open gacha tab
    await openGachaTab(page);

    // Create pool
    const createPoolTrigger = page.locator('.gc-empty-btn').or(page.locator('.gc-pool-add-btn'));
    await createPoolTrigger.first().click();
    await page.waitForTimeout(500);

    const nameInput = page.locator('.gc-editor-input').first();
    await nameInput.waitFor({ timeout: 3000 });
    await nameInput.fill('手機測試池');

    const createPoolBtn = page.locator('.gc-editor-footer-btn--primary');
    await createPoolBtn.waitFor({ timeout: 3000 });
    await createPoolBtn.click();
    await page.waitForTimeout(800);

    await expect(page.locator('.gc-quick-add-input')).toBeVisible({ timeout: 5000 });

    // Step 1: Quick Add
    const quickAddInput = page.locator('.gc-quick-add-input');
    const quickAddBtn = page.locator('.gc-quick-add-btn');

    await quickAddInput.fill('快速選項A');
    await quickAddBtn.click();
    await page.waitForTimeout(200);

    await quickAddInput.fill('快速選項B');
    await quickAddBtn.click();
    await page.waitForTimeout(200);

    await page.screenshot({ path: screenshotPath('12-390px-quick-add') });

    // Step 2: Open bulk input
    const bulkBtn = page.locator('.gc-item-action-pill:has-text("批量加入")');
    await bulkBtn.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: screenshotPath('13-390px-bulk-input') });

    // Step 3: Paste 20 items
    const bulkTextarea = page.locator('.gc-bulk-textarea');
    await bulkTextarea.waitFor({ timeout: 3000 });
    const bulkLines = Array.from({ length: 20 }, (_, i) => `手機選項 ${i + 1}`).join('\n');
    await bulkTextarea.fill(bulkLines);
    await page.waitForTimeout(200);

    // Step 4: Preview
    const previewBtn = page.locator('text=預覽').first();
    await previewBtn.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: screenshotPath('14-390px-import-preview') });

    // Step 5: Confirm
    const confirmBtn = page.locator('text=確認加入').first();
    await confirmBtn.click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: screenshotPath('15-390px-after-import') });

    // Step 6: Enter management mode
    const manageBtn = page.locator('.gc-item-action-pill:has-text("管理")');
    if (await manageBtn.isVisible({ timeout: 3000 })) {
      await manageBtn.click();
      await page.waitForTimeout(500);
    }

    const checkboxes = page.locator('.gc-item-checkbox');
    const cbCount = await checkboxes.count();
    for (let i = 0; i < Math.min(2, cbCount); i++) {
      await checkboxes.nth(i).click();
      await page.waitForTimeout(100);
    }

    await page.screenshot({ path: screenshotPath('16-390px-management-mode') });

    // Step 7: Check sticky footer
    const footer = page.locator('.gc-editor-footer');
    await expect(footer).toBeVisible();

    // Step 8: Check overflow
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW + 1);

    expect(errors.filter(e => !e.includes('favicon') && !e.includes('WebSocket'))).toHaveLength(0);
    expect(pageErrors).toHaveLength(0);
  });
});

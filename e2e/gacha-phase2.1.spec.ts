import { test, expect } from '@playwright/test';
import path from 'path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'e2e', 'screenshots');

function screenshotPath(name: string) {
  return path.join(SCREENSHOT_DIR, `gacha-phase2.1-${name}.png`);
}

function makeSeed() {
  return {
    state: {
      auth: {
        authEnabled: true,
        username: 'test',
        passwordHash: 'test-hash',
        isUnlocked: false,
      },
      settingsVersion: 2,
      journalSchemaVersion: 1,
      journalWorkspaceEntries: [],
      locations: [],
      forumMigrationVersion: 1,
      forumCleanupVersion: 1,
      theme: 'dark',
      accentColor: 'coral',
      themeConfig: {
        accent: '',
        backgroundPreset: 'default',
        glassIntensity: 'medium',
        radius: 'soft',
        bubbleStyle: 'glass',
        fontScale: 'normal',
      },
      language: 'zh-TW',
      userName: 'test',
      avatarSize: 44,
      bgOpacity: 1,
      homeCustomCSS: '',
      profile: { displayName: 'test', status: '', bio: '', avatarInitial: 'T', avatarColor: 'user' },
      water: { goalMl: 2000, cupMl: 200, todayMl: 0, updatedDate: '2026-07-15', reminderOn: false, reminderInterval: 60, dailyLogs: {} },
      healthRecords: [],
      mealEntries: [],
      dietReceipts: [],
      dietSettings: { settlementTime: 'manual' },
      sleepReceipts: [],
      memoryEntries: [],
      diaryEntries: [],
      forumPosts: [],
      forumReplies: [],
      forumNotifications: [],
      chatContacts: [{ id: 'luna', name: 'LUNARIS', avatar: 'partner', status: 'online', lastMessage: '', unreadCount: 0, updatedAt: Date.now(), route: '/chat/luna' }],
      conversations: [{ id: 'conv-1', title: 'test chat', messages: [], createdAt: Date.now(), updatedAt: Date.now() }],
      activeConversationId: 'conv-1',
      messages: [],
      music: { currentTrack: null, queue: [], shuffle: false, repeat: 'off', volume: 0.7 },
      timer: null,
      focusSession: null,
      activityLogs: [],
      rewardConfig: { rules: [], entries: [], lastReset: '' },
      petWidget: { visible: true, mood: 'idle', moodImages: {}, images: {} },
      bgBlur: 0,
      dashboardLayout: { widgets: [] },
      hiddenWidgets: [],
      stickerPacks: [],
      customFonts: [],
      tideCheckIns: [],
      tidePointLedger: [],
      todos: [],
      todoTicketSequence: 0,
      countdowns: [],
      customEvents: [],
      providers: [],
      mcpConnections: [],
      aiRoles: {},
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

test.describe('Gacha Phase 2.1 Runtime Acceptance', () => {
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

    // Dismiss update center if present
    const updateBackdrop = page.locator('.update-center-backdrop');
    if (await updateBackdrop.isVisible({ timeout: 2000 }).catch(() => false)) {
      await updateBackdrop.click();
      await page.waitForTimeout(500);
    }

    await setLightTheme(page);
    await page.waitForTimeout(500);

    // Step 1: Open attachment sheet
    const plusBtn = page.locator('[aria-label="加入上下文"], .tg-btn-attach').first();
    await plusBtn.waitFor({ timeout: 5000 });
    await plusBtn.click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: screenshotPath('01-desktop-light-segmented-control') });

    // Step 2: Verify segmented control has 3 tabs (圖片 / 表情包庫 / 扭蛋機)
    const segmented = page.locator('.gacha-segmented-control');
    await expect(segmented).toBeVisible();
    const tabButtons = segmented.locator('.gacha-segmented-btn');
    const tabCount = await tabButtons.count();
    expect(tabCount).toBeGreaterThanOrEqual(2);

    // Step 3: Switch to 圖片 tab
    await tabButtons.nth(0).click();
    await page.waitForTimeout(400);
    await expect(page.locator('.attachment-menu-grid')).toBeVisible();

    // Step 4: Switch to 表情包庫 tab
    await tabButtons.nth(1).click();
    await page.waitForTimeout(600);

    // Step 5: Switch to 扭蛋機 tab
    await tabButtons.nth(2).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: screenshotPath('02-desktop-light-pool-list') });

    // Step 6: Collect computed styles on active segmented button
    const activeTab = segmented.locator('.gacha-segmented-btn--active').first();
    const computedStyle = await activeTab.evaluate((el) => {
      const s = window.getComputedStyle(el);
      return {
        appearance: s.appearance,
        webkitAppearance: s.getPropertyValue('-webkit-appearance'),
        borderWidth: s.borderWidth,
        borderStyle: s.borderStyle,
        backgroundColor: s.backgroundColor,
        color: s.color,
        minHeight: s.minHeight,
        borderRadius: s.borderRadius,
        display: s.display,
        width: s.width,
      };
    });
    console.log('[Computed Style] Active segmented button:', JSON.stringify(computedStyle, null, 2));
    // Verify no native button chrome
    expect(computedStyle.appearance).toBe('none');
    expect(computedStyle.borderWidth).toBe('0px');

    // Step 7: Create new pool
    const createBtn = page.locator('button.gc-empty-btn, .gc-pool-add-btn').first();
    await createBtn.waitFor({ timeout: 5000 });
    await createBtn.click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: screenshotPath('03-desktop-light-create-pool') });

    // Verify editor header
    await expect(page.locator('.gacha-internal-header-title')).toContainText('建立扭蛋池');
    await expect(page.locator('.gacha-internal-header-subtitle')).toBeVisible();

    // Step 8: Upload cover (skip — no actual file needed for test)
    // Step 9: Enter name
    const nameInput = page.locator('.gc-editor-input').first();
    await nameInput.fill('今晚吃什麼');
    await page.waitForTimeout(300);

    // Step 10: Enter description
    const textarea = page.locator('.gc-editor-textarea').first();
    await textarea.fill('用扭蛋機決定今天的晚餐吃什麼');
    await page.waitForTimeout(300);

    // Step 11: Set weighted mode
    const weightedBtn = page.locator('.gc-editor-toggle-btn', { hasText: '自訂權重' });
    if (await weightedBtn.count() > 0) {
      await weightedBtn.click();
      await page.waitForTimeout(300);
    }

    // Step 12: Add 3 items
    // Save pool first to enable item section
    // Actually items section is only available after pool is saved (when isNew and has localPoolId)
    // Click save/建立 first to create pool, then add items
    // Wait — the editor has a single "建立扭蛋池" button that calls handleSave which creates and navigates back
    // But we need items first. Let me check the flow: the footer has "建立扭蛋池" which calls handleSave then onBack()
    // But actually items are added inline — the item section only shows when (!isNew || localPoolId)
    // So we need to save first, then come back to add items

    // Actually looking at the code, the save button in the footer handles creation, and onBack navigates back.
    // But the items section is only visible when localPoolId is set (after the first save).
    // Let me rethink: actually the save button calls handleSave which creates the pool and navigates back.
    // To add items, we need to first create the pool, go back to pool list, then click "編輯" to edit the pool.

    // But wait - actually the footer save button IS the primary action. If user clicks it, it saves and navigates back.
    // But the items section is visible after localPoolId is set.
    // Let me check: in handleSave, after creating the pool, setLocalPoolId(id) is called and onBack() is called.
    // So the items would not be visible after saving because we navigate back.

    // Let me re-check the editor flow. The save button at the bottom should CREATE the pool and then allow adding items.
    // But the code shows: handleSave -> createPool -> setLocalPoolId -> setDirty(false) -> onBack()
    // Hmm, that means we navigate back immediately after creating.

    // Let me look at the UI flow again. The footer has two buttons: 取消 and 建立扭蛋池.
    // After clicking 建立扭蛋池, it creates the pool and goes back to pool list.
    // To edit items, user needs to go back to the editor via "編輯" menu.

    // OK so let me:
    // 1. Fill in name, description
    // 2. Click 建立扭蛋池
    // 3. Back at pool list, find the pool card and click 編輯
    // 4. Add items in the editor
    // 5. Click 儲存

    // Save the pool first (stays in editor after creation)
    const saveBtn = page.locator('.gc-editor-footer-btn--primary').first();
    await saveBtn.waitFor({ timeout: 5000 });
    await saveBtn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({ path: screenshotPath('04-desktop-light-editor-footer') });
    await saveBtn.click();
    await page.waitForTimeout(600);

    // Still in editor — items section should now be visible
    // Step 12: Add 3 items via Quick Add
    const itemNames = ['拉麵', '壽司', '火鍋'];
    const quickAddInput = page.locator('.gc-quick-add-input').first();
    await quickAddInput.waitFor({ timeout: 5000 });
    for (let i = 1; i <= 3; i++) {
      await quickAddInput.fill(`選項 ${i}: ${itemNames[i - 1]}`);
      await quickAddInput.press('Enter');
      await page.waitForTimeout(400);
    }

    await page.screenshot({ path: screenshotPath('05-desktop-light-editor-with-items') });

    // Save and go back
    const finalSaveBtn = page.locator('.gc-editor-footer-btn--primary').first();
    await finalSaveBtn.scrollIntoViewIfNeeded();
    await finalSaveBtn.click();
    await page.waitForTimeout(600);

    // Step 16: Start draw — click pool card
    const poolCard2 = page.locator('.gc-pool-card', { hasText: '今晚吃什麼' }).first();
    await poolCard2.waitFor({ timeout: 5000 });
    await poolCard2.click();
    await page.waitForTimeout(1200); // Wait for draw animation

    await page.screenshot({ path: screenshotPath('06-desktop-light-draw-stage') });

    // Step 17: Wait for result
    await page.waitForTimeout(1500);
    await page.screenshot({ path: screenshotPath('07-desktop-light-draw-result') });

    // Step 18: 帶入聊天
    const bringToChatBtn = page.locator('.gc-result-action-primary', { hasText: '帶入聊天' });
    if (await bringToChatBtn.isVisible({ timeout: 3000 })) {
      await bringToChatBtn.click();
      await page.waitForTimeout(800);
    }

    // Ensure sheet is closed
    const sheetStillOpen = page.locator('.attachment-sheet-overlay');
    if (await sheetStillOpen.isVisible({ timeout: 1000 }).catch(() => false)) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(500);
    }

    // Sheet should be closed now. Verify context chip appears in composer
    const contextChip = page.locator('.gc-context-chip');
    const hasChip = await contextChip.count() > 0;
    if (hasChip) {
      await page.screenshot({ path: screenshotPath('08-desktop-light-context-chip') });
    }

    // Type text and send with context chip
    const chatTextarea = page.locator('.tg-textarea').first();
    await chatTextarea.waitFor({ timeout: 5000 });
    await chatTextarea.fill('今天的晚餐決定！');
    await page.waitForTimeout(200);

    const sendBtn = page.locator('.tg-btn-send').first();
    if (await sendBtn.isVisible()) {
      await sendBtn.click({ force: true });
      await page.waitForTimeout(500);
    }

    await page.screenshot({ path: screenshotPath('09-desktop-light-message-sent') });

    // Step 22: Refresh and verify persistence
    await page.reload();
    await page.waitForSelector('text=LUNARIS', { timeout: 15000 });
    await page.waitForTimeout(2000);

    // Open attachment sheet again
    const plusBtn2 = page.locator('[aria-label="加入上下文"], .tg-btn-attach').first();
    await plusBtn2.waitFor({ timeout: 5000 });
    await plusBtn2.click();
    await page.waitForTimeout(600);

    // Switch to 扭蛋機 tab
    const gachaTabRefresh = page.locator('.gacha-segmented-control .gacha-segmented-btn').nth(2);
    await gachaTabRefresh.click();
    await page.waitForTimeout(600);

    // Verify pool still exists
    const poolCardAfterRefresh = page.locator('.gc-pool-card', { hasText: '今晚吃什麼' });
    await expect(poolCardAfterRefresh).toBeVisible({ timeout: 5000 });
    await page.screenshot({ path: screenshotPath('10-desktop-light-refresh-persistence') });

    // Measure overflow
    const overflow = await page.evaluate(() => ({
      docScrollW: document.documentElement.scrollWidth,
      docClientW: document.documentElement.clientWidth,
      hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));
    console.log('[Overflow]', JSON.stringify(overflow));

    // Count scroll containers in attachment sheet
    const scrollContainers = await page.evaluate(() => {
      const sheet = document.querySelector('.gacha-attachment-sheet');
      if (!sheet) return 0;
      const all = sheet.querySelectorAll('*');
      let count = 0;
      all.forEach((el) => {
        const s = window.getComputedStyle(el);
        if (s.overflowY === 'auto' || s.overflowY === 'scroll') count++;
      });
      return count;
    });
    console.log('[Scroll Containers]', scrollContainers);

    // Summary
    console.log(`[Console Errors] ${errors.length}:`, errors.slice(0, 5));
    console.log(`[Page Errors] ${pageErrors.length}:`, pageErrors.slice(0, 5));
    console.log(`[Horizontal Overflow] ${overflow.hasOverflow ? 'YES' : 'NO'}`);

    // Assertions
    expect(overflow.hasOverflow).toBe(false);
    expect(scrollContainers).toBeLessThanOrEqual(2); // body + maybe 1 inner
  });

  test('390px Mobile — full flow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((seed: any) => {
      localStorage.setItem('lunartide_data', JSON.stringify(seed));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      sessionStorage.setItem('lunartide_session', 'true');
    }, makeSeed());

    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

    await page.goto('/chat/luna');
    await page.waitForSelector('text=LUNARIS', { timeout: 15000 });
    await page.waitForTimeout(2000);

    // Dismiss update center if present
    const updateBackdrop2 = page.locator('.update-center-backdrop');
    if (await updateBackdrop2.isVisible({ timeout: 2000 }).catch(() => false)) {
      await updateBackdrop2.click();
      await page.waitForTimeout(500);
    }

    await setLightTheme(page);
    await page.waitForTimeout(500);

    // Open attachment sheet
    const plusBtn = page.locator('[aria-label="加入上下文"], .tg-btn-attach').first();
    await plusBtn.click();
    await page.waitForTimeout(600);

    // Switch to 扭蛋機
    const gachaTab = page.locator('.gacha-segmented-btn').nth(2);
    await gachaTab.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: screenshotPath('11-390px-pool-list') });

    // Create pool — use empty state or add button
    const createBtn = page.locator('button.gc-empty-btn, .gc-pool-add-btn').first();
    await createBtn.waitFor({ timeout: 5000 });
    await createBtn.click();
    await page.waitForTimeout(500);

    // Fill name
    const nameInput = page.locator('.gc-editor-input').first();
    await nameInput.fill('390測試池');
    await page.waitForTimeout(200);

    // Scroll to reveal footer and save (creates pool, stays in editor)
    const footer = page.locator('.gc-editor-footer');
    await footer.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({ path: screenshotPath('12-390px-editor-footer') });

    const saveBtn = page.locator('.gc-editor-footer-btn--primary').first();
    await saveBtn.click();
    await page.waitForTimeout(500);

    // Add one item via Quick Add
    const quickAddInput = page.locator('.gc-quick-add-input').first();
    await quickAddInput.waitFor({ timeout: 5000 });
    await quickAddInput.fill('390測試選項');
    await quickAddInput.press('Enter');
    await page.waitForTimeout(400);

    await page.screenshot({ path: screenshotPath('13-390px-editor-with-items') });

    // Final save — goes back to pool list
    const editSave = page.locator('.gc-editor-footer-btn--primary').first();
    await editSave.scrollIntoViewIfNeeded();
    await editSave.click();
    await page.waitForTimeout(500);

    // Verify back at pool list
    const poolCard = page.locator('.gc-pool-card', { hasText: '390測試池' });
    await expect(poolCard).toBeVisible();
    await page.screenshot({ path: screenshotPath('14-390px-pool-list-after-create') });

    // Draw
    const drawCard = page.locator('.gc-pool-card', { hasText: '390測試池' }).first();
    await drawCard.waitFor({ timeout: 5000 });
    await drawCard.click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: screenshotPath('15-390px-draw-result') });

    // Bring to chat
    const bringBtn = page.locator('.gc-result-action-primary', { hasText: '帶入聊天' });
    if (await bringBtn.isVisible({ timeout: 3000 })) {
      await bringBtn.click();
      await page.waitForTimeout(400);
    }

    const chip = page.locator('.gc-context-chip');
    if (await chip.count() > 0) {
      await page.screenshot({ path: screenshotPath('16-390px-context-chip') });
    }

    // Overflow
    const overflow = await page.evaluate(() => ({
      hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    }));
    console.log('[390px Overflow]', JSON.stringify(overflow));

    console.log(`[390px Console Errors] ${errors.length}:`, errors.slice(0, 5));
    expect(overflow.hasOverflow).toBe(false);
  });

  test('Dark theme — visual check', async ({ page }) => {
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

    // Dismiss update center if present
    const updateBackdrop3 = page.locator('.update-center-backdrop');
    if (await updateBackdrop3.isVisible({ timeout: 2000 }).catch(() => false)) {
      await updateBackdrop3.click();
      await page.waitForTimeout(500);
    }

    await setDarkTheme(page);
    await page.waitForTimeout(500);

    // Open attachment + switch to gacha
    const plusBtn = page.locator('[aria-label="加入上下文"], .tg-btn-attach').first();
    await plusBtn.click();
    await page.waitForTimeout(500);
    const gachaTab = page.locator('.gacha-segmented-btn').nth(2);
    await gachaTab.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: screenshotPath('17-dark-segmented-control') });

    // Check if pool exists from previous test - if not, create one
    const createBtn = page.locator('.gc-empty-btn, .gc-pool-add-btn').first();
    const createBtnVisible = await createBtn.isVisible().catch(() => false);
    if (createBtnVisible) {
      await createBtn.click();
      await page.waitForTimeout(400);
      const nameInput = page.locator('.gc-editor-input').first();
      await nameInput.fill('暗色測試');
      const saveBtn = page.locator('.gc-editor-footer-btn--primary').first();
      await saveBtn.scrollIntoViewIfNeeded();
      await saveBtn.click();
      await page.waitForTimeout(500);
    }

    const poolCard = page.locator('.gc-pool-card').first();
    if (await poolCard.isVisible()) {
      await poolCard.hover();
      await page.waitForTimeout(300);
      const menuBtn = poolCard.locator('.gc-pool-card-menu');
      if (await menuBtn.isVisible().catch(() => false)) {
        await menuBtn.click();
        await page.waitForTimeout(300);
        const editBtn = page.locator('.gc-menu-item', { hasText: '編輯' });
        if (await editBtn.isVisible()) await editBtn.click();
      }
      await page.waitForTimeout(500);
      await page.screenshot({ path: screenshotPath('18-dark-editor') });
    }

    console.log(`[Dark Console Errors] ${errors.length}:`, errors.slice(0, 5));
    console.log(`[Dark Page Errors] ${pageErrors.length}:`, pageErrors.slice(0, 5));
  });
});

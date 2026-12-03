import { expect, test, type Page } from '@playwright/test';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAIAAAB7GkOtAAAAC0lEQVR42u3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAAAAAAAAAAAAAfg0gAAABYYWQWQAAAABJRU5ErkJggg==',
  'base64',
);

async function seedChat(page: Page) {
  await page.addInitScript(() => {
    const now = Date.now();
    const message = {
      id: 'm1',
      sender: 'me',
      time: new Date(now).toISOString(),
      status: 'read',
      type: 'text',
      content: '歷史訊息',
    };
    localStorage.setItem(
      'lunartide_data',
      JSON.stringify({
        state: {
          auth: { authEnabled: false },
          profile: { displayName: 'shuri', status: '', bio: '', avatarInitial: 'S', avatarColor: 'user' },
          partner: { name: 'LUNARIS', avatarInitial: 'L' },
          conversations: [{ id: 'legacy', title: 'LUNARIS', messages: [message], createdAt: now, updatedAt: now }],
          activeConversationId: 'legacy',
          providers: [],
          aiRoles: {},
          chatContacts: [],
          aiConfig: { enabled: false },
          memoryEntries: [],
          activityLogs: [],
          subscriptions: [],
          agentTools: [],
          aiPrompting: { worldBookEntries: [] },
        },
        version: 0,
      }),
    );
    localStorage.removeItem('lunartide-character-library-v1');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
}

async function openStudio(page: Page) {
  await seedChat(page);
  await page.goto('/chat/legacy');
  // Open quick card then character library
  await page.getByRole('button', { name: /查看角色：LUNARIS/ }).click();
  await expect(page.getByRole('dialog', { name: '角色 Quick Card' })).toBeVisible();
  await page.getByRole('button', { name: '查看角色卡' }).click();
  await expect(page.getByRole('dialog', { name: '角色庫' })).toBeVisible();
}

async function openNewCharacterStudio(page: Page) {
  await openStudio(page);
  await page.getByRole('button', { name: '新增角色' }).click();
  await expect(page.getByRole('dialog', { name: '新增角色' })).toBeVisible();
}

test.describe('Character Studio Phase 2 — E2E', () => {
  test('1. open studio for new character', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await openNewCharacterStudio(page);
    // Studio should be visible with tabs
    await expect(page.locator('.cs-shell')).toBeVisible();
    await expect(page.locator('.cs-tab').first()).toBeVisible();
    // At least 6 tabs (now includes voice tab)
    await expect(page.locator('.cs-tab')).toHaveCount(6);
  });

  test('2. desktop editor is a compact single column', async ({ page }) => {
    await openNewCharacterStudio(page);
    // Preview precedes the fields in the same scrollable column.
    await expect(page.locator('.cs-preview-panel')).toBeVisible();
    await expect(page.locator('.cs-content-panel')).toBeVisible();
    const bodyDisplay = await page.locator('.cs-body').evaluate((el) => getComputedStyle(el).display);
    expect(bodyDisplay).toBe('block');
    expect((await page.locator('.cs-shell').boundingBox())!.width).toBeLessThanOrEqual(480);
  });

  test('3. 390px single column layout', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openNewCharacterStudio(page);
    // Body should be single column
    const bodyDisplay = await page.locator('.cs-body').evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    expect(bodyDisplay).not.toContain('300px');
    // No horizontal overflow
    const hScroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(hScroll).toBeLessThanOrEqual(0);
    // Shell should be bottom sheet style
    const shellRadius = await page.locator('.cs-shell').evaluate((el) => getComputedStyle(el).borderBottomLeftRadius);
    expect(shellRadius).toBe('0px');
  });

  test('4. tab switching preserves draft', async ({ page }) => {
    await openNewCharacterStudio(page);
    // Fill name in basic tab
    await page.locator('#cs-name').fill('TestDraft');
    // Switch to personality tab
    await page.locator('.cs-tab').nth(1).click();
    await page.locator('#cs-corePersonality').fill('Test personality content');
    // Switch back to basic tab
    await page.locator('.cs-tab').first().click();
    // Name should still be there
    await expect(page.locator('#cs-name')).toHaveValue('TestDraft');
    // Switch to personality again
    await page.locator('.cs-tab').nth(1).click();
    await expect(page.locator('#cs-corePersonality')).toHaveValue('Test personality content');
  });

  test('5. upload transparent PNG and preview', async ({ page }) => {
    await openNewCharacterStudio(page);
    // Wait for studio
    await expect(page.locator('.cs-shell')).toBeVisible();
    // Upload via file input in dropzone
    const fileInput = page.locator('.cs-avatar-dropzone input[type="file"]');
    await fileInput.setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: PNG });
    // Preview should show the image
    await expect(page.locator('.cs-card-avatar img')).toBeVisible();
  });

  test('6. adjust avatar zoom and position', async ({ page }) => {
    await openNewCharacterStudio(page);
    await expect(page.locator('.cs-shell')).toBeVisible();
    const fileInput = page.locator('.cs-avatar-dropzone input[type="file"]');
    await fileInput.setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: PNG });
    // Zoom slider should appear
    await expect(page.locator('input[aria-label="頭像縮放"]')).toBeVisible();
    await expect(page.locator('input[aria-label="頭像水平位移"]')).toBeVisible();
    await expect(page.locator('input[aria-label="頭像垂直位移"]')).toBeVisible();
  });

  test('7. dm and group preview modes work', async ({ page }) => {
    await openNewCharacterStudio(page);
    await expect(page.locator('.cs-shell')).toBeVisible();
    // Fill name and greeting for DM preview
    await page.locator('#cs-name').fill('PreviewBot');
    await page.locator('#cs-greeting').fill('Hello from preview');
    // Switch to DM preview
    await page.getByRole('radio', { name: '私聊' }).click();
    await expect(page.locator('.cs-dm-bubble')).toBeVisible();
    await expect(page.locator('.cs-dm-bubble')).toContainText('Hello from preview');
    // Switch to group preview
    await page.getByRole('radio', { name: '群聊' }).click();
    await expect(page.locator('.cs-group-preview')).toBeVisible();
    await expect(page.locator('.cs-dm-hint')).toContainText('不會寫入真實對話');
  });

  test('8. dirty close shows confirm', async ({ page }) => {
    await openNewCharacterStudio(page);
    await expect(page.locator('.cs-shell')).toBeVisible();
    await page.locator('#cs-name').fill('UnsavedBot');
    page.once('dialog', async (dialog) => {
      expect(dialog.message()).toContain('放棄');
      await dialog.accept();
    });
    await page.locator('.cs-footer__btn', { hasText: '取消' }).click();
    // Studio should close
    await expect(page.locator('.cs-shell')).not.toBeVisible();
  });

  test('9. cancel does not increase character count', async ({ page }) => {
    await openStudio(page);
    const before = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-character-library-v1');
      if (!raw) return 1;
      return (JSON.parse(raw).state?.characters || []).length;
    });
    await page.getByRole('button', { name: '新增角色' }).click();
    await expect(page.locator('.cs-shell')).toBeVisible();
    await page.locator('#cs-name').fill('ShouldNotPersist');
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('.cs-footer__btn', { hasText: '取消' }).click();
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-character-library-v1');
      if (!raw) return 1;
      return (JSON.parse(raw).state?.characters || []).length;
    });
    expect(after).toBe(before);
  });

  test('10. save increases character count', async ({ page }) => {
    await openStudio(page);
    const before = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-character-library-v1');
      if (!raw) return 1;
      return (JSON.parse(raw).state?.characters || []).length;
    });
    await page.getByRole('button', { name: '新增角色' }).click();
    await expect(page.locator('.cs-shell')).toBeVisible();
    await page.locator('#cs-name').fill('SavedBot');
    await page.getByRole('button', { name: '保存角色' }).click();
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-character-library-v1');
      if (!raw) return 1;
      return (JSON.parse(raw).state?.characters || []).length;
    });
    expect(after).toBe(before + 1);
  });

  test('11. edit existing character works', async ({ page }) => {
    await openStudio(page);
    // Edit LUNARIS
    await page.locator('.character-card', { hasText: 'LUNARIS' }).getByRole('button', { name: '編輯' }).click();
    await expect(page.locator('.cs-shell')).toBeVisible();
    await expect(page.locator('.cs-header__title')).toContainText('編輯');
    // Should have the existing name
    await expect(page.locator('#cs-name')).toHaveValue('LUNARIS');
  });

  test('12. no model shows real status', async ({ page }) => {
    await openNewCharacterStudio(page);
    await expect(page.locator('.cs-shell')).toBeVisible();
    // Navigate to model-memory tab
    await page.locator('.cs-tab').nth(3).click();
    // Should show no-model warning
    await expect(page.locator('.cs-no-model-warn')).toBeVisible();
    await expect(page.locator('.cs-no-model-warn')).toContainText('尚未配置模型');
  });

  test('13. sensitive data permissions default closed', async ({ page }) => {
    await openNewCharacterStudio(page);
    await expect(page.locator('.cs-shell')).toBeVisible();
    // Navigate to model-memory tab
    await page.locator('.cs-tab').nth(3).click();
    // Sensitive grid should be visible
    await expect(page.locator('.cs-sensitive-grid')).toBeVisible();
    // All toggles should be unchecked by default
    const toggles = page.locator('.cs-sensitive-item input[type="checkbox"]');
    const count = await toggles.count();
    for (let i = 0; i < count; i++) {
      await expect(toggles.nth(i)).not.toBeChecked();
    }
  });

  test('14. footer does not cover last content', async ({ page }) => {
    await openNewCharacterStudio(page);
    await expect(page.locator('.cs-shell')).toBeVisible();
    // Scroll to bottom of form
    await page.locator('.cs-body').evaluate((el) => el.scrollTop = el.scrollHeight);
    await page.waitForTimeout(200);
    // Footer should be visible
    await expect(page.locator('.cs-footer')).toBeVisible();
    // Check that footer is outside the scroll area (flex layout)
    const footerInScroll = await page.locator('.cs-form-scroll .cs-footer').count();
    expect(footerInScroll).toBe(0);
  });

  test('15. no thick black scrollbar', async ({ page }) => {
    await openNewCharacterStudio(page);
    await expect(page.locator('.cs-shell')).toBeVisible();
    // The single body scroll owner keeps a thin scrollbar.
    const scrollbarWidth = await page.locator('.cs-body').evaluate((el) => {
      const style = getComputedStyle(el);
      return style.scrollbarWidth || style.getPropertyValue('scrollbar-width');
    });
    // Should be thin or none (we set scrollbar-width: thin)
    expect(scrollbarWidth).toBe('thin');
  });

  test('16. no console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await openNewCharacterStudio(page);
    await expect(page.locator('.cs-shell')).toBeVisible();
    // Navigate all tabs
    for (let i = 0; i < 6; i++) {
      await page.locator('.cs-tab').nth(i).click();
      await page.waitForTimeout(100);
    }
    // Switch preview modes
    await page.getByRole('radio', { name: '私聊' }).click();
    await page.getByRole('radio', { name: '群聊' }).click();
    await page.getByRole('radio', { name: '角色卡' }).click();
    // Fill name and save
    await page.locator('.cs-tab').first().click();
    await page.locator('#cs-name').fill('NoErrorBot');
    await page.getByRole('button', { name: '保存角色' }).click();
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });

  test('17. no unhandled rejections', async ({ page }) => {
    const rejections: string[] = [];
    page.on('pageerror', (e) => rejections.push(String(e)));
    await openNewCharacterStudio(page);
    await expect(page.locator('.cs-shell')).toBeVisible();
    // Do various operations
    await page.locator('#cs-name').fill('RejectionBot');
    // Upload avatar
    const fileInput = page.locator('.cs-avatar-dropzone input[type="file"]');
    await fileInput.setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: PNG });
    await page.getByRole('button', { name: '保存角色' }).click();
    await page.waitForTimeout(500);
    expect(rejections).toEqual([]);
  });

  test('18. full flow — create, preview, edit, save, verify', async ({ page, browserName }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));

    await openNewCharacterStudio(page);
    await expect(page.locator('.cs-shell')).toBeVisible();

    // Tab 1: Basic
    await page.locator('#cs-name').fill('Phase2Bot');
    await page.locator('#cs-greeting').fill('Greetings from Phase 2');

    // Upload avatar
    // WebKit's IndexedDB Blob write is a pre-existing storage limitation; preview
    // remains covered above, while this flow verifies the text-only save contract.
    if (browserName !== 'webkit') {
      const fileInput = page.locator('.cs-avatar-dropzone input[type="file"]');
      await fileInput.setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: PNG });
      await expect(page.locator('.cs-card-avatar img')).toBeVisible();
    }

    // Tab 2: Personality
    await page.locator('.cs-tab').nth(1).click();
    await page.locator('#cs-corePersonality').fill('Test-driven personality');
    await page.locator('#cs-speakingStyle').fill('Concise and technical');

    // Tab 3: Relationships
    await page.locator('.cs-tab').nth(2).click();
    await page.locator('#cs-relationshipToUser').fill('Test assistant');

    // Tab 4: Model & Memory
    await page.locator('.cs-tab').nth(3).click();
    await expect(page.locator('.cs-no-model-warn')).toBeVisible();

    // Tab 5: Advanced — danger zone (now index 5 after voice tab was added)
    await page.locator('.cs-tab').nth(5).click();
    // For new character, no danger zone should show (only edit mode)
    const dangerZone = page.locator('.cs-danger-zone');
    expect(await dangerZone.count()).toBe(0);

    // Preview modes
    await page.getByRole('radio', { name: '私聊' }).click();
    await expect(page.locator('.cs-dm-bubble')).toContainText('Greetings from Phase 2');

    // Save
    await page.getByRole('button', { name: '保存角色' }).click();
    await page.waitForTimeout(500);

    // Verify character card appears in library
    await expect(page.locator('.character-card', { hasText: 'Phase2Bot' })).toBeVisible();

    // Edit the saved character
    await page.locator('.character-card', { hasText: 'Phase2Bot' }).getByRole('button', { name: '編輯' }).click();
    await expect(page.locator('.cs-shell')).toBeVisible();
    await expect(page.locator('.cs-header__title')).toContainText('Phase2Bot');
    await expect(page.locator('#cs-name')).toHaveValue('Phase2Bot');

    // Verify danger zone exists in edit mode
    await page.locator('.cs-tab').nth(5).click();
    await expect(page.locator('.cs-danger-zone')).toBeVisible();
    await expect(page.locator('.cs-danger-zone')).toContainText('刪除角色不可逆');

    // Close
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('.cs-footer__btn', { hasText: '取消' }).click();

    expect(errors).toEqual([]);
  });
});

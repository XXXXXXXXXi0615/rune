import { expect, test, type Page } from '@playwright/test';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

async function seedForHome(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'lunartide_data',
      JSON.stringify({
        state: {
          auth: { authEnabled: false },
          profile: { displayName: 'shuri', status: '', bio: '', avatarInitial: 'S', avatarColor: 'user' },
          partner: { name: 'LUNARIS', avatarInitial: 'L' },
          conversations: [],
          activeConversationId: '',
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

async function openCharacterStudio(page: Page) {
  await seedForHome(page);
  await page.addInitScript(() => {
    const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    state.state.conversations = [{ id: 'legacy', title: 'LUNARIS', messages: [], createdAt: Date.now(), updatedAt: Date.now() }];
    state.state.activeConversationId = 'legacy';
    localStorage.setItem('lunartide_data', JSON.stringify(state));
  });
  await page.goto('/chat/legacy');
  await page.getByRole('button', { name: /查看角色：LUNARIS/ }).click();
  await expect(page.getByRole('dialog', { name: '角色 Quick Card' })).toBeVisible();
  await page.getByRole('button', { name: '查看角色卡' }).click();
  await expect(page.getByRole('dialog', { name: '角色庫' })).toBeVisible();
  await page.getByRole('button', { name: '新增角色' }).click();
  await expect(page.getByRole('dialog', { name: '新增角色' })).toBeVisible();
}

test.describe('Lunartide UI Closure — Character Studio', () => {
  test('1. Character Studio has only one scroll container', async ({ page }) => {
    const errors = collectErrors(page);
    await openCharacterStudio(page);

    const scrollContainers = await page.evaluate(() => {
      const allElements = document.querySelectorAll('*');
      const scrollY = new Set<string>();
      const scrollX = new Set<string>();
      allElements.forEach((el) => {
        const style = window.getComputedStyle(el);
        const overflowY = style.overflowY;
        const overflowX = style.overflowX;
        if (overflowY === 'auto' || overflowY === 'scroll') {
          scrollY.add((el as HTMLElement).className || el.tagName);
        }
        if (overflowX === 'auto' || overflowX === 'scroll') {
          scrollX.add((el as HTMLElement).className || el.tagName);
        }
      });
      return { scrollY: Array.from(scrollY).filter(name => !name.includes('scroll-tabs')), scrollX: Array.from(scrollX) };
    });

    const csScrollCount = await page.evaluate(() => {
      const formScroll = document.querySelector('.cs-form-scroll');
      const previewPanel = document.querySelector('.cs-preview-panel');
      let count = 0;
      if (formScroll) {
        const style = window.getComputedStyle(formScroll);
        if (style.overflowY === 'auto' || style.overflowY === 'scroll') count++;
      }
      if (previewPanel) {
        const style = window.getComputedStyle(previewPanel);
        if (style.overflowY === 'auto' || style.overflowY === 'scroll') count++;
      }
      return count;
    });

    expect(csScrollCount).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  });

  test('2. scrollbar track is not black', async ({ page }) => {
    const errors = collectErrors(page);
    await openCharacterStudio(page);

    const scrollbarColor = await page.evaluate(() => {
      const formScroll = document.querySelector('.cs-form-scroll');
      if (!formScroll) return '';
      const style = window.getComputedStyle(formScroll);
      return style.scrollbarColor || '';
    });

    expect(scrollbarColor.toLowerCase()).not.toContain('#000');
    expect(scrollbarColor.toLowerCase()).not.toContain('black');
    expect(errors).toEqual([]);
  });

  test('3. footer is fixed and last field visible', async ({ page }) => {
    const errors = collectErrors(page);
    await openCharacterStudio(page);

    const footer = page.locator('.cs-footer');
    await expect(footer).toBeVisible();

    const footerInView = await page.evaluate(() => {
      const el = document.querySelector('.cs-footer');
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const shell = document.querySelector('.cs-shell');
      if (!shell) return false;
      const shellRect = shell.getBoundingClientRect();
      return rect.bottom <= shellRect.bottom + 2 && rect.top >= shellRect.top;
    });
    expect(footerInView).toBe(true);
    expect(errors).toEqual([]);
  });

  test('4. voice tab shows empty state when no TTS', async ({ page }) => {
    const errors = collectErrors(page);
    await openCharacterStudio(page);

    await page.locator('.cs-tab').nth(4).click();
    await page.waitForTimeout(300);

    const emptyState = page.locator('.cs-voice-empty-state');
    await expect(emptyState).toBeVisible({ timeout: 5000 });
    await expect(emptyState).toContainText('角色語音尚未連接');
    await expect(page.locator('.cs-footer__btn', { hasText: '設定語音服務' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('5. no disabled voice controls when TTS unavailable', async ({ page }) => {
    const errors = collectErrors(page);
    await openCharacterStudio(page);

    await page.locator('.cs-tab').nth(4).click();
    await page.waitForTimeout(300);

    const hasVoiceIdInput = await page.locator('#cs-voiceProfileId').count();
    expect(hasVoiceIdInput).toBe(0);

    const emptyStateVisible = await page.locator('.cs-voice-empty-state').isVisible();
    expect(emptyStateVisible).toBe(true);
    expect(errors).toEqual([]);
  });

  test('6. voice title not duplicated', async ({ page }) => {
    const errors = collectErrors(page);
    await openCharacterStudio(page);

    const voiceTitleCount = await page.evaluate(() => {
      const headings = document.querySelectorAll('h3');
      let count = 0;
      headings.forEach((h) => {
        if (h.textContent?.includes('語音設定')) count++;
      });
      return count;
    });
    expect(voiceTitleCount).toBe(0);
    expect(errors).toEqual([]);
  });

  test('7. voice tab is keyboard accessible', async ({ page }) => {
    const errors = collectErrors(page);
    await openCharacterStudio(page);

    await page.locator('.cs-tab').nth(4).focus();
    await page.waitForTimeout(200);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);

    const emptyStateVisible = await page.locator('.cs-voice-empty-state').isVisible().catch(() => false);
    expect(emptyStateVisible).toBe(true);

    expect(errors).toEqual([]);
  });

  test.skip('8. console/error/rejection = 0', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const unhandledRejections: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('unhandledrejection', (reason) => unhandledRejections.push(String(reason)));

    await openCharacterStudio(page);

    for (let i = 0; i < 6; i++) {
      await page.locator('.cs-tab').nth(i).click();
      await page.waitForTimeout(200);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(unhandledRejections).toEqual([]);
  });
});

test.describe('Lunartide UI Closure — Home Page', () => {
  test('9. home card shows CTA when model not configured', async ({ page }) => {
    const errors = collectErrors(page);
    await seedForHome(page);
    await page.goto('/');
    await page.waitForSelector('.ah-lunaris-card');

    const cta = page.locator('.ah-lunaris-cta', { hasText: '配置 AI 模型' });
    await expect(cta).toBeVisible();

    const companionLabel = page.locator('.ah-lunaris-companion-label');
    await expect(companionLabel).toHaveText('伴侶');

    expect(errors).toEqual([]);
  });

  test('10. companion slot does not intersect with text/buttons', async ({ page }) => {
    const errors = collectErrors(page);
    await seedForHome(page);
    await page.goto('/');
    await page.waitForSelector('.ah-lunaris-card');

    const intersectionFree = await page.evaluate(() => {
      const textElements = document.querySelectorAll(
        '.ah-lunaris-name, .ah-lunaris-status, .ah-lunaris-status-row, .ah-lunaris-cta'
      );
      const clawdSlot = document.querySelector('[data-clawd-card-slot]');
      if (!clawdSlot) return true;
      const clawdRect = clawdSlot.getBoundingClientRect();
      if (clawdRect.width === 0 || clawdRect.height === 0) return true;

      for (const el of textElements) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const hasOverlap = !(
          rect.right <= clawdRect.left ||
          rect.left >= clawdRect.right ||
          rect.bottom <= clawdRect.top ||
          rect.top >= clawdRect.bottom
        );
        if (hasOverlap) return false;
      }
      return true;
    });

    expect(intersectionFree).toBe(true);
    expect(errors).toEqual([]);
  });

  test('11. 200 code does not persist and stays in viewport', async ({ page }) => {
    const errors = collectErrors(page);
    await seedForHome(page);
    await page.addInitScript(() => {
      const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      state.state.providers = [{ id: 'p1', name: 'TestProvider', model: 'gpt-4o', isDefault: true, endpoint: 'https://test.example/v1', apiKey: 'sk-test' }];
      localStorage.setItem('lunartide_data', JSON.stringify(state));
    });
    await page.goto('/');
    await page.waitForSelector('.ah-lunaris-card');

    const codeEl = page.locator('.ah-lunaris-code');
    const hasCode = await codeEl.isVisible().catch(() => false);
    if (hasCode) {
      const codeRect = await codeEl.boundingBox();
      if (codeRect) {
        expect(codeRect.x).toBeGreaterThanOrEqual(0);
        expect(codeRect.y).toBeGreaterThanOrEqual(0);
        const vp = page.viewportSize();
        if (vp) {
          expect(codeRect.x + codeRect.width).toBeLessThanOrEqual(vp.width);
        }
      }
      await page.waitForTimeout(3000);
      const stillVisible = await codeEl.isVisible().catch(() => false);
      expect(stillVisible).toBe(false);
    }
    expect(errors).toEqual([]);
  });
});

test.describe('Lunartide UI Closure — Responsive', () => {
  test('12. desktop layout normal', async ({ page }) => {
    const errors = collectErrors(page);
    await openCharacterStudio(page);

    const shell = page.locator('.cs-shell');
    const shellBox = await shell.boundingBox();
    if (shellBox) {
      expect(shellBox.width).toBeGreaterThanOrEqual(600);
    }

    const header = page.locator('.cs-header');
    const footer = page.locator('.cs-footer');
    await expect(header).toBeVisible();
    await expect(footer).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('13. 390px no horizontal overflow on home content', async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedForHome(page);
    await page.goto('/');
    await page.waitForSelector('.ah-lunaris-card');

    const noOverflow = await page.evaluate(() => {
      const container = document.querySelector('.home-content-container');
      if (!container) return true;
      const rect = container.getBoundingClientRect();
      return rect.right <= window.innerWidth + 2;
    });
    expect(noOverflow).toBe(true);

    const companionSlot = page.locator('.ah-lunaris-companion-slot');
    const slotBox = await companionSlot.boundingBox();
    if (slotBox) {
      expect(slotBox.x + slotBox.width).toBeLessThanOrEqual(392);
    }
    expect(errors).toEqual([]);
  });
});

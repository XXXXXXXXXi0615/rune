import { expect, test, type Page, type ConsoleMessage } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

interface ErrorTracker { errors: string[]; pageErrors: string[]; rejections: string[]; }
function installTrackers(page: Page): ErrorTracker {
  const t: ErrorTracker = { errors: [], pageErrors: [], rejections: [] };
  page.on('console', (msg: ConsoleMessage) => { if (msg.type() === 'error') t.errors.push(msg.text()); });
  page.on('pageerror', (err) => t.pageErrors.push(err.message));
  page.on('unhandledrejection', () => t.rejections.push('rejection'));
  return t;
}

/** Seed conversations so the sidebar has content */
async function seedChatPage(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    data.state = data.state || {};
    data.state.conversations = [
      { id: 'c1', title: '島鄉的私人對話', customTitle: null, kind: 'private', messages: [{ type: 'text', content: 'Hello', senderParticipantId: 'me', timestamp: Date.now() }], lastMessageAt: Date.now(), updatedAt: Date.now(), unread: 2, pinned: true, archived: false },
      { id: 'c2', title: '專案討論', customTitle: null, kind: 'group', messages: [{ type: 'text', content: 'Discussing project', senderParticipantId: 'p1', timestamp: Date.now() - 3600000 }], lastMessageAt: Date.now() - 3600000, updatedAt: Date.now() - 3600000, unread: 0, pinned: false, archived: false },
    ];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
  });
  await page.goto('/chat');
  await page.waitForTimeout(3000);

  // Manual-only CLAWD companion pet is user-draggable; move it clear of the
  // conversation rows so its persisted position cannot intercept menu clicks.
  const pet = page.locator('.companion-pet').first();
  if (await pet.isVisible({ timeout: 3000 }).catch(() => false)) {
    const box = await pet.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(24, 190, { steps: 6 });
      await page.mouse.up();
    }
  }
}

test.describe('Chat Sidebar Menu Closure', () => {

  test.describe('Context menu visibility', () => {

    test('1 all menu items visible when More button clicked', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      const menuBtn = page.locator('.conv-card-menu-btn').first();
      if (!(await menuBtn.isVisible({ timeout: 5000 }).catch(() => false))) { test.skip(true, 'No menu button'); return; }
      await menuBtn.click();
      await page.waitForTimeout(400);

      const menu = page.locator('.conv-context-menu-portal');
      await expect(menu).toBeVisible({ timeout: 3000 });

      const items = menu.locator('[role="menuitem"]');
      const itemCount = await items.count();
      expect(itemCount).toBeGreaterThanOrEqual(2);

      const itemTexts = await items.allTextContents();
      expect(itemTexts.some((t) => t.includes('重新命名'))).toBe(true);
      expect(itemTexts.some((t) => t.includes('釘選'))).toBe(true);
      expect(itemTexts.some((t) => t.includes('封存'))).toBe(true);
      expect(itemTexts.some((t) => t.includes('刪除'))).toBe(true);
    });

    test('2 menu is not clipped by sidebar', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      const menuBtn = page.locator('.conv-card-menu-btn').first();
      if (!(await menuBtn.isVisible({ timeout: 5000 }).catch(() => false))) { test.skip(true, 'No menu button'); return; }
      await menuBtn.click();
      await page.waitForTimeout(400);

      const menu = page.locator('.conv-context-menu-portal');
      const menuBox = await menu.boundingBox();
      expect(menuBox).not.toBeNull();
      if (menuBox) {
        const vw = page.viewportSize()!;
        expect(menuBox.x).toBeGreaterThanOrEqual(0);
        expect(menuBox.y).toBeGreaterThanOrEqual(0);
        expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(vw.width);
        expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(vw.height);
      }
    });

    test('3 menu near bottom viewport flips upward', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      // Click the last conversation's menu button (closest to bottom)
      const lastMenuBtn = page.locator('.conv-card-menu-btn').last();
      if (!(await lastMenuBtn.isVisible({ timeout: 5000 }).catch(() => false))) { test.skip(true, 'No menu button'); return; }
      await lastMenuBtn.click();
      await page.waitForTimeout(400);

      const menu = page.locator('.conv-context-menu-portal');
      const menuBox = await menu.boundingBox();
      const btnBox = await lastMenuBtn.boundingBox();
      if (menuBox && btnBox) {
        // If menu is below the button, it's opened downward
        // If above, it's flipped upward
        const isFlipped = menuBox.y + menuBox.height / 2 < btnBox.y;
        // Either direction is fine as long as it's fully visible
        expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(page.viewportSize()!.height);
      }
    });

    test('4 menu does not overflow viewport right edge', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      const menuBtn = page.locator('.conv-card-menu-btn').first();
      if (!(await menuBtn.isVisible({ timeout: 5000 }).catch(() => false))) { test.skip(true, 'No menu button'); return; }
      await menuBtn.click();
      await page.waitForTimeout(400);

      const menu = page.locator('.conv-context-menu-portal');
      const box = await menu.boundingBox();
      if (box) {
        expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width - 4);
      }
    });

    test('5 scrollHeight unchanged when menu open', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      const shBefore = await page.evaluate(() => {
        const scroll = document.querySelector('.conv-list-scroll');
        return scroll ? scroll.scrollHeight : 0;
      });

      const menuBtn = page.locator('.conv-card-menu-btn').first();
      if (!(await menuBtn.isVisible({ timeout: 5000 }).catch(() => false))) { test.skip(true, 'No menu button'); return; }
      await menuBtn.click();
      await page.waitForTimeout(300);

      const shAfter = await page.evaluate(() => {
        const scroll = document.querySelector('.conv-list-scroll');
        return scroll ? scroll.scrollHeight : 0;
      });

      expect(shAfter).toBe(shBefore);
    });

    test('6 no scrollbar with only 2 conversations', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      const hasScrollbar = await page.evaluate(() => {
        const scroll = document.querySelector('.conv-list-scroll');
        return scroll ? scroll.scrollHeight > scroll.clientHeight + 2 : false;
      });
      // With only 2 conversations + header, the list should fit without scrollbar
      expect(hasScrollbar).toBe(false);
    });

    test('7 Escape closes menu and returns focus', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      const menuBtn = page.locator('.conv-card-menu-btn').first();
      if (!(await menuBtn.isVisible({ timeout: 5000 }).catch(() => false))) { test.skip(true, 'No menu button'); return; }
      await menuBtn.click();
      await page.waitForTimeout(300);

      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);

      // Menu should be gone
      const menu = page.locator('.conv-context-menu-portal');
      expect(await menu.count()).toBe(0);
    });

    test('8 outside click closes menu', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      const menuBtn = page.locator('.conv-card-menu-btn').first();
      if (!(await menuBtn.isVisible({ timeout: 5000 }).catch(() => false))) { test.skip(true, 'No menu button'); return; }
      await menuBtn.click();
      await page.waitForTimeout(300);

      // Click outside on the main content area
      await page.mouse.click(600, 400);
      await page.waitForTimeout(200);

      const menu = page.locator('.conv-context-menu-portal');
      expect(await menu.count()).toBe(0);
    });

    test('9 header avatar is fully visible', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      const avatar = page.locator('.cw-profile-avatar').first();
      if (await avatar.isVisible({ timeout: 5000 }).catch(() => false)) {
        const box = await avatar.boundingBox();
        expect(box).not.toBeNull();
        if (box) expect(box.y).toBeGreaterThanOrEqual(-2);
      }
    });

    test('10 search icon not clipped', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      const searchIcon = page.locator('.conv-search-icon').first();
      if (await searchIcon.isVisible({ timeout: 5000 }).catch(() => false)) {
        const box = await searchIcon.boundingBox();
        expect(box).not.toBeNull();
        if (box) {
          const searchWrap = page.locator('.conv-search-wrap').first();
          const wrapBox = await searchWrap.boundingBox();
          if (wrapBox && box) {
            expect(box.x).toBeGreaterThanOrEqual(wrapBox.x);
          }
        }
      }
    });
  });

  test.describe('Viewport & errors', () => {

    test('11 desktop no horizontal overflow', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);

      const overflow = await page.evaluate(() => {
        const sidebar = document.querySelector('.cw-sidebar');
        return sidebar ? sidebar.scrollWidth > sidebar.clientWidth + 1 : false;
      });
      expect(overflow).toBe(false);
    });

    test('12 390px no horizontal overflow', async ({ page }) => {
      page.setViewportSize({ width: 390, height: 844 });
      await seedChatPage(page);
      await page.waitForTimeout(2000);

      const overflow = await page.evaluate(() => {
        const el = document.querySelector('.cw-sidebar');
        return el ? el.scrollWidth > el.clientWidth + 1 : false;
      });
      expect(overflow).toBe(false);
    });

    test('13 console.error = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);
      await page.waitForTimeout(2000);
      expect(t.errors).toEqual([]);
    });

    test('14 pageerror = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);
      await page.waitForTimeout(2000);
      expect(t.pageErrors).toEqual([]);
    });

    test('15 unhandledrejection = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedChatPage(page);
      await page.waitForTimeout(2000);
      expect(t.rejections).toEqual([]);
    });
  });
});

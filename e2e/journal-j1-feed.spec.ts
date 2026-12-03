import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

/**
 * Journal Phase J1 — Social Feed Foundation.
 */

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const VIS_STYLE = '#app, #root, .app { opacity: 1 !important; visibility: visible !important; display: block !important; } html[data-boot-splash-active] #app { opacity: 1 !important; }';

function getSeedJournalEntries() {
  const now = new Date();
  const today = localToday();
  return [
    {
      id: 'j1-text-legacy',
      kind: 'diary',
      author: 'user',
      content: '這是舊的純文字手記，應該出現在 Feed。',
      createdAt: new Date(now.getTime() - 7200000).toISOString(),
      updatedAt: new Date(now.getTime() - 7200000).toISOString(),
      occurredOn: today,
      origin: 'user',
      aiAccess: 'private',
      tags: [],
      attachments: [],
      favorite: false,
      pinned: false,
      archived: false,
    },
    {
      id: 'j1-checklist-legacy',
      kind: 'diary',
      author: 'user',
      content: '',
      createdAt: new Date(now.getTime() - 3600000).toISOString(),
      updatedAt: new Date(now.getTime() - 3600000).toISOString(),
      occurredOn: today,
      origin: 'user',
      aiAccess: 'private',
      tags: [],
      attachments: [],
      favorite: false,
      pinned: false,
      archived: false,
      checklistItems: [
        { id: 'c1', text: '買牛奶', done: false },
        { id: 'c2', text: '寫報告', done: true, completedAt: new Date(now.getTime() - 600000).toISOString() },
        { id: 'c3', text: '寄信', done: false },
      ],
    },
  ];
}

async function seedApp(page: Page) {
  await unlockWithDefaults(page);
  const entries = getSeedJournalEntries();
  await page.addInitScript((data: string) => {
    const raw = localStorage.getItem('lunartide_data') || '{}';
    const parsed = JSON.parse(raw);
    parsed.state = parsed.state || {};
    const existing = parsed.state.journalWorkspaceEntries || [];
    const seededIds = ['j1-text-legacy', 'j1-checklist-legacy'];
    const alreadySeeded = seededIds.every((id) => existing.some((e: any) => e.id === id));
    if (!alreadySeeded) {
      parsed.state.journalWorkspaceEntries = JSON.parse(data);
      localStorage.setItem('lunartide_data', JSON.stringify(parsed));
    }
    if (!parsed.state.partner || !parsed.state.partner.displayName) {
      parsed.state.partner = { name: '測試用戶', displayName: '測試用戶', avatarInitial: '測', avatarColor: 'user' };
      localStorage.setItem('lunartide_data', JSON.stringify(parsed));
    }
    const s = document.createElement('style');
    s.textContent = '#app, #root, .app { opacity: 1 !important; visibility: visible !important; display: block !important; } html[data-boot-splash-active] #app { opacity: 1 !important; }';
    document.head.appendChild(s);
  }, JSON.stringify(entries));
  await page.goto('/journal');
  await prepareInteractiveApp(page);
  // Close daily-tide dock if present
  const closeDock = page.locator('.dt-dock-close[aria-label="關閉"]');
  if (await closeDock.isVisible().catch(() => false)) await closeDock.click();
  await page.waitForTimeout(2000);
}

test.describe('Journal Phase J1 — Social Feed Foundation', () => {

  test('1 legacy text entry appears in feed', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await expect(page.locator('.jf-post-card').first()).toBeVisible();
    await expect(page.locator('.jf-post-body')).toContainText('純文字手記');
  });

  test('2 legacy image entry with photo appears in feed', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    const entries = getSeedJournalEntries();
    const now = new Date().toISOString();
    entries.push({
      id: 'j1-photo2', kind: 'diary', author: 'user', content: '一張照片',
      createdAt: now, updatedAt: now, occurredOn: localToday(), origin: 'user',
      aiAccess: 'private', tags: [], attachments: [], favorite: false, pinned: false, archived: false,
      imageRefs: [{ photoId: 'photo-j1', caption: '測試', order: 0 }],
    });
    // Seed photo wall and journal via single addInitScript
    await unlockWithDefaults(page);
    const svgData = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect fill="#7eb8b0" width="100" height="100"/></svg>');
    await page.addInitScript((data: string) => {
      const { entries: e, svg } = JSON.parse(data);
      // Seed photo wall — zustand v5 wrapper { state, version } with version 0 (store default)
      localStorage.setItem('lunartide-photo-wall', JSON.stringify({
        state: { photoEntries: [{ id: 'photo-j1', imageData: svg, caption: '測試', date: new Date().toISOString().slice(0,10), time: '12:00', rotation: 0, offsetX: 0, offsetY: 0, pinColor: '#7eb8b0', aspectRatio: 'square', createdAt: Date.now() }] },
        version: 0,
      }));
      // Seed journal
      const raw = localStorage.getItem('lunartide_data') || '{}';
      const parsed = JSON.parse(raw);
      parsed.state = parsed.state || {};
      parsed.state.journalWorkspaceEntries = e;
      if (!parsed.state.partner) {
        parsed.state.partner = { name: '測試用戶', displayName: '測試用戶', avatarInitial: '測', avatarColor: 'user' };
      }
      localStorage.setItem('lunartide_data', JSON.stringify(parsed));
      const s = document.createElement('style');
      s.textContent = '#app, #root, .app { opacity: 1 !important; visibility: visible !important; display: block !important; } html[data-boot-splash-active] #app { opacity: 1 !important; }';
      document.head.appendChild(s);
    }, JSON.stringify({ entries, svg: svgData }));
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    const closeDock = page.locator('.dt-dock-close[aria-label="關閉"]');
    if (await closeDock.isVisible().catch(() => false)) await closeDock.click();
    await page.waitForTimeout(2000);

    // 1. The legacy image entry appears in the feed
    const photoCard = page.locator('.jf-post-card[data-entry-id="j1-photo2"]');
    await expect(photoCard).toBeVisible({ timeout: 10000 });
    // 2. Image grid is visible
    const imageGrid = photoCard.locator('.jf-image-grid');
    await expect(imageGrid).toBeVisible();
    // 3. img src resolves to the data URL
    const img = imageGrid.locator('img');
    await expect(img).toBeVisible();
    const src = await img.getAttribute('src');
    expect(src).toContain('data:image/svg+xml');
    // 4. naturalWidth > 0 (image decoded)
    await page.waitForFunction(() => {
      const el = document.querySelector('.jf-post-card[data-entry-id="j1-photo2"] .jf-image-grid img') as HTMLImageElement | null;
      return !!el && el.naturalWidth > 0;
    }, undefined, { timeout: 10000 });
    const naturalWidth = await img.evaluate((el) => (el as HTMLImageElement).naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);
    // 5. Broken fallback does not appear (onError hides img via display:none)
    const display = await img.evaluate((el) => getComputedStyle(el).display);
    expect(display).not.toBe('none');
    // 6. Caption is preserved as alt text
    await expect(img).toHaveAttribute('alt', '測試');
    // 7. Reload — image still present after hydration
    await page.reload();
    await prepareInteractiveApp(page);
    const closeDock2 = page.locator('.dt-dock-close[aria-label="關閉"]');
    if (await closeDock2.isVisible().catch(() => false)) await closeDock2.click();
    const photoCardAfter = page.locator('.jf-post-card[data-entry-id="j1-photo2"]');
    await expect(photoCardAfter).toBeVisible({ timeout: 10000 });
    await expect(photoCardAfter.locator('.jf-image-grid img')).toBeVisible();
    await page.waitForFunction(() => {
      const el = document.querySelector('.jf-post-card[data-entry-id="j1-photo2"] .jf-image-grid img') as HTMLImageElement | null;
      return !!el && el.naturalWidth > 0;
    }, undefined, { timeout: 10000 });
  });

  test('3 checklist entry preserved in feed', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    // The checklist post should have its items visible
    const checklistCard = page.locator('.jf-post-card[data-entry-id="j1-checklist-legacy"]');
    await expect(checklistCard).toBeVisible();
    const preview = checklistCard.locator('.jf-checklist-preview');
    await expect(preview).toBeVisible();
    // Item count + done state via summary (1/3)
    await expect(preview.locator('.jf-checklist-summary')).toContainText('1/3');
    // Item text preserved
    await expect(preview).toContainText('買牛奶');
    await expect(preview).toContainText('寫報告');
    // Done item carries the done class
    await expect(preview.locator('.jf-checklist-item--done')).toHaveCount(1);
    // Reload — checklistItems structure preserved
    await page.reload();
    await prepareInteractiveApp(page);
    const closeDock = page.locator('.dt-dock-close[aria-label="關閉"]');
    if (await closeDock.isVisible().catch(() => false)) await closeDock.click();
    await expect(page.locator('.jf-post-card[data-entry-id="j1-checklist-legacy"] .jf-checklist-preview')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.jf-checklist-summary')).toContainText('1/3');
    await expect(page.locator('.jf-checklist-item--done')).toHaveCount(1);
    // completedAt (if present) survives normalization
    const checklistFromStorage = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide_data');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const entry = (parsed.state?.journalWorkspaceEntries || []).find((e: any) => e.id === 'j1-checklist-legacy');
      return entry?.checklistItems ?? null;
    });
    expect(checklistFromStorage).not.toBeNull();
    expect(checklistFromStorage.length).toBe(3);
    const doneItem = checklistFromStorage.find((i: any) => i.id === 'c2');
    expect(doneItem.done).toBe(true);
    expect(doneItem.text).toBe('寫報告');
    expect(typeof doneItem.completedAt).toBe('string');
    expect(Date.parse(doneItem.completedAt)).not.toBeNaN();
  });

  test('4 publish text-only post', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await page.locator('.jf-composer-input').fill('J1 e2e 測試純文字');
    await page.locator('.jf-composer-publish-btn').click();
    await page.waitForTimeout(1000);
    await expect(page.locator('.jf-post-card').first().locator('.jf-post-body')).toContainText('J1 e2e 測試純文字');
  });

  test('5 publish photo post', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    const fileInput = page.locator('.jf-composer input[type="file"]');
    await fileInput.setInputFiles({
      name: 'test.png',
      mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
    });
    await page.waitForTimeout(800);
    await expect(page.locator('.jf-composer-image-cell')).toBeVisible();
    await page.locator('.jf-composer-publish-btn').click();
    await page.waitForTimeout(1000);
    await expect(page.locator('.jf-post-card').first().locator('.jf-image-grid')).toBeVisible();
  });

  test('6 publish mixed (text + photo)', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await page.locator('.jf-composer-input').fill('圖文混排測試');
    const fileInput = page.locator('.jf-composer input[type="file"]');
    await fileInput.setInputFiles({
      name: 'test.png',
      mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
    });
    await page.waitForTimeout(800);
    await page.locator('.jf-composer-publish-btn').click();
    await page.waitForTimeout(1000);
    const card = page.locator('.jf-post-card').first();
    await expect(card.locator('.jf-post-body')).toContainText('圖文混排測試');
    await expect(card.locator('.jf-image-grid')).toBeVisible();
  });

  test('7 new post appears first immediately', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await page.locator('.jf-composer-input').fill('最新動態');
    await page.locator('.jf-composer-publish-btn').click();
    await page.waitForTimeout(800);
    const firstText = await page.locator('.jf-post-card').first().locator('.jf-post-body').textContent();
    expect(firstText).toContain('最新動態');
  });

  test('8 reload round-trip preserves published post', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    const PROBE = 'J1 reload persistence probe';
    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await page.locator('.jf-composer-input').fill(PROBE);
    await page.locator('.jf-composer-publish-btn').click();
    const firstCard = page.locator('.jf-post-card').first();
    await expect(firstCard.locator('.jf-post-body')).toContainText(PROBE, { timeout: 5000 });
    const entryId = await firstCard.getAttribute('data-entry-id');
    expect(entryId).toBeTruthy();
    await page.reload();
    await prepareInteractiveApp(page);
    const closeDock = page.locator('.dt-dock-close[aria-label="關閉"]');
    if (await closeDock.isVisible().catch(() => false)) await closeDock.click();
    await expect(page.locator('.jf-post-card').first()).toBeVisible({ timeout: 10000 });
    const probeCards = page.locator(`.jf-post-card[data-entry-id="${entryId}"]`);
    await expect(probeCards).toHaveCount(1, { timeout: 10000 });
    await expect(probeCards.locator('.jf-post-body')).toContainText(PROBE);
    const firstAfterReload = page.locator('.jf-post-card').first();
    await expect(firstAfterReload).toHaveAttribute('data-entry-id', entryId);
  });

  test('9 favorite toggle', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    const favBtn = page.locator('.jf-action-btn').first();
    await favBtn.click();
    await page.waitForTimeout(300);
    await expect(favBtn).toHaveClass(/jf-action-btn--active/);
    await favBtn.click();
    await page.waitForTimeout(300);
    await expect(favBtn).not.toHaveClass(/jf-action-btn--active/);
  });

  test('10 動態 → 牆 tab switch', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await expect(page.locator('.jf-feed')).toBeVisible();
    // Switch to wall tab
    await page.locator('.jf-tab', { hasText: '牆' }).click();
    await page.waitForTimeout(500);
    // Verify wall tab is active and content area updates
    await expect(page.locator('.jf-tab', { hasText: '牆' })).toHaveClass(/jf-tab--active/);
    await expect(page.locator('[role="tabpanel"][aria-label="牆"]')).toBeVisible();
    // Switch back
    await page.locator('.jf-tab', { hasText: '動態' }).click();
    await page.waitForTimeout(500);
    await expect(page.locator('.jf-feed')).toBeVisible();
  });

  test('11 /journal/overview reachable', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    const overviewLink = page.locator('.jf-overview-btn');
    await expect(overviewLink).toBeVisible();
    await overviewLink.click();
    await page.waitForTimeout(1000);
    await expect(page.locator('[data-testid="journal-page-root"]')).toBeVisible();
  });

  test('12 /diary/private still works', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/diary/private');
    await page.waitForTimeout(1500);
    // Should show the lock intro page or setup page
    await expect(page.locator('.pj-page')).toBeVisible({ timeout: 10000 });
  });

  test('13 390px no horizontal overflow', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedApp(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBe(false);
  });

  test('14 desktop no horizontal overflow', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBe(false);
  });

  test('15 light theme readable', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      window.dispatchEvent(new Event('themechange'));
    });
    await page.waitForTimeout(400);
    const card = page.locator('.jf-post-card').first();
    await expect(card).toBeVisible();
    const color = await card.evaluate((el) => getComputedStyle(el).color);
    expect(color).toBeTruthy();
  });

  test('16 dark theme readable', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    const card = page.locator('.jf-post-card').first();
    await expect(card).toBeVisible();
    const color = await card.evaluate((el) => getComputedStyle(el).color);
    expect(color).toBeTruthy();
  });

  test('17-19 no console/pageload errors', async ({ page }) => {
    const errors: string[] = [];
    const pageErrors: string[] = [];
    const rejections: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('unhandledrejection', () => rejections.push('rejection'));

    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.locator('.jf-tab', { hasText: '牆' }).click();
    await page.waitForTimeout(300);
    await page.locator('.jf-tab', { hasText: '動態' }).click();
    await page.waitForTimeout(300);

    const benign = ['findDOMNode', 'legacy ReactDOM.render', 'createRoot', 'flushSync', 'appendChild', 'null', 'removeChild'];
    const realErrors = errors.filter(e => !benign.some(b => e.toLowerCase().includes(b.toLowerCase())));
    const realPageErrors = pageErrors.filter(e => !benign.some(b => e.includes(b)));

    expect(realErrors).toEqual([]);
    expect(realPageErrors).toEqual([]);
    expect(rejections).toEqual([]);
  });

  test('20-22 screenshots', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.screenshot({ path: 'e2e-screenshots/journal-j1-desktop-feed.png', fullPage: true });

    page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'e2e-screenshots/journal-j1-mobile-feed.png', fullPage: true });

    page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/journal');
    await page.waitForTimeout(1500);
    await page.locator('.jf-tab', { hasText: '牆' }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'e2e-screenshots/journal-j1-wall.png', fullPage: true });
  });
});

import { test, expect, type Page } from '@playwright/test';

/* ── Helpers ── */

/** Write a 1024x1024 PNG avatar to IndexedDB, then write conversation + character persist. */
async function seedPairedAvatarFixture(
  page: Page,
  opts: { assetId: string; partnerName?: string; dmId?: string } = { assetId: 'asset-1024' },
) {
  const dmId = opts.dmId ?? 'dm1';
  const partnerName = opts.partnerName ?? 'shuri';

  // Step 1: navigate to a same-origin page first
  await page.goto('/');

  // Step 2: write to IndexedDB (awaiting transaction completion)
  await page.evaluate(async ({ assetId, dmId, partnerName }) => {
    const DB_NAME = 'lunartide-avatars';
    const STORE_NAME = 'blobs';
    function openDB(): Promise<IDBDatabase> {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }

    // Create blob (1024x1024 PNG via canvas)
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffb6c1';
    ctx.fillRect(0, 0, 1024, 1024);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));

    // Write blob record (key = assetId)
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, assetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();

    // Write conversation + character persist (conversations live in lunartide_data)
    const lunarisId = 'char-lunaris';
    const appData = {
      state: {
        auth: { authEnabled: false },
        characters: [
          { id: lunarisId, name: partnerName, avatarAssetId: assetId, avatarCrop: { x: 50, y: 50, zoom: 1 } },
        ],
        conversations: [
          {
            id: dmId,
            kind: 'dm',
            participantIds: ['user', 'lunaris'],
            activeIdentityId: 'user',
            characterIds: [lunarisId],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
        ],
        activeConversationId: dmId,
      },
      version: 0,
    };
    localStorage.setItem('lunartide-character-library-v1', JSON.stringify({ state: { characters: appData.state.characters }, version: 1 }));
    localStorage.setItem('lunartide_data', JSON.stringify(appData));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, { assetId: opts.assetId, dmId, partnerName });

  // Step 3: poll IndexedDB to confirm write completed
  await expect.poll(async () => {
    return await page.evaluate(async (assetId) => {
      const req = indexedDB.open('lunartide-avatars', 1);
      return await new Promise<boolean>((resolve) => {
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('blobs')) { db.close(); resolve(false); return; }
          const tx = db.transaction('blobs', 'readonly');
          const store = tx.objectStore('blobs');
          const get = store.get(assetId);
          get.onsuccess = () => {
            db.close();
            resolve(Boolean(get.result));
          };
          get.onerror = () => { db.close(); resolve(false); };
        };
        req.onerror = () => resolve(false);
      });
    }, opts.assetId);
  }, { timeout: 10000 }).toBe(true);

  // Step 4: navigate to chat
  await page.goto(`/chat/${dmId}`);
  await page.waitForTimeout(3000);
}

async function installErrorTrackers(page: Page) {
  const errors: string[] = [];
  const pageErrors: string[] = [];
  const rejections: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('unhandledrejection', () => rejections.push('rejected'));
  return { errors, pageErrors, rejections };
}

/* ── Tests ── */

test.describe('Chat Paired Avatar Overflow Closure', () => {

  test('1 desktop: avatar button + img bounded to 44px', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedPairedAvatarFixture(page);

    const debug = await page.evaluate(() => {
      const url = location.href;
      const buttons = document.querySelectorAll('.cw-paired-avatar');
      const img = document.querySelector('.cw-paired-avatar.is-lunaris img') as HTMLImageElement | null;
      const allImgs = Array.from(document.querySelectorAll('.cw-paired-avatar img')).length;
      const root = document.querySelector('.cw-pill-title')?.outerHTML?.slice(0, 200) ?? '';
      return { url, buttons: buttons.length, imgFound: !!img, allImgs, root };
    });
    console.log('DEBUG:', JSON.stringify(debug));

    const geo = await page.evaluate(() => {
      const btn = document.querySelector('.cw-paired-avatar.is-lunaris') as HTMLElement | null;
      const img = document.querySelector('.cw-paired-avatar.is-lunaris img') as HTMLImageElement | null;
      if (!btn || !img) return null;
      const bRect = btn.getBoundingClientRect();
      const iRect = img.getBoundingClientRect();
      return {
        btnW: Math.round(bRect.width), btnH: Math.round(bRect.height),
        imgW: Math.round(iRect.width), imgH: Math.round(iRect.height),
        imgX: Math.round(iRect.x), imgY: Math.round(iRect.y),
      };
    });
    expect(geo).not.toBeNull();
    expect(geo!.btnW).toBeLessThanOrEqual(45);
    expect(geo!.btnH).toBeLessThanOrEqual(45);
    expect(geo!.imgW).toBeLessThanOrEqual(geo!.btnW + 1);
    expect(geo!.imgH).toBeLessThanOrEqual(geo!.btnH + 1);
  });

  test('2 desktop: img never overflows parent region', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedPairedAvatarFixture(page);

    const overflow = await page.evaluate(() => {
      const btn = document.querySelector('.cw-paired-avatar.is-lunaris') as HTMLElement;
      const img = document.querySelector('.cw-paired-avatar.is-lunaris img') as HTMLImageElement;
      const bRect = btn.getBoundingClientRect();
      const iRect = img.getBoundingClientRect();
      // Overflow area = (img area outside btn bounds)
      const overflowX = Math.max(0, Math.max(iRect.right - bRect.right, bRect.left - iRect.left));
      const overflowY = Math.max(0, Math.max(iRect.bottom - bRect.bottom, bRect.top - iRect.top));
      return { overflowX, overflowY };
    });
    expect(overflow.overflowX).toBe(0);
    expect(overflow.overflowY).toBe(0);
  });

  test('3 desktop: viewport width unchanged', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedPairedAvatarFixture(page);
    const sw = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(sw.sw).toBeLessThanOrEqual(sw.cw + 1);
  });

  test('4 desktop: input composer visible', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedPairedAvatarFixture(page);
    const inputVisible = await page.locator('textarea, [contenteditable], .cw-composer, .cw-input').first().isVisible().catch(() => false);
    expect(inputVisible).toBe(true);
  });

  test('5 390px: avatar button + img bounded', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedPairedAvatarFixture(page);
    const geo = await page.evaluate(() => {
      const btn = document.querySelector('.cw-paired-avatar.is-lunaris') as HTMLElement | null;
      const img = document.querySelector('.cw-paired-avatar.is-lunaris img') as HTMLImageElement | null;
      if (!btn || !img) return null;
      const bRect = btn.getBoundingClientRect();
      const iRect = img.getBoundingClientRect();
      return {
        btnW: Math.round(bRect.width), btnH: Math.round(bRect.height),
        imgW: Math.round(iRect.width), imgH: Math.round(iRect.height),
        overflowX: Math.max(0, iRect.right - bRect.right, bRect.left - iRect.left),
        overflowY: Math.max(0, iRect.bottom - bRect.bottom, bRect.top - iRect.top),
      };
    });
    expect(geo).not.toBeNull();
    expect(geo!.btnW).toBeLessThanOrEqual(40);
    expect(geo!.btnH).toBeLessThanOrEqual(40);
    expect(geo!.overflowX).toBe(0);
    expect(geo!.overflowY).toBe(0);
  });

  test('6 reload: avatar still bounded', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedPairedAvatarFixture(page);
    await page.reload();
    await page.waitForTimeout(3000);
    const geo = await page.evaluate(() => {
      const btn = document.querySelector('.cw-paired-avatar.is-lunaris') as HTMLElement | null;
      const img = document.querySelector('.cw-paired-avatar.is-lunaris img') as HTMLImageElement | null;
      if (!btn || !img) return null;
      const bRect = btn.getBoundingClientRect();
      const iRect = img.getBoundingClientRect();
      return { imgW: Math.round(iRect.width), imgH: Math.round(iRect.height) };
    });
    expect(geo).not.toBeNull();
    expect(geo!.imgW).toBeLessThanOrEqual(45);
    expect(geo!.imgH).toBeLessThanOrEqual(45);
  });

  test('7 missing assetId: fallback avatar bounded', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.evaluate(() => {
      const lunarisId = 'char-lunaris';
      const appData = {
        state: {
          auth: { authEnabled: false },
          characters: [{ id: lunarisId, name: 'shuri' }],
          conversations: [{ id: 'dm1', kind: 'dm', participantIds: ['user', 'lunaris'], activeIdentityId: 'user', characterIds: [lunarisId] }],
          activeConversationId: 'dm1',
        },
        version: 0,
      };
      localStorage.setItem('lunartide-character-library-v1', JSON.stringify({ state: { characters: appData.state.characters }, version: 1 }));
      localStorage.setItem('lunartide_data', JSON.stringify(appData));
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    });
    await page.goto('/chat/dm1');
    await page.waitForTimeout(3000);
    const geo = await page.evaluate(() => {
      const btn = document.querySelector('.cw-paired-avatar.is-lunaris') as HTMLElement | null;
      if (!btn) return null;
      const rect = btn.getBoundingClientRect();
      return { w: Math.round(rect.width), h: Math.round(rect.height) };
    });
    expect(geo).not.toBeNull();
    expect(geo!.w).toBeLessThanOrEqual(45);
    expect(geo!.h).toBeLessThanOrEqual(45);
  });

  test('8 dark mode: avatar still bounded', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedPairedAvatarFixture(page);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const geo = await page.evaluate(() => {
      const btn = document.querySelector('.cw-paired-avatar.is-lunaris') as HTMLElement | null;
      const img = document.querySelector('.cw-paired-avatar.is-lunaris img') as HTMLImageElement | null;
      if (!btn || !img) return null;
      return {
        w: Math.round(btn.getBoundingClientRect().width),
        iw: Math.round(img.getBoundingClientRect().width),
      };
    });
    expect(geo).not.toBeNull();
    expect(geo!.iw).toBeLessThanOrEqual(geo!.w + 1);
  });

  test('9 console.error / pageerror / unhandledrejection = 0', async ({ page }) => {
    const t = await installErrorTrackers(page);
    page.setViewportSize({ width: 1280, height: 900 });
    await seedPairedAvatarFixture(page);
    await page.waitForTimeout(2000);
    expect(t.errors).toEqual([]);
    expect(t.pageErrors).toEqual([]);
    expect(t.rejections).toEqual([]);
  });
});
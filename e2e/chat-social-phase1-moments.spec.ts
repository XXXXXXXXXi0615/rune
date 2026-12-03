import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'e2e/screenshots';
const BOARD_KEY = 'lunartide-photo-wall';

const ONE_PIXEL_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

function boardPayload(count: number) {
  const now = Date.now();
  const items = [
    { id: 'board-text-1', type: 'note', title: '', note: '今天終於做完了。', pinned: false, createdAt: now - 2 * 60_000, updatedAt: now - 2 * 60_000, order: 0 },
    { id: 'board-text-2', type: 'note', title: '', note: '想喝冰的。', pinned: false, createdAt: now - 18 * 60_000, updatedAt: now - 18 * 60_000, order: 1 },
    { id: 'board-image-1', type: 'image', title: '窗邊的下午', note: '', imageUrl: ONE_PIXEL_PNG, mimeType: 'image/png', hasAlpha: true, pinned: false, createdAt: now - 40 * 60_000, updatedAt: now - 40 * 60_000, order: 2 },
  ];
  return { state: { boardItems: items.slice(0, count) }, version: 1 };
}

async function boot(page: Page, width = 1440, height = 900, boardCount = 3, forceSeed = false) {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, payload, forceSeed }) => {
    // Seed only when absent: after an in-test create + reload the canonical
    // store has newer data that must not be clobbered by the fixture.
    if (forceSeed || !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(payload));
  }, { key: BOARD_KEY, payload: boardPayload(boardCount), forceSeed });
  await page.setViewportSize({ width, height });
  await page.goto('/chat/moments', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByTestId('moments-board')).toBeVisible();
  if (process.env.CS_DEBUG) console.log('BOARD-RAW:', await page.evaluate((key) => localStorage.getItem(key)?.slice(0, 120), BOARD_KEY));
}

test.describe('CHAT SOCIAL PHASE 1 — Message Board → Moments', () => {
  test('既有文字與圖片留言在朋友圈可見（migration 不丟資料）', async ({ page }) => {
    await boot(page);
    await expect(page.getByTestId('moments-board-recent')).toContainText('今天終於做完了。');
    await expect(page.getByTestId('moments-board-recent')).toContainText('想喝冰的。');
    const imageCard = page.locator('[data-board-item-id="board-image-1"] .moments-board-card__image img');
    await expect(imageCard).toBeVisible();
    const identity = await page.evaluate(() => {
      const img = document.querySelector<HTMLImageElement>('[data-board-item-id="board-image-1"] .moments-board-card__image img')!;
      return img.getAttribute('src');
    });
    expect(identity).toBe(ONE_PIXEL_PNG);
    // Canonical owner unchanged: same key, no duplicate store.
    const stored = await page.evaluate((key) => localStorage.getItem(key), BOARD_KEY);
    expect(stored).toContain('board-text-1');
  });

  test('Home 不再渲染舊留言板，但資料保留', async ({ page }) => {
    await boot(page);
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.getByTestId('companion-board')).toHaveCount(0);
    const stored = await page.evaluate((key) => localStorage.getItem(key), BOARD_KEY);
    expect(stored).toContain('board-text-1');
  });

  test('ticker：0 條空態、1 條靜態、2+ 滾動、reduced-motion 靜態最新', async ({ page }) => {
    await boot(page, 1440, 900, 0, true);
    await expect(page.getByTestId('moon-broadcast')).toHaveAttribute('data-state', 'empty');
    await expect(page.getByTestId('moon-broadcast')).toContainText('還沒有留言。');

    await boot(page, 1440, 900, 1, true);
    await expect(page.getByTestId('moon-broadcast')).toHaveAttribute('data-state', 'single');
    await expect(page.getByTestId('moon-broadcast-static')).toContainText('今天終於做完了。');

    await boot(page, 1440, 900, 3, true);
    await expect(page.getByTestId('moon-broadcast')).toHaveAttribute('data-state', 'scrolling');
    const track = page.locator('.moon-broadcast__track');
    await expect(track).toHaveAttribute('data-animate', 'true');
    await expect(track).toHaveAttribute('aria-hidden', 'true');
    // hover pauses
    await page.locator('.moon-broadcast__viewport').hover();
    await expect(page.getByTestId('moon-broadcast')).toHaveAttribute('data-state', 'paused');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page, 1440, 900, 3, true);
    await expect(page.getByTestId('moon-broadcast')).toHaveAttribute('data-state', 'reduced');
    await expect(page.getByTestId('moon-broadcast-static')).toContainText('今天終於做完了。');
  });

  test('點擊 ticker 摘要開啟對應 canonical 留言', async ({ page }) => {
    await boot(page, 1440, 900, 1, true);
    await expect(page.getByTestId('moon-broadcast')).toHaveAttribute('data-state', 'single');
    await page.getByTestId('moon-broadcast-static').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('今天終於做完了。');
  });

  test('＋ 留言 走 canonical create workflow，reload 後仍在', async ({ page }) => {
    await boot(page, 1440, 900, 0);
    await page.getByTestId('moments-board-add').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.locator('textarea').fill('寫給自己的一句話。');
    await dialog.getByRole('button', { name: '加入留言板' }).click();
    if (process.env.CS_DEBUG) {
      for (let i = 0; i < 4; i++) {
        await page.waitForTimeout(1500);
        const dump = await page.evaluate((key) => ({ t: Date.now() % 100000, stored: localStorage.getItem(key)?.length ?? null, recent: Boolean(document.querySelector('[data-testid="moments-board-recent"]')), feed: Boolean(document.querySelector('[data-testid="moments-feed"]')), url: location.pathname + location.search }), BOARD_KEY);
        const locCount = await page.getByTestId('moments-board-recent').count();
        const locText = locCount ? await page.getByTestId('moments-board-recent').first().textContent() : null;
        console.log('CREATE-DUMP:', JSON.stringify(dump), 'locator:', locCount, JSON.stringify(locText)?.slice(0, 60));
      }
    }
    await expect(page.getByTestId('moments-board-recent')).toContainText('寫給自己的一句話。');
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    if (process.env.CS_DEBUG) console.log('AFTER-RELOAD:', await page.evaluate((key) => ({ board: (localStorage.getItem(key) ?? 'null').slice(0, 80), marker: localStorage.getItem('p3a-marker'), keys: Object.keys(localStorage).length }), BOARD_KEY));
    await page.evaluate(() => localStorage.setItem('p3a-marker', 'keep-me'));
    await expect(page.getByTestId('moments-board-recent')).toContainText('寫給自己的一句話。');
    await expect(page.getByTestId('moon-broadcast')).toContainText('寫給自己的一句話。');
  });

  test('responsive：390 / 430 / 1440 light+dark 無溢出、ticker 不被裁切', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      if (/ERR_(FAILED|CONNECTION_CLOSED|RESET|REFUSED)/.test(message.text())) return;
      errors.push(message.text());
    });
    await boot(page, 390, 844, 3);
    for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 900 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(250);
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        const geo = await page.evaluate(() => {
          const ticker = document.querySelector<HTMLElement>('[data-testid="moon-broadcast"]')!;
          const viewportEl = document.querySelector<HTMLElement>('.moon-broadcast__viewport')!;
          return {
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            tickerHeight: Math.round(ticker.getBoundingClientRect().height),
            tickerHiddenOverflow: getComputedStyle(ticker).overflow === 'hidden',
            addReachable: Boolean(document.querySelector('[data-testid="moments-board-add"]')),
          };
        });
        expect(geo.overflow, `${viewport.width} ${theme}`).toBe(0);
        expect(geo.tickerHeight, `${viewport.width} ${theme}`).toBeGreaterThanOrEqual(44);
        expect(geo.tickerHeight, `${viewport.width} ${theme}`).toBeLessThanOrEqual(52);
        expect(geo.tickerHiddenOverflow).toBe(true);
        expect(geo.addReachable).toBe(true);
        await page.screenshot({ path: `${EVIDENCE}/chat-social-p1-${viewport.width}-${theme}.png`, fullPage: false });
      }
    }
    expect(errors).toEqual([]);
  });
});

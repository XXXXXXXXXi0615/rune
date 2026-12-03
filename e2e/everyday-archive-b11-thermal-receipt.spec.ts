import { expect, test, type Page } from '@playwright/test';

/**
 * Everyday Archive B1.1 — Quick Spend + thermal receipt.
 *
 * The receipt animation is driven by a real persisted write, so every case here
 * starts from the canonical write and never from a mocked model.
 */

const EVIDENCE = 'docs/reports/evidence/b11-thermal-receipt';
const PAGE = '[data-testid="everyday-archive-page"]';
const DB_NAME = 'lunartide-life-ledger-v1';

type SeedOptions = {
  theme?: 'light' | 'dark';
  preset?: string;
  musicVolume?: number;
  paymentSources?: boolean;
};

async function seed(page: Page, options: SeedOptions = {}) {
  await page.addInitScript(({ theme, preset, musicVolume, paymentSources }) => {
    const now = new Date().toISOString();
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        theme,
        auth: { authEnabled: false, onboardingComplete: true },
        paymentSources: paymentSources
          ? [{ id: 'cash-1', name: '月光錢包', type: 'wallet', isArchived: false, createdAt: now, updatedAt: now }]
          : [],
      },
      version: 3,
    }));
    sessionStorage.setItem('lunartide_session', '1');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide-theme-preset', JSON.stringify({ state: { presetId: preset ?? 'lunar-tide' }, version: 0 }));
    localStorage.setItem('lunartide_music_store', JSON.stringify({ state: { volume: musicVolume ?? 0.8 }, version: 0 }));
    (window as unknown as { __sfx: unknown }).__sfx = { contexts: 0, oscillators: 0, buffers: 0 };
    const Native = window.AudioContext;
    class CountingAudioContext extends Native {
      constructor(...args: ConstructorParameters<typeof AudioContext>) {
        super(...args);
        const counters = (window as unknown as { __sfx: { contexts: number } }).__sfx;
        counters.contexts += 1;
        const createOscillator = this.createOscillator.bind(this);
        this.createOscillator = () => {
          (window as unknown as { __sfx: { oscillators: number } }).__sfx.oscillators += 1;
          return createOscillator();
        };
        const createBufferSource = this.createBufferSource.bind(this);
        this.createBufferSource = () => {
          (window as unknown as { __sfx: { buffers: number } }).__sfx.buffers += 1;
          return createBufferSource();
        };
      }
    }
    window.AudioContext = CountingAudioContext;
  }, {
    theme: options.theme ?? 'light',
    preset: options.preset ?? 'lunar-tide',
    musicVolume: options.musicVolume ?? 0.8,
    paymentSources: Boolean(options.paymentSources),
  });
}

async function openArchive(page: Page, width = 390, height = 844, options: SeedOptions = {}) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await seed(page, options);
  await page.setViewportSize({ width, height });
  await page.goto('/everyday-archive');
  await page.waitForSelector(PAGE, { timeout: 20000 });
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
  await page.evaluate(() => document.querySelectorAll('.update-center-backdrop').forEach((el) => el.remove()));
  await page.waitForTimeout(300);
}

async function readEntries(page: Page) {
  return page.evaluate(async (dbName) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(dbName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const tx = db.transaction('entries', 'readonly');
      const request = tx.objectStore('entries').getAll();
      request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return rows;
  }, DB_NAME);
}

async function soundCounters(page: Page) {
  return page.evaluate(() => (window as unknown as { __sfx: { contexts: number; oscillators: number; buffers: number } }).__sfx);
}

/** records every print state, so a slow runner cannot miss the printing frame */
async function watchPrintStates(page: Page) {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __printStates: string[] }).__printStates = seen;
    const record = () => {
      const sheet = document.querySelector('[data-testid="receipt-sheet"]');
      const state = sheet?.getAttribute('data-print-state');
      if (state && seen[seen.length - 1] !== state) seen.push(state);
    };
    new MutationObserver(record).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-print-state'] });
    record();
  });
}

async function printStates(page: Page) {
  return page.evaluate(() => (window as unknown as { __printStates: string[] }).__printStates);
}

/** lets the reveal transition finish before a screenshot, never before an assertion */
async function settle(page: Page) {
  await page.waitForTimeout(260);
}

async function fillQuick(page: Page, amount: string, title: string, extra: { currency?: string; note?: string; payment?: boolean } = {}) {
  await page.getByTestId('archive-quick-record').click();
  await expect(page.getByTestId('quick-record-sheet')).toBeVisible();
  await page.getByTestId('quick-amount').fill(amount);
  await page.getByTestId('quick-title').fill(title);
  if (extra.currency) await page.getByTestId('quick-currency').fill(extra.currency);
  if (extra.note || extra.payment) {
    await page.getByTestId('quick-more').click();
    if (extra.note) await page.getByTestId('quick-note').fill(extra.note);
    if (extra.payment) await page.getByTestId('quick-payment').selectOption('cash-1');
  }
}

function ihdr(buffer: Buffer) {
  expect(buffer.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test.describe('B1.1 · thermal print sequence', () => {
  test('a committed save feeds the paper, then reveals the actions', async ({ page }) => {
    await openArchive(page);
    await fillQuick(page, '135', '燕麥拿鐵');
    await watchPrintStates(page);
    const started = Date.now();
    await page.getByTestId('quick-save').click();

    const sheet = page.getByTestId('receipt-sheet');
    await expect(sheet).toBeVisible();
    await expect.poll(async () => (await printStates(page)).includes('printing'), { timeout: 3000 }).toBe(true);
    await expect(page.getByTestId('thermal-slot')).toBeVisible();
    await expect(page.getByTestId('receipt-actions')).toHaveAttribute('data-revealed', 'false');

    const animation = await page.evaluate(() => {
      const paper = document.querySelector('.thermal__paper')!;
      return { name: getComputedStyle(paper).animationName, clip: getComputedStyle(paper).clipPath };
    });
    expect(animation.name).toBe('thermal-feed');
    expect(animation.clip).toContain('inset');
    // catch the paper mid-feed rather than at 5% revealed
    await page.waitForTimeout(240);
    await page.screenshot({ path: `${EVIDENCE}/feed-390-light.png` });

    await expect(sheet).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });
    const elapsed = Date.now() - started;
    // slot lead-in + feed stay inside the 850–950ms beat even with write latency
    expect(elapsed).toBeGreaterThan(700);
    expect(elapsed).toBeLessThan(1800);
    await expect(page.getByTestId('receipt-actions')).toHaveAttribute('data-revealed', 'true');

    const settled = await page.evaluate(() => {
      const paper = document.querySelector('.thermal__paper')!;
      return { name: getComputedStyle(paper).animationName, clip: getComputedStyle(paper).clipPath };
    });
    // the paper is completely still and unclipped once ready
    expect(settled.name).toBe('none');
    expect(settled.clip).toBe('none');

    // feed cue = motor + wobble, completion cue = one blip
    expect(await soundCounters(page)).toEqual({ contexts: 1, oscillators: 3, buffers: 1 });
    await settle(page);
    await page.screenshot({ path: `${EVIDENCE}/ready-390-light.png` });

    const stored = await readEntries(page);
    expect(stored).toHaveLength(1);
    expect((stored[0].monetary as Record<string, number>).amountMinor).toBe(-13500);
    // an official LedgerCategory, not a free-form string
    expect((stored[0].monetary as Record<string, string>).categoryId).toBe('其他');
    expect((stored[0].monetary as Record<string, string>).accountId).toBe('default');
  });

  test('reduced motion shows the whole receipt at once and skips the feed cue', async ({ page }) => {
    await openArchive(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fillQuick(page, '10', '動效測試');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toBeVisible();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready');
    await expect(page.getByTestId('receipt-actions')).toHaveAttribute('data-revealed', 'true');
    const state = await page.evaluate(() => {
      const paper = document.querySelector('.thermal__paper')!;
      return { name: getComputedStyle(paper).animationName, clip: getComputedStyle(paper).clipPath };
    });
    expect(state.name).toBe('none');
    expect(state.clip).toBe('none');
    // one short confirmation blip, no 0.5s mechanical feed
    expect(await soundCounters(page)).toEqual({ contexts: 1, oscillators: 1, buffers: 0 });
    await settle(page);
    await page.screenshot({ path: `${EVIDENCE}/reduced-motion-390.png` });
  });

  test('the sound switch silences the next receipt', async ({ page }) => {
    await openArchive(page);
    await fillQuick(page, '20', '第一杯');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });
    expect((await soundCounters(page)).oscillators).toBe(3);

    await page.getByTestId('receipt-sound').click();
    await expect(page.getByTestId('receipt-sound')).toHaveText('音效關');
    await page.getByTestId('receipt-sheet').locator('.receipt-sheet__close').click();

    await fillQuick(page, '30', '第二杯');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });
    expect((await soundCounters(page)).oscillators).toBe(3);
  });

  test('a browser that blocks audio stays silent without breaking the save', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    await openArchive(page);
    // the browser refuses to construct an audio context at all
    await page.evaluate(() => {
      (window as unknown as { AudioContext: unknown }).AudioContext = class {
        constructor() { throw new Error('audio blocked by policy'); }
      };
    });
    await fillQuick(page, '42', '被封鎖的聲音');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2200 });
    await expect(page.getByTestId('receipt-paper')).toContainText('被封鎖的聲音');
    expect(await readEntries(page)).toHaveLength(1);
    expect(pageErrors).toEqual([]);
    await page.getByTestId('receipt-sheet').locator('.receipt-sheet__close').click();
    await expect(page.getByTestId('spend-list')).toContainText('被封鎖的聲音');
  });

  test('a failed write never prints and never beeps', async ({ page }) => {
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function patched(this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
        if (this.name === 'entries') throw new DOMException('blocked for the failure case', 'DataError');
        return put.apply(this, args);
      };
    });
    await openArchive(page);
    await fillQuick(page, '55', '寫不進去的紀錄');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('quick-record-sheet')).toHaveAttribute('data-phase', 'error');
    await expect(page.getByTestId('quick-save-error')).toContainText('保存失敗');
    await expect(page.getByTestId('quick-record-sheet')).toBeVisible();
    await expect(page.getByTestId('quick-title')).toHaveValue('寫不進去的紀錄');
    await expect(page.getByTestId('receipt-sheet')).toHaveCount(0);
    await expect(page.getByTestId('thermal-slot')).toHaveCount(0);
    expect((await soundCounters(page)).oscillators).toBe(0);
    await settle(page);
    await page.screenshot({ path: `${EVIDENCE}/save-failure-keeps-draft.png` });
  });

  test('double clicking save still writes exactly one record', async ({ page }) => {
    await openArchive(page);
    await fillQuick(page, '199', '重複點擊');
    await page.getByTestId('quick-save').click({ clickCount: 2, delay: 20 });
    await expect(page.getByTestId('receipt-sheet')).toBeVisible();
    await page.waitForTimeout(700);
    expect(await readEntries(page)).toHaveLength(1);
  });

  test('reopening from history prints nothing and makes no sound', async ({ page }) => {
    await openArchive(page);
    await fillQuick(page, '88', '歷史小票');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });
    await page.getByTestId('receipt-sheet').locator('.receipt-sheet__close').click();
    const afterSave = await soundCounters(page);

    await page.getByTestId('spend-list').locator('.spend-row').first().click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-receipt-mode', 'history');
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready');
    await expect(page.getByTestId('receipt-actions')).toHaveAttribute('data-revealed', 'true');
    await expect(page.getByTestId('thermal-slot')).toHaveCount(0);
    expect(await soundCounters(page)).toEqual(afterSave);
    await settle(page);
    await page.screenshot({ path: `${EVIDENCE}/history-390.png` });
  });

  test('closing mid print keeps the saved record', async ({ page }) => {
    await openArchive(page);
    await fillQuick(page, '64', '動畫中關閉');
    await watchPrintStates(page);
    await page.getByTestId('quick-save').click();
    await expect.poll(async () => (await printStates(page)).includes('printing'), { timeout: 3000 }).toBe(true);
    await page.getByTestId('receipt-sheet').locator('.receipt-sheet__close').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveCount(0);
    expect(await readEntries(page)).toHaveLength(1);
    await expect(page.getByTestId('archive-today-count')).toHaveText('1 筆');
  });
});

test.describe('B1.1 · paper content', () => {
  test('a long merchant name wraps and the total never breaks', async ({ page }) => {
    await openArchive(page);
    const longName = '月光限定版毛絨玩偶（附收藏卡與運費補貼）：第二波的長名稱測試，含刺繡吊牌與夜光徽章';
    await fillQuick(page, '1280.5', longName);
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });

    const metrics = await page.evaluate(() => {
      const paper = document.querySelector('.receipt-paper')!;
      const total = document.querySelector('[data-testid="receipt-total"]')!;
      const value = total.lastElementChild as HTMLElement;
      const name = document.querySelector('.receipt-paper__line-name') as HTMLElement;
      const paperBox = paper.getBoundingClientRect();
      const valueBox = value.getBoundingClientRect();
      return {
        valueHeight: Math.round(valueBox.height),
        valueLineHeight: parseFloat(getComputedStyle(value).lineHeight) || 18,
        valueRight: Math.round(valueBox.right),
        paperRight: Math.round(paperBox.right),
        paperLeft: Math.round(paperBox.left),
        nameOverflow: name.scrollWidth - name.clientWidth,
        totalWhiteSpace: getComputedStyle(value).whiteSpace,
      };
    });
    // one line, inside the paper
    expect(metrics.valueHeight).toBeLessThan(metrics.valueLineHeight * 1.6);
    expect(metrics.totalWhiteSpace).toBe('nowrap');
    expect(metrics.valueRight).toBeLessThanOrEqual(metrics.paperRight);
    // a long name wraps instead of pushing the amount out
    expect(metrics.nameOverflow).toBeLessThanOrEqual(1);
    await expect(page.getByTestId('receipt-total')).toContainText('TWD 1,280.50');
    await settle(page);
    await page.screenshot({ path: `${EVIDENCE}/long-name-390.png` });
  });

  test('multi currency keeps its own minor-unit digits', async ({ page }) => {
    await openArchive(page);
    for (const [amount, currency, expected] of [['1200', 'JPY', 'JPY 1,200'], ['12.34', 'USD', 'USD 12.34']] as const) {
      await fillQuick(page, amount, `跨境測試 ${currency}`, { currency });
      await page.getByTestId('quick-save').click();
      await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });
      await expect(page.getByTestId('receipt-paper')).toHaveAttribute('data-receipt-currency', currency);
      await expect(page.getByTestId('receipt-total')).toContainText(expected);
      await page.getByTestId('receipt-sheet').locator('.receipt-sheet__close').click();
    }
    const stored = await readEntries(page);
    expect(stored).toHaveLength(2);
    const byCurrency = Object.fromEntries(stored.map((entry) => {
      const monetary = entry.monetary as Record<string, string | number>;
      return [monetary.currency, monetary.amountMinor];
    }));
    expect(byCurrency).toEqual({ JPY: -1200, USD: -1234 });
  });

  test('a long receipt scrolls fully and exports a taller PNG', async ({ page }) => {
    await openArchive(page, 360, 640);
    const longTitle = `超長明細測試：${'月光手工皂與乾燥花束、'.repeat(24)}完`;
    await fillQuick(page, '9999', longTitle);
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });

    const body = await page.evaluate(() => {
      const el = document.querySelector('.receipt-sheet__body')!;
      return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
    });
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);

    await page.evaluate(() => {
      const el = document.querySelector('.receipt-sheet__body')!;
      el.scrollTop = el.scrollHeight;
    });
    await expect(page.locator('.receipt-paper__disclaimer')).toBeInViewport();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('receipt-download').click(),
    ]);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    const png = Buffer.concat(chunks);
    const size = ihdr(png);
    expect(size.width).toBe(720);
    expect(size.height).toBeGreaterThan(1000);
    await settle(page);
    await page.screenshot({ path: `${EVIDENCE}/long-receipt-360.png` });
  });

  test('privacy hides merchant, payment and note on the paper', async ({ page }) => {
    await openArchive(page, 390, 844, { paymentSources: true });
    await fillQuick(page, '260', '深夜書店', { note: '這行備註不該出現在分享圖裡', payment: true });
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });
    await expect(page.getByTestId('receipt-meta')).toContainText('月光錢包');
    await expect(page.locator('.receipt-paper__note')).toContainText('這行備註');

    await page.getByTestId('receipt-privacy-merchant').click();
    await page.getByTestId('receipt-privacy-payment').click();
    await page.getByTestId('receipt-privacy-note').click();
    await expect(page.getByTestId('receipt-merchant')).toHaveText('商家已隱藏');
    await expect(page.getByTestId('receipt-meta')).not.toContainText('月光錢包');
    await expect(page.locator('.receipt-paper__note')).toHaveCount(0);
    await expect(page.locator('.receipt-paper__line-name')).toHaveText('品項已隱藏');
    await expect(page.getByTestId('receipt-total')).toContainText('TWD 260.00');
    await settle(page);
    await page.screenshot({ path: `${EVIDENCE}/privacy-390.png` });
  });

  test('PNG export is a real image and the filename is sanitised', async ({ page }) => {
    await openArchive(page);
    await fillQuick(page, '99.99', '對帳/測試:小票');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });
    await expect(page.getByTestId('receipt-total')).toContainText('TWD 99.99');
    const stored = await readEntries(page);
    expect((stored[0].monetary as Record<string, number>).amountMinor).toBe(-9999);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('receipt-download').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^receipt-\d{4}-\d{2}-\d{2}-.*\.png$/);
    expect(download.suggestedFilename()).not.toContain('/');
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    const png = Buffer.concat(chunks);
    expect(png.length).toBeGreaterThan(8000);
    expect(ihdr(png).width).toBe(720);
    await expect(page.getByTestId('receipt-message')).toContainText('已匯出');
  });
});

test.describe('B1.1 · surfaces', () => {
  for (const [width, height] of [[360, 780], [430, 932]] as const) {
    test(`no horizontal overflow at ${width}px`, async ({ page }) => {
      await openArchive(page, width, height);
      await fillQuick(page, '350', '寬度測試');
      await page.getByTestId('quick-save').click();
      await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });
      const metrics = await page.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        sheet: (() => {
          const rect = document.querySelector('.receipt-sheet')!.getBoundingClientRect();
          return { left: Math.round(rect.left), right: Math.round(rect.right) };
        })(),
      }));
      expect(metrics.overflowX).toBeLessThanOrEqual(0);
      expect(metrics.sheet.left).toBeGreaterThanOrEqual(0);
      expect(metrics.sheet.right).toBeLessThanOrEqual(width);
      await settle(page);
      await page.screenshot({ path: `${EVIDENCE}/surface-${width}.png` });
    });
  }

  for (const [name, theme, preset] of [['dark', 'dark', 'lunar-tide'], ['pearl', 'light', 'rosy-mist']] as const) {
    test(`${name} theme keeps the paper readable`, async ({ page }) => {
      await openArchive(page, 390, 844, { theme, preset });
      await fillQuick(page, '420', '主題測試');
      await page.getByTestId('quick-save').click();
      await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });
      const colors = await page.evaluate(() => {
        const paper = document.querySelector('.receipt-paper')!;
        const paperStyle = getComputedStyle(paper);
        const sheet = getComputedStyle(document.querySelector('.receipt-sheet')!);
        return { background: paperStyle.backgroundColor, color: paperStyle.color, sheet: sheet.backgroundColor };
      });
      expect(colors.background).toContain('253');
      expect(colors.color).toContain('43');
      await settle(page);
      await page.screenshot({ path: `${EVIDENCE}/theme-${name}-390.png` });
    });
  }

  test('desktop keeps the sheet centred', async ({ page }) => {
    await openArchive(page, 1440, 900);
    await fillQuick(page, '700', '桌面測試');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-print-state', 'ready', { timeout: 2000 });
    const box = await page.evaluate(() => {
      const rect = document.querySelector('.receipt-sheet')!.getBoundingClientRect();
      return { width: Math.round(rect.width), left: Math.round(rect.left), right: Math.round(rect.right), viewport: window.innerWidth };
    });
    expect(box.width).toBeLessThanOrEqual(600);
    // centred, not pinned to the left edge
    const leftGap = box.left;
    const rightGap = box.viewport - box.right;
    expect(Math.abs(leftGap - rightGap)).toBeLessThan(4);
    await settle(page);
    await page.screenshot({ path: `${EVIDENCE}/desktop-1440.png` });
  });
});

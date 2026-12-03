import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

async function openTidewatch(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/tidewatch', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
}

async function seedRecords(page: Page, storeName: 'checkins' | 'writing_events', records: Record<string, unknown>[]) {
  await page.evaluate(async ({ storeName, records }) => {
    const request = indexedDB.open('lunartide-tidewatch-v1', 1);
    await new Promise<void>((resolve, reject) => { request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
    const db = request.result;
    const transaction = db.transaction(storeName, 'readwrite');
    const store = transaction.objectStore(storeName);
    records.forEach((record) => store.put(record));
    await new Promise<void>((resolve, reject) => { transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); });
    db.close();
  }, { storeName, records });
}

test.describe('TIDEWATCH Phase 1B-B.3', () => {
  test('guided Check-in exposes one radiogroup at a time and performs one canonical submit', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    const form = page.getByTestId('tidewatch-checkin-form');
    await expect(form).toContainText('1 / 4');
    await expect(form.getByRole('radiogroup')).toHaveCount(1);
    await form.getByRole('radio', { name: '創作' }).click();
    await form.getByRole('button', { name: '下一題' }).click();
    await expect(form).toContainText('2 / 4');
    await form.getByRole('radio', { name: '5 很好' }).click();
    await form.getByRole('button', { name: '下一題' }).click();
    await form.getByRole('radio', { name: '4 偏高' }).click();
    await form.getByRole('button', { name: '上一題' }).click();
    await expect(form).toContainText('2 / 4');
    await form.getByRole('button', { name: '下一題' }).click();
    await form.getByRole('button', { name: '下一題' }).click();
    await form.getByRole('radio', { name: '5 深度' }).click();
    await form.getByRole('button', { name: '送出報備' }).click();
    await expect(form).toHaveCount(0);
    const counts = await page.evaluate(async () => await new Promise<{ checkins: number; ledger: number }>((resolve, reject) => {
      const request = indexedDB.open('lunartide-tidewatch-v1', 1);
      request.onsuccess = () => { const db = request.result; const tx = db.transaction(['checkins', 'activity_events']); const checkins = tx.objectStore('checkins').count(); const events = tx.objectStore('activity_events').getAll(); tx.oncomplete = () => { resolve({ checkins: checkins.result, ledger: (events.result as { type: string }[]).filter((event) => event.type === 'checkin').length }); db.close(); }; tx.onerror = () => reject(tx.error); };
      request.onerror = () => reject(request.error);
    }));
    expect(counts).toEqual({ checkins: 1, ledger: 1 });
  });

  test('answer feedback: checkmark, receipt, descriptors, optional note and CTA contract', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    const form = page.getByTestId('tidewatch-checkin-form');
    await expect(form).toContainText('活動 1 / 4');
    await expect(form.locator('.checkin-float__progress i')).toHaveCount(4);
    await form.getByRole('radio', { name: '工作' }).click();
    const receipt = form.locator('.checkin-float__receipt');
    await expect(receipt).toContainText('已選擇');
    await expect(receipt).toContainText('工作');
    await form.getByRole('button', { name: '下一題' }).click();
    await expect(form).toContainText('心情 2 / 4');
    await expect(form.getByRole('button', { name: '下一題' })).toBeDisabled();
    const good = form.getByRole('radio', { name: '5 很好' });
    await good.click();
    await expect(good).toHaveAttribute('aria-checked', 'true');
    await expect(good.locator('.checkin-float__tick')).toHaveCSS('opacity', '1');
    await expect(form.getByRole('button', { name: '下一題' })).toBeEnabled();
    await expect(receipt).toContainText('很好 · 5 / 5');
    await expect(receipt).toContainText('狀態超讚，充滿動力');
    await form.getByRole('button', { name: '上一題' }).click();
    await expect(form).toContainText('活動 1 / 4');
    await expect(form.getByRole('radio', { name: '工作' })).toHaveAttribute('aria-checked', 'true');
    await form.getByRole('button', { name: '下一題' }).click();
    await form.getByRole('radio', { name: '4 不錯' }).click();
    await expect(receipt).toContainText('不錯 · 4 / 5');
    await expect(receipt).toContainText('心情愉快，蠻順利的');
    await form.getByRole('button', { name: '下一題' }).click();
    await expect(form).toContainText('能量 3 / 4');
    await form.getByRole('radio', { name: '4 偏高' }).click();
    await expect(receipt).toContainText('動力充足');
    await form.getByRole('button', { name: '下一題' }).click();
    await expect(form).toContainText('專注 4 / 4');
    await expect(form.getByRole('button', { name: '送出報備' })).toBeDisabled();
    const deep = form.getByRole('radio', { name: '5 深度' });
    await deep.click();
    await expect(receipt).toContainText('深度 · 5 / 5');
    await expect(receipt).toContainText('持續投入，不太想被打斷');
    await expect(form.getByRole('button', { name: '送出報備' })).toBeEnabled();
    await form.getByRole('button', { name: '＋ 補充說明' }).click();
    await form.getByRole('textbox', { name: '補充說明' }).fill('在寫代碼，不太想被打斷');
    await form.getByRole('button', { name: '送出報備' }).click();
    await expect(form).toHaveCount(0);
    const stored = await page.evaluate(async () => await new Promise<{ activity: string; mood: number; energy: number; focus: number; note?: string } | null>((resolve, reject) => {
      const request = indexedDB.open('lunartide-tidewatch-v1', 1);
      request.onsuccess = () => { const db = request.result; const tx = db.transaction('checkins'); const all = tx.objectStore('checkins').getAll(); tx.oncomplete = () => { resolve((all.result as Array<{ activity: string; mood: number; energy: number; focus: number; note?: string }>)[0] ?? null); db.close(); }; tx.onerror = () => reject(tx.error); };
      request.onerror = () => reject(request.error);
    }));
    expect(stored).toMatchObject({ activity: 'working', mood: 4, energy: 4, focus: 5, note: '在寫代碼，不太想被打斷' });
    const shadow = await page.locator('aside.checkin-float').evaluate((node) => getComputedStyle(node).boxShadow);
    expect(shadow).toContain('22px'); expect(shadow).not.toContain('46px');
    const pointerOutlines = await page.locator('.checkin-float__choices button').evaluateAll((els) => els.map((el) => getComputedStyle(el).outlineStyle));
    expect(pointerOutlines.every((outline) => outline === 'none')).toBe(true);
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    await page.getByRole('button', { name: '下一題' }).click();
    const poor = form.getByRole('radio', { name: '1 很差' });
    await poor.focus();
    await page.keyboard.press('Enter');
    await expect(poor).toHaveAttribute('aria-checked', 'true');
    await expect(receipt).toContainText('很差 · 1 / 5');
  });

  test('recent check-ins replace raw Timeline: max 3, human copy, no ledger writes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);
    await seedRecords(page, 'checkins', [
      { id: 'rc-1', createdAt: Date.now() - 23 * 60_000, activity: 'working', mood: 4, energy: 4, focus: 5 },
      { id: 'rc-2', createdAt: Date.now() - 2 * 60 * 60_000, activity: '整理月潮', mood: 3, energy: 3, focus: 3 },
      { id: 'rc-3', createdAt: Date.now() - 86_400_000, activity: 'studying', mood: 5, energy: 5, focus: 5 },
      { id: 'rc-4', createdAt: Date.now() - 3 * 86_400_000, activity: 'resting', mood: 2, energy: 2, focus: 2 },
    ]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    const section = page.getByTestId('tidewatch-recent-checkins');
    await expect(section).toBeVisible();
    await expect(section).toContainText('最近報備');
    const rows = section.locator('.tw-checkin-history-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('工作中');
    await expect(rows.nth(0)).toContainText('不錯 · 偏高 · 心流');
    await expect(rows.nth(0)).toContainText('23 分鐘前');
    await expect(rows.nth(1)).toContainText('整理月潮');
    await expect(rows.nth(1)).toContainText('普通 · 適中 · 集中');
    await expect(rows.nth(1)).toContainText('2 小時前');
    await expect(rows.nth(2)).toContainText('學習中');
    await expect(rows.nth(2)).toContainText('很好 · 很高 · 心流');
    await expect(rows.nth(2)).toContainText('昨天');
    const view = page.locator('[data-testid="tidewatch-user-view"]');
    await expect(view).not.toContainText('checkin');
    await expect(view).not.toContainText('TIMELINE');
    const ledgerBefore = await page.evaluate(async () => await new Promise<number>((resolve, reject) => {
      const request = indexedDB.open('lunartide-tidewatch-v1', 1);
      request.onsuccess = () => { const db = request.result; const tx = db.transaction('activity_events'); const count = tx.objectStore('activity_events').count(); tx.oncomplete = () => { resolve(count.result); db.close(); }; tx.onerror = () => reject(tx.error); };
      request.onerror = () => reject(request.error);
    }));
    // custom activity text rendered verbatim + row count stable after reload
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('tidewatch-recent-checkins').locator('.tw-checkin-history-row')).toHaveCount(3);
    await expect(page.getByTestId('tidewatch-recent-checkins')).toContainText('整理月潮');
    const ledgerAfter = await page.evaluate(async () => await new Promise<number>((resolve, reject) => {
      const request = indexedDB.open('lunartide-tidewatch-v1', 1);
      request.onsuccess = () => { const db = request.result; const tx = db.transaction('activity_events'); const count = tx.objectStore('activity_events').count(); tx.oncomplete = () => { resolve(count.result); db.close(); }; tx.onerror = () => reject(tx.error); };
      request.onerror = () => reject(request.error);
    }));
    expect(ledgerAfter).toBe(ledgerBefore);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });

  test('old Check-in nudge opens editing and returns to one idle entry without ledger writes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);
    await seedRecords(page, 'checkins', [{ id: 'old-checkin', createdAt: Date.now() - 3 * 60 * 60_000, activity: 'working', mood: 3, energy: 3, focus: 3 }]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    const nudge = page.getByTestId('checkin-nudge');
    await expect(nudge).toBeVisible();
    await expect(nudge).toContainText('3 小時前');
    await nudge.getByRole('button', { name: '去打卡' }).click();
    await expect(nudge).toHaveCount(0);
    await expect(page.getByTestId('tidewatch-checkin-form')).toBeVisible();
    await page.getByRole('button', { name: '收起 Check-in' }).click();
    const before = await page.evaluate(async () => await new Promise<number>((resolve, reject) => { const request = indexedDB.open('lunartide-tidewatch-v1', 1); request.onsuccess = () => { const db = request.result; const tx = db.transaction('activity_events'); const count = tx.objectStore('activity_events').count(); tx.oncomplete = () => { resolve(count.result); db.close(); }; tx.onerror = () => reject(tx.error); }; }));
    await expect(page.getByTestId('checkin-nudge')).toHaveCount(0);
    await expect(page.getByTestId('tidewatch-checkin-float')).toHaveAttribute('data-collapsed', 'true');
    const after = await page.evaluate(async () => await new Promise<number>((resolve, reject) => { const request = indexedDB.open('lunartide-tidewatch-v1', 1); request.onsuccess = () => { const db = request.result; const tx = db.transaction('activity_events'); const count = tx.objectStore('activity_events').count(); tx.oncomplete = () => { resolve(count.result); db.close(); }; tx.onerror = () => reject(tx.error); }; }));
    expect(after).toBe(before);
  });

  test('snooze and current-day suppression reuse the canonical nudge store', async ({ page }) => {
    await openTidewatch(page);
    await seedRecords(page, 'checkins', [{ id: 'old-checkin', createdAt: Date.now() - 3 * 60 * 60_000, activity: 'working', mood: 3, energy: 3, focus: 3 }]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('checkin-nudge')).toBeVisible();
    await page.getByRole('button', { name: '稍後' }).click();
    await expect(page.getByTestId('checkin-nudge')).toHaveCount(0);
    const snoozeState = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-tidewatch-nudge-v1') ?? '{}'));
    expect(snoozeState.state.snoozedUntil['checkin-reminder']).toBeGreaterThan(Date.now());
    await page.evaluate(() => localStorage.removeItem('lunartide-tidewatch-nudge-v1'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('checkin-nudge')).toBeVisible();
    await page.getByRole('button', { name: '不感興趣' }).click();
    await expect(page.getByTestId('checkin-nudge')).toHaveCount(0);
    const suppressionKeys = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('lunartide-tidewatch-nudge-v1') ?? '{}').state.snoozedUntil));
    expect(suppressionKeys.some((key: string) => key.startsWith('checkin-reminder:day:'))).toBe(true);
  });

  test('WORDTRACE uses compact forming and mature trend states without legacy cards', async ({ page }) => {
    const runtime = collectErrors(page);
    await openTidewatch(page);
    const summary = page.getByTestId('tidewatch-wordtrace');
    await expect(summary).toContainText('記錄正在形成');
    await expect(summary.locator('.tw-writing-grid,.tw-stat-card,.tw-breakdown-card')).toHaveCount(0);
    const now = Date.now();
    await seedRecords(page, 'writing_events', [0, 1, 2].map((day) => ({ id: `writing-${day}`, timestamp: now - day * 86_400_000, actor: 'user', surface: day === 0 ? 'chat' : 'moments', inputChars: 120, committedChars: 100 })));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('wordtrace-trend')).toBeVisible();
    await expect(page.getByTestId('wordtrace-trend').locator('i')).toHaveCount(7);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});

import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];

async function openTidewatch(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as Window & { __twUnhandled?: string[] }).__twUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __twUnhandled?: string[] }).__twUnhandled!.push(String(event.reason)));
  });
  await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('tidewatch-checkin-float')).toBeVisible();
}

async function point(page: Page) {
  return page.getByTestId('tidewatch-checkin-float').evaluate((node) => ({ left: node.getBoundingClientRect().left, top: node.getBoundingClientRect().top }));
}

async function dragBy(page: Page, locator: ReturnType<Page['locator']>, dx: number, dy: number) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('drag target has no box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 8 });
  await page.mouse.up();
}

test.describe('TIDEWATCH CheckInFloat + Rune art', () => {
  test('NOW is summary-only and controls the route-local collapsed edge pill', async ({ page }) => {
    await openTidewatch(page);
    await expect(page.getByTestId('tidewatch-checkin')).toContainText('尚無明確 Check-in');
    await expect(page.getByTestId('tidewatch-checkin')).not.toContainText('心情普通');
    await expect(page.getByTestId('tidewatch-checkin-float')).toHaveAttribute('data-collapsed', 'true');
    await expect(page.getByTestId('tidewatch-checkin-rune')).toBeVisible();
    const pill = page.getByRole('button', { name: '展開 Check-in：尚未報備' });
    await expect(pill).toContainText('尚未報備');
    await page.getByTestId('tidewatch-checkin').getByRole('button', { name: '打卡' }).click();
    await expect(page.getByTestId('tidewatch-checkin-form')).toBeVisible();
    await page.getByRole('button', { name: '收起 Check-in' }).click();
    await expect(page.getByTestId('tidewatch-checkin-float')).toHaveAttribute('data-collapsed', 'true');
    await pill.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('tidewatch-checkin-form')).toBeVisible();
  });

  for (const viewport of VIEWPORTS) test(`${viewport.width}×${viewport.height}: collapsed edge pill stays compact at the shared shell anchor`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openTidewatch(page);
      const geometry = await page.evaluate(() => {
        const float = document.querySelector<HTMLElement>('[data-testid="tidewatch-checkin-float"]')!.getBoundingClientRect();
        const art = document.querySelector<HTMLElement>('[data-testid="tidewatch-checkin-rune"]')!.getBoundingClientRect();
        const summary = document.querySelector<HTMLElement>('.checkin-float__pill-text')!.getBoundingClientRect();
        const dragStrip = document.querySelector<HTMLElement>('.checkin-float__drag-handle')!.getBoundingClientRect();
        const shell = document.querySelector('.tidewatch-shell')!.getBoundingClientRect();
        return { width: float.width, height: float.height, rightGap: shell.right - float.right, artOverlap: art.left < summary.right && art.right > summary.left && art.top < summary.bottom && art.bottom > summary.top, artLeftInside: art.left >= float.left, stripContained: dragStrip.left >= float.left && dragStrip.right <= float.right && dragStrip.top >= float.top - 1 && dragStrip.bottom <= float.bottom + 1 };
      });
      const expected = viewport.width === 360 ? [176, 190] : viewport.width === 390 ? [184, 200] : viewport.width === 430 ? [192, 208] : [200, 220];
      expect(geometry.width).toBeGreaterThanOrEqual(expected[0]); expect(geometry.width).toBeLessThanOrEqual(expected[1]);
      expect(geometry.height).toBeGreaterThanOrEqual(68); expect(geometry.height).toBeLessThanOrEqual(76);
      expect(geometry.rightGap).toBeGreaterThanOrEqual(13); expect(geometry.rightGap).toBeLessThanOrEqual(15);
      expect(geometry.artOverlap).toBe(false);
      expect(geometry.artLeftInside).toBe(true);
      expect(geometry.stripContained).toBe(true);
  });

  test('USER RADAR is placed between NOW and WRITING and reports insufficient data honestly', async ({ page }) => {
    await openTidewatch(page);
    await expect(page.getByTestId('tidewatch-user-radar')).toContainText('USER RADAR');
    await expect(page.getByTestId('tidewatch-user-radar')).toContainText('記錄 0 / 7 天');
    await expect(page.getByTestId('tidewatch-user-radar')).toContainText('數據正在形成');
    await expect(page.getByTestId('tidewatch-user-radar').locator('.tw-radar-value')).toHaveCount(0);
    const radarHeight = await page.getByTestId('tidewatch-user-radar').locator('.tw-radar-card').evaluate((node) => node.getBoundingClientRect().height);
    expect(radarHeight).toBeGreaterThanOrEqual(190); expect(radarHeight).toBeLessThanOrEqual(230);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    const lightGrid = await page.locator('.tw-radar-chart .tw-radar-grid').first().evaluate((node) => getComputedStyle(node).stroke);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const darkGrid = await page.locator('.tw-radar-chart .tw-radar-grid').first().evaluate((node) => getComputedStyle(node).stroke);
    expect(lightGrid).toMatch(/color\(srgb|rgba?\(/); expect(darkGrid).toMatch(/color\(srgb|rgba?\(/);
    expect(lightGrid).not.toBe(darkGrid);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const order = await page.evaluate(() => ['tidewatch-live', 'tidewatch-user-radar', 'tidewatch-wordtrace'].map((id) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top));
    expect(order[0]).toBeLessThan(order[1]); expect(order[1]).toBeLessThan(order[2]);
  });

  test('three check-in days enter mature radar without fabricating a writing baseline', async ({ page }) => {
    await openTidewatch(page);
    await page.evaluate(async () => {
      const request = indexedDB.open('lunartide-tidewatch-v1', 1);
      await new Promise<void>((resolve, reject) => { request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
      const db = request.result; const tx = db.transaction('checkins', 'readwrite'); const store = tx.objectStore('checkins');
      const now = Date.now();
      for (let day = 0; day < 3; day += 1) store.put({ id: `radar-${day}`, createdAt: now - day * 86_400_000, activity: 'working', mood: 4, energy: 3, focus: 5 });
      await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); db.close();
    });
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('tidewatch-user-radar')).toHaveAttribute('data-maturity', 'mature');
    await expect(page.getByTestId('tidewatch-user-radar')).toContainText('書寫活動');
    await expect(page.getByTestId('tidewatch-user-radar')).toContainText('基準形成中');
  });

  test('only handle moves: Rune and guided choices do not change float position', async ({ page }) => {
    await page.setViewportSize({ width: 430, height: 932 });
    await openTidewatch(page);
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    const handle = page.getByRole('button', { name: '拖動 Check-in 浮窗' });
    const beforeHandle = await point(page);
    await dragBy(page, handle, -55, -45);
    const afterHandle = await point(page);
    expect(afterHandle).not.toEqual(beforeHandle);
    const edges = await page.evaluate(() => { const shell = document.querySelector('.tidewatch-shell')!.getBoundingClientRect(); const float = document.querySelector('[data-testid="tidewatch-checkin-float"]')!.getBoundingClientRect(); return { left: shell.left + 14, right: shell.right - 14 - float.width }; });
    expect(Math.min(Math.abs(afterHandle.left - edges.left), Math.abs(afterHandle.left - edges.right))).toBeLessThanOrEqual(1);
    expect(await handle.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('none');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Tab');
    await handle.focus();
    await expect(handle).toBeFocused();
    const focus = await handle.evaluate((node) => { const control = node.getBoundingClientRect(); const root = node.closest('.checkin-float')!.getBoundingClientRect(); const style = getComputedStyle(node); return { outline: style.outlineStyle, width: style.outlineWidth, contained: control.left >= root.left && control.right <= root.right && control.top >= root.top && control.bottom <= root.bottom }; });
    expect(focus.outline).not.toBe('none'); expect(focus.width).toBe('2px'); expect(focus.contained).toBe(true);

    const artwork = page.getByTestId('tidewatch-checkin-rune');
    const beforeArt = await point(page);
    await dragBy(page, artwork, 45, 35);
    expect(await point(page)).toEqual(beforeArt);

    const beforeChip = await point(page);
    await page.getByTestId('tidewatch-checkin-form').getByRole('radio', { name: '創作' }).click();
    expect(await point(page)).toEqual(beforeChip);

    await page.getByRole('button', { name: '下一題' }).click();
    const moodChoice = page.getByRole('radio', { name: '4 不錯' });
    const beforeChoice = await page.getByTestId('checkin-utility-host').evaluate((node) => ({ edge: node.getAttribute('data-edge'), bottom: node.getBoundingClientRect().bottom }));
    await moodChoice.click();
    await expect(moodChoice).toHaveAttribute('aria-checked', 'true');
    const afterChoice = await page.getByTestId('checkin-utility-host').evaluate((node) => ({ edge: node.getAttribute('data-edge'), bottom: node.getBoundingClientRect().bottom }));
    expect(afterChoice).toEqual(beforeChoice);
  });

  test('Likert radios retain canonical answers, support arrows, receipts, progress return, and note persistence', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    const form = page.getByTestId('tidewatch-checkin-form');
    await form.getByRole('radio', { name: '工作' }).click();
    const summary = form.getByRole('navigation', { name: 'Check-in 回答摘要' });
    await expect(summary).toContainText('活動· 工作');
    await expect(summary).toContainText('心情· —');
    await expect(summary).not.toContainText(/心情\s*[1-5]|能量\s*[1-5]|專注\s*[1-5]/);
    await page.getByRole('button', { name: '下一題' }).click();

    const mood = form.getByRole('radio', { name: '3 普通' });
    await expect(form.getByRole('radio')).toHaveCount(5);
    await mood.focus();
    await page.keyboard.press('ArrowRight');
    await expect(form.getByRole('radio', { name: '4 不錯' })).toBeChecked();
    await expect(form.getByRole('status')).toContainText('不錯 · 4 / 5');
    await expect(summary).toContainText('心情· 不錯');
    const reaction = form.getByTestId('checkin-rune-reaction');
    await expect(reaction).toHaveCount(1);
    await expect(reaction).toHaveAttribute('data-reaction', 'smug');
    await expect(reaction.locator('img')).toHaveAttribute('src', /branding\/rune\/rune-logo-smug\.png$/);
    await expect(reaction.locator('img')).toHaveAttribute('alt', '');
    const hitTargets = await form.locator('.checkin-likert__point input').evaluateAll((nodes) => nodes.map((node) => { const rect = node.getBoundingClientRect(); return [rect.width, rect.height]; }));
    expect(hitTargets.every(([width, height]) => width >= 44 && height >= 44)).toBe(true);

    await page.getByRole('button', { name: '下一題' }).click();
    await form.getByRole('radio', { name: '3 適中' }).click();
    await page.getByRole('button', { name: '下一題' }).click();
    await form.getByRole('radio', { name: '5 深度' }).click();
    await expect(form.getByRole('status')).toContainText('持續投入，不太想被打斷');
    await form.getByRole('button', { name: '心情 · 不錯' }).click();
    await expect(form.getByRole('radio', { name: '4 不錯' })).toBeChecked();
    await form.getByRole('radio', { name: '2 有點低' }).click();
    await expect(form.getByRole('status')).toContainText('有點低 · 2 / 5');
    await expect(summary).toContainText('心情· 有點低');
    await expect(reaction).toHaveAttribute('data-reaction', 'neutral');
    await form.getByRole('button', { name: '專注 · 深度' }).click();
    await form.getByRole('button', { name: '＋ 補充說明' }).click();
    await form.getByRole('textbox', { name: '補充說明' }).fill('需要安靜完成這一段');
    await form.getByRole('button', { name: '送出報備' }).click();
    const stored = await page.evaluate(async () => await new Promise<{ mood: number; energy: number; focus: number; note?: string }>((resolve, reject) => {
      const request = indexedDB.open('lunartide-tidewatch-v1', 1);
      request.onsuccess = () => { const db = request.result; const tx = db.transaction('checkins'); const rows = tx.objectStore('checkins').getAll(); tx.oncomplete = () => { resolve(rows.result[0]); db.close(); }; tx.onerror = () => reject(tx.error); };
      request.onerror = () => reject(request.error);
    }));
    expect(stored).toMatchObject({ mood: 2, energy: 3, focus: 5, note: '需要安靜完成這一段' });
  });

  test('extreme handle drag clamps to shell, switch and Dock safe bounds', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    const handle = page.getByRole('button', { name: '拖動 Check-in 浮窗' });
    await dragBy(page, handle, -280, -520);
    await dragBy(page, handle, 300, 100);
    await expect.poll(() => page.evaluate(() => { const shell = document.querySelector('.tidewatch-shell')!.getBoundingClientRect(); const float = document.querySelector('[data-testid="tidewatch-checkin-float"]')!.getBoundingClientRect(); return shell.right - float.right; })).toBeGreaterThanOrEqual(13);
    const geometry = await page.evaluate(() => {
      const float = document.querySelector('[data-testid="tidewatch-checkin-float"]')!.getBoundingClientRect();
      const shell = document.querySelector('.tidewatch-shell')!.getBoundingClientRect();
      const tabs = document.querySelector('.tw-view-switch')!.getBoundingClientRect();
      const dock = document.querySelector('.mobile-tab-bar, .mobile-dock-reveal')?.getBoundingClientRect();
      return { float: { left: float.left, right: float.right, top: float.top, bottom: float.bottom }, shell: { left: shell.left, right: shell.right }, tabsBottom: tabs.bottom, dockTop: dock?.top ?? innerHeight, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(geometry.float.left).toBeGreaterThanOrEqual(geometry.shell.left + 13);
    expect(geometry.float.right).toBeLessThanOrEqual(geometry.shell.right - 13);
    expect(geometry.float.top).toBeGreaterThan(geometry.tabsBottom);
    expect(geometry.float.bottom).toBeLessThanOrEqual(geometry.dockTop - 11);
    expect(geometry.overflow).toBe(0);
  });

  test('submit uses canonical Check-in and Activity Ledger, reload preserves data but resets position', async ({ page }) => {
    await page.setViewportSize({ width: 430, height: 932 });
    await openTidewatch(page);
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    await dragBy(page, page.getByRole('button', { name: '拖動 Check-in 浮窗' }), -80, -80);
    const moved = await point(page);
    await page.getByTestId('tidewatch-checkin-form').getByRole('radio', { name: '工作' }).click();
    await page.getByRole('button', { name: '下一題' }).click();
    await page.getByRole('radio', { name: '4 不錯' }).click();
    await page.getByRole('button', { name: '下一題' }).click();
    await page.getByRole('radio', { name: '3 適中' }).click();
    await page.getByRole('button', { name: '下一題' }).click();
    await page.getByRole('radio', { name: '5 深度' }).click();
    await page.getByRole('button', { name: '送出報備' }).click();
    await expect(page.getByTestId('tidewatch-checkin')).toContainText('工作中');
    await expect(page.getByTestId('tidewatch-checkin-float').locator('.checkin-float__pill strong')).toContainText('工作中');
    await expect(page.getByRole('button', { name: /展開 Check-in，當前：工作中，剛剛/ })).toBeVisible();
    await expect(page.getByTestId('tidewatch-checkin-float')).toContainText('剛剛');
    await expect(page.getByTestId('tidewatch-checkin-float')).not.toContainText(/m ago|h ago/);
    const stored = await page.evaluate(async () => await new Promise<{ checkins: number; checkinEvents: number }>((resolve, reject) => {
      const request = indexedDB.open('lunartide-tidewatch-v1', 1);
      request.onsuccess = () => { const db = request.result; const tx = db.transaction(['checkins', 'activity_events']); const c = tx.objectStore('checkins').count(); const a = tx.objectStore('activity_events').getAll(); tx.oncomplete = () => { resolve({ checkins: c.result, checkinEvents: (a.result as { type: string }[]).filter((event) => event.type === 'checkin').length }); db.close(); }; tx.onerror = () => reject(tx.error); };
      request.onerror = () => reject(request.error);
    }));
    expect(stored.checkins).toBe(1); expect(stored.checkinEvents).toBe(1);
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('tidewatch-checkin')).toContainText('工作中');
    await expect(page.getByTestId('tidewatch-checkin-float')).toHaveAttribute('data-collapsed', 'true');
    await expect(page.getByRole('button', { name: /展開 Check-in，當前：工作中/ })).toBeVisible();
    expect(await point(page)).not.toEqual(moved);
  });

  test('quick pick is single-select and custom activity submits as canonical string', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    const group = page.getByRole('radiogroup', { name: '現在在做什麼？' });
    await expect(group).toBeVisible();
    await expect(group.getByRole('radio')).toHaveCount(6);
    const work = group.getByRole('radio', { name: '工作' });
    await work.click();
    await expect(work).toHaveAttribute('aria-checked', 'true');
    await expect(group.getByRole('radio', { name: '學習' })).toHaveAttribute('aria-checked', 'false');
    const customRadio = group.getByRole('radio', { name: '自訂' });
    await customRadio.click();
    await expect(customRadio).toHaveAttribute('aria-checked', 'true');
    await expect(work).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('checkin-custom-area')).toBeVisible();
    await expect(page.getByRole('button', { name: '下一題' })).toBeDisabled();
    await page.getByRole('textbox', { name: '自訂活動' }).fill('整理月潮');
    await expect(page.getByRole('button', { name: '下一題' })).toBeEnabled();
    await page.getByRole('button', { name: '下一題' }).click();
    await page.getByRole('radio', { name: '4 不錯' }).click();
    await page.getByRole('button', { name: '下一題' }).click();
    await page.getByRole('radio', { name: '3 適中' }).click();
    await page.getByRole('button', { name: '下一題' }).click();
    await page.getByRole('radio', { name: '4 集中' }).click();
    await page.getByRole('button', { name: '送出報備' }).click();
    await expect(page.getByTestId('tidewatch-checkin')).toContainText('整理月潮');
    await expect(page.getByRole('button', { name: /展開 Check-in，當前：整理月潮，剛剛/ })).toBeVisible();
    await expect(page.getByTestId('tidewatch-checkin-float')).not.toContainText(/月潮 ·/);
  });

  test('recent custom activities are derived from canonical check-in history only', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);
    await page.evaluate(async () => {
      const request = indexedDB.open('lunartide-tidewatch-v1', 1);
      await new Promise<void>((resolve, reject) => { request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
      const db = request.result; const tx = db.transaction('checkins', 'readwrite'); const store = tx.objectStore('checkins');
      const now = Date.now();
      store.put({ id: 'q-custom-1', createdAt: now - 60 * 60_000, activity: '整理月潮', mood: 4, energy: 3, focus: 4 });
      store.put({ id: 'q-custom-2', createdAt: now - 2 * 60 * 60_000, activity: '修 Music 頁面', mood: 3, energy: 4, focus: 3 });
      store.put({ id: 'q-custom-3', createdAt: now - 4 * 60 * 60_000, activity: '整理月潮', mood: 5, energy: 5, focus: 5 });
      store.put({ id: 'q-preset', createdAt: now - 3 * 60 * 60_000, activity: 'working', mood: 3, energy: 3, focus: 3 });
      await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); db.close();
    });
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    await page.getByRole('radio', { name: '自訂' }).click();
    const recent = page.getByTestId('checkin-custom-area').locator('.checkin-float__recent button');
    await expect(recent).toHaveCount(2);
    await expect(recent.nth(0)).toContainText('整理月潮');
    await expect(recent.nth(1)).toContainText('修 Music 頁面');
    await recent.nth(1).click();
    await expect(page.getByRole('textbox', { name: '自訂活動' })).toHaveValue('修 Music 頁面');
  });

  for (const viewport of VIEWPORTS) test(`${viewport.width}×${viewport.height}: art, controls and safe regions remain valid`, async ({ page }) => {
    const runtime = collectErrors(page);
    await page.setViewportSize(viewport);
    await openTidewatch(page);
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    const result = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const art = rect('[data-testid="tidewatch-checkin-rune"]'); const float = rect('[data-testid="tidewatch-checkin-float"]');
      const dock = document.querySelector('.mobile-tab-bar, .mobile-dock-reveal')?.getBoundingClientRect();
      const controls = [...document.querySelectorAll<HTMLElement>('.checkin-float button,.checkin-float input')].map((node) => { const r = node.getBoundingClientRect(); return Math.min(r.width, r.height); });
      const important = [...document.querySelectorAll<HTMLElement>('.checkin-float__drag-handle,.checkin-float__topline strong,.checkin-float__choices,.checkin-float__actions')].map((node) => node.getBoundingClientRect());
      const overlaps = important.some((r) => art.left < r.right && art.right > r.left && art.top < r.bottom && art.bottom > r.top);
      return { art: { left: art.left, top: art.top, right: art.right, bottom: art.bottom, height: art.height }, floatBottom: float.bottom, dockTop: dock?.top ?? innerHeight, minControl: Math.min(...controls), overlaps, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(result.art.left).toBeGreaterThanOrEqual(0); expect(result.art.top).toBeGreaterThanOrEqual(0);
    expect(result.art.right).toBeLessThanOrEqual(viewport.width); expect(result.art.bottom).toBeLessThanOrEqual(viewport.height);
    expect(result.art.height).toBeGreaterThanOrEqual(viewport.width <= 390 ? 80 : viewport.width <= 430 ? 90 : 96);
    expect(result.overlaps).toBe(false); expect(result.floatBottom).toBeLessThanOrEqual(result.dockTop - 11);
    expect(result.minControl).toBeGreaterThanOrEqual(44); expect(result.overflow).toBe(0);
    expect(runtime.consoleErrors).toEqual([]); expect(runtime.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __twUnhandled?: string[] }).__twUnhandled)).toEqual([]);
  });
});

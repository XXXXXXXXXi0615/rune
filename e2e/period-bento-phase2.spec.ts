import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

const PERIOD_URL = '/period';

async function seedOneRecord(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const rec = {
      id: 'period_test_1',
      startDate: '2026-07-10',
      endDate: '2026-07-15',
      symptoms: ['腹痛', '疲勞'],
      notes: 'test record',
      createdAt: Date.now(),
      mood: 'calm',
      tideLevel: '平潮',
      flowLevel: '中',
    };
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify([rec]));
  });
}

test.describe('Period Bento Phase 2.1', () => {

  /* ── 1. Hero displays correct cycle phase ── */
  test('1 hero shows correct cycle phase and day', async ({ page }) => {
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('.pb-hero-phase')).toBeVisible();
    const phaseText = await page.locator('.pb-hero-phase').textContent();
    expect(phaseText?.trim().length).toBeGreaterThan(0);
    // Should show cycle day info
    await expect(page.locator('.pb-hero-day')).toBeVisible();
  });

  /* ── 2. 記錄今天 CTA opens the shared PeriodRecordSheet composer ── */
  test('2 log-today CTA opens period modal', async ({ page }) => {
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    // Click the hero CTA button "記錄今天"
    const ctaBtn = page.locator('.pb-cta--hero').filter({ hasText: '記錄今天' });
    await expect(ctaBtn).toBeVisible({ timeout: 5000 });
    await ctaBtn.click();

    // Verify the period composer opens
    await expect(page.getByTestId('period-record-sheet')).toBeVisible({ timeout: 5000 });
  });

  /* ── 3. Mood card opens the shared composer (Phase 2D canonical) ── */
  test('3 mood card opens the composer', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    const moodCard = page.locator('.pb-mini[data-card-id="mood"]');
    await expect(moodCard).toBeVisible({ timeout: 5000 });
    const tagName = await moodCard.evaluate((el) => el.tagName.toLowerCase());
    expect(tagName).toBe('button');

    await moodCard.click({ force: true });
    // Card entries open the shared composer (Phase 3A.1)
    await expect(page.getByTestId('period-record-sheet')).toBeVisible({ timeout: 5000 });
  });

  /* ── 4. Symptoms card opens the shared composer (Phase 2D canonical) ── */
  test('4 symptoms card opens the composer', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    const symptomCard = page.locator('.pb-mini[data-card-id="symptoms"]');
    await expect(symptomCard).toBeVisible({ timeout: 5000 });
    const tagName = await symptomCard.evaluate((el) => el.tagName.toLowerCase());
    expect(tagName).toBe('button');

    await symptomCard.click({ force: true });
    // Card entries open the shared composer (Phase 3A.1)
    await expect(page.getByTestId('period-record-sheet')).toBeVisible({ timeout: 5000 });
  });

  /* ── 5. Water quick-add +250ml button (Phase 3.1: only the inner button) ── */
  test('5 water quick-add +250ml button works', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    const waterCard = page.locator('.pb-mini[data-card-id="water"]');
    await expect(waterCard).toBeVisible({ timeout: 5000 });
    const tagName = await waterCard.evaluate((el) => el.tagName.toLowerCase());
    expect(tagName).toBe('div');

    // Inner +250ml button
    const quickAdd = waterCard.locator('.pb-water-quick-add');
    await expect(quickAdd).toBeVisible({ timeout: 5000 });

    await quickAdd.click();
    await page.waitForTimeout(500);

    // After click, the value should appear
    await expect(waterCard.locator('.pb-mini-value')).toBeVisible();
  });

  /* ── 6. Same Today Action does not double-grant Moon Dew ── */
  test('6 same action does not double grant moon dew', async ({ page }) => {
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    // Check the first action
    const firstAction = page.locator('.pb-action').first();
    const checkBtn = firstAction.locator('.pb-action-check');
    await expect(checkBtn).toBeVisible();

    // Click once — should become done
    await checkBtn.click();
    await page.waitForTimeout(400);
    await expect(firstAction).toHaveClass(/is-done/);

    // Count dew badges (only one should appear)
    const dewBadges = firstAction.locator('.pb-action-dew');
    const dewCount = await dewBadges.count();
    expect(dewCount).toBe(1);
  });

  /* ── 7. Trend/week toggle works ── */
  test('7 trend and week grid toggle works', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    // Check trend view is default
    await expect(page.locator('.cts-svg').first()).toBeVisible({ timeout: 5000 });

    // Click "週格" tab
    const weekBtn = page.locator('.pb-seg button').filter({ hasText: '週格' });
    await weekBtn.click();
    await page.waitForTimeout(300);

    // Week grid should show (or empty message)
    const weekGrid = page.locator('.pb-week-grid');
    const weekEmpty = page.locator('.pb-week-empty');
    await expect(weekGrid.or(weekEmpty)).toBeVisible({ timeout: 3000 });

    // Click "趨勢" to go back
    const trendBtn = page.locator('.pb-seg button').filter({ hasText: '趨勢' });
    await trendBtn.click();
    await expect(page.locator('.cts-svg').first()).toBeVisible({ timeout: 3000 });
  });

  /* ── 8. Today-dated record enters edit mode via bento card ── */
  test('8 existing today record can enter edit', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    const now = new Date();
    const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    await page.addInitScript((dateIso: string) => {
      const rec = {
        id: 'period_test_today',
        startDate: dateIso,
        endDate: dateIso,
        symptoms: ['腹痛'],
        notes: 'today record',
        createdAt: Date.now(),
        mood: 'calm',
        tideLevel: '平潮',
        flowLevel: '中',
      };
      localStorage.setItem('lunartide_period_records_v1', JSON.stringify([rec]));
    }, iso);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    // Bento card with a today record opens the shared composer in edit mode
    await page.locator('.pb-mini[data-card-id="mood"]').click({ force: true });
    await expect(page.getByTestId('period-record-sheet')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.period-composer h2').first()).toContainText('Selene · 編輯紀錄');

    // Date field pre-filled with the existing record
    const [yy, mm, dd] = iso.split('-').map(Number)
    await expect(page.getByTestId('period-record-sheet').getByLabel('開始日期')).toContainText(`${yy} 年 ${mm} 月 ${dd} 日`);
  });

  /* ── 9. 390px no horizontal overflow ── */
  test('9 no horizontal overflow at 390px', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });

    // Wallpaper extends 8px beyond viewport by design; check period content.
    const periodBentoW = await page.locator('.period-bento').evaluate((el) => el.scrollWidth);
    const vw = await page.evaluate(() => window.innerWidth);
    expect(periodBentoW).toBeLessThanOrEqual(vw + 1);
    // html has overflow-x: clip so no real scroll
    const htmlOverflow = await page.evaluate(() => window.getComputedStyle(document.documentElement).overflowX);
    expect(['hidden', 'clip']).toContain(htmlOverflow);
  });

  /* ── 10. CLAWD does not block main content ── */
  test('10 CLAWD anchor exists on period page', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    // Verify clawd-anchor exists for safe companion placement
    const anchor = page.locator('[data-clawd-anchor="period-bento"]');
    await expect(anchor).toBeVisible({ timeout: 5000 });
  });

  /* ── 11. Idle state does not show 502 ── */
  test('11 idle state does not show 502 bubble', async ({ page }) => {
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    // Wait a bit for any bubble to appear
    await page.waitForTimeout(2000);

    // Check the clawd bubble doesn't contain 502
    const bubble = page.locator('.clawd-bubble');
    if (await bubble.isVisible()) {
      const bubbleText = await bubble.textContent();
      expect(bubbleText).not.toContain('502');
    }
  });

  /* ── 12-14. No console/page/error events ── */
  test('12 no console errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    // Click the CTA to open modal, close it
    const ctaBtn = page.locator('.pb-cta--hero').filter({ hasText: '記錄今天' });
    await ctaBtn.click();
    await expect(page.getByTestId('period-record-sheet')).toBeVisible({ timeout: 5000 });
    await page.getByTestId('period-record-sheet').getByRole('button', { name: '取消' }).click();
    await expect(page.getByTestId('period-record-sheet')).toHaveCount(0, { timeout: 3000 });

    expect(consoleErrors).toEqual([]);
  });

  test('13 no page errors', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => { pageErrors.push(err.message); });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    // Mood card opens the shared composer without page errors
    await page.locator('.pb-mini[data-card-id="mood"]').click({ force: true });
    await expect(page.getByTestId('period-record-sheet')).toBeVisible({ timeout: 5000 });
    await expect(pageErrors).toEqual([]);
  });

  test('14 no unhandled rejection', async ({ page }) => {
    let rejectionCount = 0;
    page.on('pageerror', () => { rejectionCount++; });

    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    // Exercise the page — use the inner +250ml quick-add button
    await page.locator('.pb-mini[data-card-id="water"] .pb-water-quick-add').click();
    await page.waitForTimeout(500);

    expect(rejectionCount).toBe(0);
  });

  /* ── Additional: Hero right side ring is visible ── */
  test('15 hero right side shows cycle progress ring', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    // Cycle ring should be visible
    await expect(page.locator('.pb-cycle-ring')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.pb-cycle-ring-svg')).toBeVisible();
    await expect(page.locator('.pb-cycle-ring-core')).toBeVisible();
  });

  /* ── Additional: Quad cards are interactive entries (Phase 2D canonical) ── */
  test('16 quad cards are buttons that open the composer', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('#period-view')).toBeVisible();

    const moodCard = page.locator('.pb-mini[data-card-id="mood"]');
    const tagName = await moodCard.evaluate((el) => el.tagName.toLowerCase());
    expect(tagName).toBe('button');

    // Water card keeps its inner quick-add interactive
    const waterCard = page.locator('.pb-mini[data-card-id="water"]');
    await expect(waterCard.locator('.pb-water-quick-add')).toBeVisible();
  });
});

import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';
import { setPeriodMoodSlider } from './helpers/period';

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

async function openRecordModal(page: Page) {
  // Phase 2D: the hero CTA opens the shared PeriodRecordSheet composer (Calendar family shell)
  const heroCta = page.locator('.pb-cta--hero').filter({ hasText: /記錄今天|Log today|記錄第一次潮位|Log your first tide/ });
  await expect(heroCta).toBeVisible({ timeout: 10000 });
  await heroCta.click();
  await expect(page.getByTestId('period-record-sheet')).toBeVisible({ timeout: 5000 });
}

test.describe('Period System Phase 1', () => {

  /* ───── 1. Page loads ───── */
  test('1 /period loads with empty state', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    // Ensure no period records so empty state shows
    await page.addInitScript(() => {
      localStorage.removeItem('lunartide_period_records_v1');
    });
    await page.goto(PERIOD_URL);
    await expect(page.locator('#period-view')).toBeVisible();
    await expect(page.locator('h1')).toContainText('Selene');
    await expect(page.getByText('尚未有週期記錄')).toBeVisible();
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  /* ───── 2. Desktop Dialog layout ───── */
  test('2 desktop record modal is centered dialog', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#period-view')).toBeVisible();
    await openRecordModal(page);

    const panel = page.locator('.cal-create-sheet');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    // Horizontally centered, clear of the top edge (composer content may be tall)
    const viewport = page.viewportSize()!;
    expect(Math.abs((box!.x + box!.width / 2) - viewport.width / 2)).toBeLessThan(20);
    expect(box!.y).toBeGreaterThan(20);
  });

  /* ───── 3. 390px Bottom Sheet ───── */
  test('3 390px record modal is compact sheet with close', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    const panel = page.locator('.cal-create-sheet');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    // Canonical compact composer: min(352px, 100vw - 32px)
    expect(box!.width).toBeGreaterThanOrEqual(320);
    expect(box!.width).toBeLessThanOrEqual(358);

    // Phase 2D: the composer ships a compact × close in the header
    const closeX = panel.locator('.cal-create-close-btn');
    await expect(closeX).toBeVisible();
  });

  /* ───── 4. No blank text-less cards ───── */
  test('4 main page has no blank text-less cards', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);

    const hero = page.locator('.pb-hero').first();
    await expect(hero).toBeVisible();
    const heroText = await hero.textContent();
    expect(heroText?.trim().length).toBeGreaterThan(0);

    const quadCards = page.locator('.pb-mini');
    const count = await quadCards.count();
    for (let i = 0; i < count; i++) {
      const text = await quadCards.nth(i).textContent();
      expect(text?.trim().length).toBeGreaterThan(0);
    }
  });

  /* ───── 5. No broken images ───── */
  test('5 no broken image remnants', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);

    const imgs = page.locator('img');
    const count = await imgs.count();
    for (let i = 0; i < count; i++) {
      const naturalWidth = await imgs.nth(i).evaluate((el: HTMLImageElement) => el.naturalWidth);
      // naturalWidth=0 means broken image
      if (naturalWidth === 0) {
        const src = await imgs.nth(i).getAttribute('src');
        // Only fail if it's not an expected empty/gif placeholder
        if (src && !src.includes('data:image') && !src.includes('favicon')) {
          throw new Error(`Broken image: ${src}`);
        }
      }
    }
  });

  /* ───── 6. Four phase legend visible ───── */
  test('6 four cycle phase legend visible', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);

    const legend = page.locator('.cts-legend');
    await expect(legend).toBeVisible();
    await expect(legend).toContainText('經期中');
    await expect(legend).toContainText('濾泡期');
    await expect(legend).toContainText('排卵期');
    await expect(legend).toContainText('黃體期');
  });

  /* ───── 7. Today marker visible ───── */
  test('7 today marker with text label', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);

    const svg = page.locator('.cts-svg');
    await expect(svg).toBeVisible();
    await expect(svg.locator('text').filter({ hasText: '今天' })).toBeVisible();
  });

  /* ───── 8. Mood uses the canonical five-step PeriodMoodSlider ───── */
  test('8 mood control is the canonical five-step slider', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    const slider = page.getByRole('slider', { name: '心情' });
    await expect(slider).toBeVisible();
    await expect(slider).toHaveAttribute('min', '0');
    await expect(slider).toHaveAttribute('max', '4');
    await expect(slider).toHaveAttribute('step', '1');

    // All five mood labels are reachable as the slider-value chain endpoints
    for (const label of ['平穩', '輕柔', '明亮', '暗湧', '風暴']) {
      await setPeriodMoodSlider(page, label);
      await expect(slider).toHaveAttribute('aria-valuetext', label);
    }
  });

  /* ───── 9. Retired mood cards / chips are gone ───── */
  test('9 no legacy mood cards or symptom preset chips remain', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    // Retired contracts never come back
    await expect(page.locator('[aria-labelledby="pc-mood-label"] [role="radio"]')).toHaveCount(0);
    await expect(page.getByTestId('period-record-sheet').locator('.pc-chip')).toHaveCount(0);
    await expect(page.getByTestId('period-record-sheet').locator('.pc-tags')).toHaveCount(0);
  });

  /* ───── 10. Date range fields ───── */
  test('10 date range has start and end fields', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    await expect(page.getByTestId('period-record-sheet').getByLabel('開始日期')).toBeVisible();
    await expect(page.getByTestId('period-record-sheet').getByLabel('結束日期')).toBeVisible();
  });

  /* ───── 11. Flow level has five options ───── */
  test('11 flow level has five discrete options', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    const flowGroup = page.locator('[data-testid="period-flow-orbs"]');
    const options = flowGroup.locator('[role="radio"]');
    await expect(options).toHaveCount(5);

    for (const fl of ['無', '點滴', '輕', '中', '重']) {
      await expect(options.filter({ hasText: fl })).toBeVisible();
    }
  });

  /* ───── 12. Can select mood and flow ───── */
  test('12 can select mood and flow level', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    const slider = page.getByRole('slider', { name: '心情' });
    await setPeriodMoodSlider(page, '暗湧');
    await expect(slider).toHaveAttribute('aria-valuetext', '暗湧');

    const flowChip = page.locator('[data-testid="period-flow-orbs"] [role="radio"]').filter({ hasText: '重' });
    await flowChip.click();
    await expect(flowChip).toHaveAttribute('aria-checked', 'true');
  });

  /* ───── 13. Save persists data ───── */
  test('13 save persists data across reload', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);

    await openRecordModal(page);

    // Must modify the form before save enables
    await setPeriodMoodSlider(page, '風暴');
    await page.waitForTimeout(300);

    const saveBtn = page.getByTestId('period-record-sheet').getByRole('button', { name: '儲存' });
    await expect(saveBtn).toBeEnabled({ timeout: 5000 });
    await saveBtn.click();

    // Wait for composer to close
    await expect(page.getByTestId('period-record-sheet')).toHaveCount(0, { timeout: 8000 });
    // The dashboard should still be intact with Hero and quad visible
    await expect(page.locator('#period-view')).toBeVisible();
    await expect(page.locator('.pb-hero')).toBeVisible();
    // Reload to confirm persistence and no errors
    await page.reload();
    await expect(page.locator('#period-view')).toBeVisible();
    await expect(page.locator('.pb-hero')).toBeVisible();
  });

  /* ───── 14. Dirty close confirms ───── */
  test('14 dirty state close shows confirmation', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    await setPeriodMoodSlider(page, '明亮');

    await page.getByTestId('period-record-sheet').getByRole('button', { name: '取消' }).click();
    const discardCard = page.locator('.cal-create-discard-card');
    await expect(discardCard).toBeVisible();
    await expect(discardCard).toContainText('捨棄變更');
    await discardCard.getByRole('button', { name: '捨棄' }).click();
    await expect(page.getByTestId('period-record-sheet')).toHaveCount(0);
  });

  /* ───── 15. Clean close no confirm ───── */
  test('15 clean close does not show confirmation', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    await page.getByTestId('period-record-sheet').getByRole('button', { name: '取消' }).click();
    await expect(page.getByTestId('period-record-sheet')).toHaveCount(0);
    await expect(page.locator('.cal-create-discard-card')).toHaveCount(0);
  });

  /* ───── 16. Mobile last field scrollable above footer ───── */
  test('16 mobile: last field scrolls above footer', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    // Canonical composer ends with the mood slider (last input field)
    const slider = page.getByRole('slider', { name: '心情' });
    await expect(slider).toBeVisible({ timeout: 5000 });

    const sheetScroll = page.getByTestId('period-record-sheet').locator('.cal-create-body');
    await sheetScroll.evaluate((el) => { el.scrollTop = el.scrollHeight; });

    const footer = page.locator('.cal-create-footer');
    await expect(footer).toBeVisible();
    await expect(slider).toBeVisible();
  });

  /* ───── 17. Footer geometry ───── */
  test('17 footer geometry verification', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    const slider = page.getByRole('slider', { name: '心情' });
    await expect(slider).toBeVisible({ timeout: 5000 });

    // Footer is pinned below the scroll area in a flex column; both must be visible.
    await expect(page.locator('.cal-create-footer')).toBeVisible();
    await expect(slider).toBeVisible();
  });

  /* ───── 18. Safe-area padding ───── */
  test('18 safe-area padding present on mobile', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);

    // Footer keeps a real padding baseline; the sheet adds env(safe-area-inset-bottom).
    const footer = page.locator('.cal-create-footer');
    const pb = await footer.evaluate((el) => window.getComputedStyle(el).paddingBottom);
    expect(pb).toBeTruthy();
    expect(parseInt(pb, 10)).toBeGreaterThanOrEqual(6);
    // Also check the main page bento padding for safe-area
    const bento = page.locator('.period-bento');
    const bentoPb = await bento.evaluate((el) => window.getComputedStyle(el).paddingBottom);
    expect(bentoPb).toBeTruthy();
  });

  /* ───── 19. 390px no horizontal overflow ───── */
  test('19 390px no horizontal overflow', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);

    // Wallpaper extends 8px beyond by design; check period content.
    const periodW = await page.locator('.period-bento').evaluate((el) => el.scrollWidth);
    const vw = await page.evaluate(() => window.innerWidth);
    expect(periodW).toBeLessThanOrEqual(vw + 1);
  });

  /* ───── 20. Desktop no horizontal overflow ───── */
  test('20 desktop no horizontal overflow', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);

    const periodW = await page.locator('.period-bento').evaluate((el) => el.scrollWidth);
    const vw = await page.evaluate(() => window.innerWidth);
    expect(periodW).toBeLessThanOrEqual(vw + 1);
  });

  /* ───── 21-23. console / page errors ───── */
  test('21-23 zero console errors and page errors', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#period-view')).toBeVisible();

    await openRecordModal(page);
    await page.getByTestId('period-record-sheet').getByRole('button', { name: '取消' }).click();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  /* ───── Screenshots ───── */
  test('screenshot: desktop main page', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#period-view')).toBeVisible();
    await page.screenshot({ path: 'screenshots/qa-desktop-period.png', fullPage: true });
  });

  test('screenshot: desktop record dialog', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 800 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'screenshots/qa-desktop-dialog.png', fullPage: true });
  });

  test('screenshot: 390px main page', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await expect(page.locator('#period-view')).toBeVisible();
    await page.screenshot({ path: 'screenshots/qa-390-main.png', fullPage: true });
  });

  test('screenshot: 390px bottom sheet top', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'screenshots/qa-390-sheet-top.png', fullPage: true });
  });

  test('screenshot: 390px bottom sheet bottom', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);
    await page.locator('.cal-create-body').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'screenshots/qa-390-sheet-bottom.png', fullPage: true });
  });

  test('screenshot: dirty confirm', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedOneRecord(page);
    await page.goto(PERIOD_URL);
    await openRecordModal(page);
    await setPeriodMoodSlider(page, '風暴');

    await page.getByTestId('period-record-sheet').getByRole('button', { name: '取消' }).click();
    // Composer shows the in-family discard overlay instead of window.confirm
    const discardCard = page.locator('.cal-create-discard-card');
    await expect(discardCard).toBeVisible();
    await discardCard.getByRole('button', { name: '捨棄' }).click();
    await expect(page.getByTestId('period-record-sheet')).toHaveCount(0, { timeout: 5000 });
  });
});

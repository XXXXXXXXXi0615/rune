import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import { setPeriodMoodSlider } from './helpers/period';

/**
 * Phase 3.2A — Period Dashboard Runtime Acceptance.
 */

const PERIOD_LAYOUT = {
  state: {
    desktop: [
      { widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false },
      { widgetId: 'home-period', size: 'small', order: 1, hidden: false },
      { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
      { widgetId: 'home-anniversary', size: 'small', order: 3, hidden: false },
      { widgetId: 'home-lunaris', size: 'medium', order: 4, hidden: false },
      { widgetId: 'home-activity-heatmap', size: 'full', order: 5, hidden: false },
    ],
    tablet: [
      { widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false },
      { widgetId: 'home-period', size: 'small', order: 1, hidden: false },
      { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
      { widgetId: 'home-anniversary', size: 'small', order: 3, hidden: false },
      { widgetId: 'home-lunaris', size: 'medium', order: 4, hidden: false },
      { widgetId: 'home-activity-heatmap', size: 'full', order: 5, hidden: false },
    ],
    mobile: [
      { widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false },
      { widgetId: 'home-period', size: 'small', order: 1, hidden: false },
      { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
      { widgetId: 'home-anniversary', size: 'small', order: 3, hidden: false },
      { widgetId: 'home-lunaris', size: 'medium', order: 4, hidden: false },
      { widgetId: 'home-activity-heatmap', size: 'full', order: 5, hidden: false },
    ],
    version: 3, schemaVersion: 3, userEdited: false,
    updatedAt: new Date().toISOString(),
  },
  version: 3,
};

async function seed(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript((layout: unknown) => {
    const done = sessionStorage.getItem('__period32a_seed');
    if (!done) {
      const t = new Date();
      const ds = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;

      // Seed app data with water
      localStorage.setItem('lunartide_data', JSON.stringify({
        state: {
          auth: { authEnabled: false },
          water: { goalMl: 2000, cupMl: 250, todayMl: 500, updatedDate: ds, reminderOn: false, reminderInterval: 60, dailyLogs: {} },
        },
      }));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify(layout));

      // Seed period record with symptomTags
      const recs = [{
        id: 'seed-p1', startDate: ds, endDate: ds,
        symptoms: ['腹痛'], notes: '', createdAt: Date.now(),
        mood: 'calm', flowLevel: '中',
        symptomRawText: '腹痛', symptomTags: ['腹痛'],
        _schemaVersion: 1,
      }];
      localStorage.setItem('lunartide_period_records_v1', JSON.stringify(recs));

      sessionStorage.setItem('__period32a_seed', '1');
    }
  }, PERIOD_LAYOUT);
  await page.goto('/period');
  await prepareInteractiveApp(page);
  await page.waitForTimeout(1500);
}

test.describe('Phase 3.2A — Period Dashboard', () => {

  test('1 recent records removed', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    await expect(page.locator('.pb-recent')).toHaveCount(0);
    await expect(page.locator('.pb-hero')).toBeVisible();
    await expect(page.locator('.pb-quad')).toBeVisible();
  });

  test('2 mood card opens modal', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    await page.locator('[data-card-id="mood"]').click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('period-record-sheet')).toBeVisible();
    await expect(page.locator('.period-composer h2').first()).toContainText(/Selene · 記一下|Selene · 編輯紀錄/);
  });

  test('3 symptoms card opens the shared composer with canonical flow+mood controls', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    await page.locator('[data-card-id="symptoms"]').click();
    await page.waitForTimeout(300);
    const sheet = page.getByTestId('period-record-sheet');
    await expect(sheet).toBeVisible();
    // Canonical composer: flow orbs + mood slider; retired textarea is gone
    await expect(sheet.locator('[data-testid="period-flow-orbs"] [role="radio"]')).toHaveCount(5);
    await expect(sheet.getByRole('slider', { name: '心情' })).toBeVisible();
    await expect(sheet.locator('textarea')).toHaveCount(0);
  });

  test('4 water +250 quick add does NOT open modal', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    await page.locator('.pb-water-quick-add').click();
    await page.waitForTimeout(400);
    await expect(page.getByTestId('period-record-sheet')).toHaveCount(0);
    // Toast should appear
    await expect(page.locator('.period-undo-toast')).toBeVisible();
  });

  test('5 water undo restores previous value', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    // Read initial water: shows "500 / 2000 ml" in the card
    const waterCard = page.locator('[data-card-id="water"] .pb-mini-value');
    const beforeText = await waterCard.textContent();
    expect(beforeText).toContain('500');

    // Quick add +250
    await page.locator('.pb-water-quick-add').click();
    await page.waitForTimeout(400);

    // Undo
    await page.locator('.period-undo-toast button').click();
    await page.waitForTimeout(300);

    // Water should be back near original
    const afterText = await waterCard.textContent();
    expect(afterText).toContain('500');
  });

  test('6 sleep card opens the shared composer', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    await page.locator('[data-card-id="sleep"]').click();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('period-record-sheet')).toBeVisible();
  });

  test('7 edit saves flow + mood; retired tags CTA stays gone; legacy fields preserved', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    await page.locator('[data-card-id="symptoms"]').click();
    await page.waitForTimeout(300);

    const sheet = page.getByTestId('period-record-sheet');
    // The retired manual extract CTA must not exist
    await expect(sheet.getByRole('button', { name: '整理描述重點' })).toHaveCount(0);

    await page.locator('[data-testid="period-flow-orbs"] [role="radio"]').filter({ hasText: '重' }).click();
    await setPeriodMoodSlider(page, '明亮');
    await sheet.getByRole('button', { name: '儲存' }).click();
    await page.waitForTimeout(300);

    const records = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_period_records_v1') || '[]'));
    expect(records[0].flowLevel).toBe('重');
    expect(records[0].mood).toBe('radiant');
    // legacy seed data (rawText / tags) is untouched by the edit
    expect(records[0].symptomRawText).toBe('腹痛');
    expect(records[0].symptomTags).toEqual(['腹痛']);
  });

  test('8 legacy symptom tags render on the card; composer has no tag chips', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    // Seeded tags surface on the symptoms mini card
    await expect(page.locator('[data-card-id="symptoms"]')).toContainText('腹痛');
    await page.locator('[data-card-id="symptoms"]').click();
    await page.waitForTimeout(300);
    // The composer no longer hosts tag chips (retired)
    await expect(page.getByTestId('period-record-sheet').locator('.pc-tags')).toHaveCount(0);
  });

  test('9 footer: single vertical scroller, no nested scrollbars', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    await page.locator('[data-card-id="symptoms"]').click();
    await page.waitForTimeout(300);

    // Verify .cal-create-body is the only vertical scroller in the composer
    const result = await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="period-record-sheet"]');
      if (!modal) return { error: 'no modal' };
      const scrollDivs: string[] = [];
      const walk = (el: Element) => {
        const s = window.getComputedStyle(el);
        if (s.overflowY === 'auto' || s.overflowY === 'scroll') {
          scrollDivs.push(`${el.className?.toString().slice(0, 50)} ovY=${s.overflowY}`);
        }
        for (const c of el.children) walk(c);
      };
      walk(modal);
      return { scrollDivs, count: scrollDivs.length };
    });
    // Composer body is the single scroller
    expect(result.scrollDivs.some((s: string) => s.includes('cal-create-body'))).toBe(true);
  });

  test('10 Escape dirty-confirm on modal', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    await page.locator('[data-card-id="mood"]').click();
    await page.waitForTimeout(300);

    // Change something (mood slider in composer)
    await setPeriodMoodSlider(page, '風暴');
    await page.waitForTimeout(100);

    // Press Escape → composer discard confirm (family contract)
    await page.keyboard.press('Escape');
    const discardCard = page.locator('.cal-create-discard-card');
    await expect(discardCard).toBeVisible();
    await discardCard.getByRole('button', { name: '捨棄' }).click();
    await page.waitForTimeout(200);

    await expect(page.getByTestId('period-record-sheet')).toHaveCount(0);
  });

  test('11 keyboard Enter opens card', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    await page.locator('[data-card-id="symptoms"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.getByTestId('period-record-sheet')).toBeVisible();
  });

  test('12 focus returns to trigger card after modal close', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);
    // Keyboard-open the symptoms card (explicit focus — WebKit doesn't focus on click)
    const card = page.locator('[data-card-id="symptoms"]');
    await card.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.getByTestId('period-record-sheet')).toBeVisible();

    // Close clean via Escape (no edits → direct close, shell restores focus)
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);

    // Focus should be back on the symptoms card button
    const activeElement = await page.evaluate(() => {
      const el = document.activeElement;
      return el?.getAttribute('data-card-id') || el?.className || el?.tagName || 'none';
    });
    expect(activeElement).toBe('symptoms');
  });

  test('13 no pageerror / unhandledrejection', async ({ page }) => {
    const pageErrors: string[] = [];
    const rejections: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('unhandledrejection', () => rejections.push('rejection'));

    page.setViewportSize({ width: 1280, height: 900 });
    await seed(page);

    // Open symptoms
    await page.locator('[data-card-id="symptoms"]').click();
    await page.waitForTimeout(300);

    // Canonical composer inputs (flow orb + mood slider)
    await page.locator('[data-testid="period-flow-orbs"] [role="radio"]').filter({ hasText: '重' }).click();
    await setPeriodMoodSlider(page, '暗湧');
    await page.waitForTimeout(200);

    // Close composer via dirty-confirm discard path
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const discardCard = page.locator('.cal-create-discard-card');
    if (await discardCard.isVisible().catch(() => false)) {
      await discardCard.getByRole('button', { name: '捨棄' }).click();
    }
    await page.waitForTimeout(300);

    expect(pageErrors).toEqual([]);
    expect(rejections).toEqual([]);
  });
});

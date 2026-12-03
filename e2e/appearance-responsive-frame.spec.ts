import { expect, test, type Page } from '@playwright/test';
import { isEnvironmentalNoise } from './helpers/unlock';

/**
 * Appearance / Settings responsive contract on the fixed Lunartide App Frame.
 *
 * The frame (#app) is capped at 430px at EVERY browser width, so the
 * Appearance page must render its compact single-column layout whenever the
 * frame measures narrow — regardless of window.innerWidth (1440px window
 * still means a 430px frame). Layout follows data-frame-size (measured
 * contract), never only window media queries.
 */

function collectErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const rejections: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (message.text().includes('[unhandledrejection]')) rejections.push(message.text());
    else if (!isEnvironmentalNoise(message.text())) consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => {
    const message = String(error);
    const trimmed = message.split('\n')[0];
    if (isEnvironmentalNoise(trimmed)) rejections.push(trimmed);
    else pageErrors.push(message);
  });
  // capture unhandled promise rejections as console errors (webkit reports them there)
  return { consoleErrors, pageErrors, rejections };
}

function seed() {
  return async (page: Page) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      if (!localStorage.getItem('lunartide_data')) {
        localStorage.setItem('lunartide_data', JSON.stringify({
          state: {
            auth: { authEnabled: false },
            memoryEntries: [], activityLogs: [], chatContacts: [], providers: [],
            conversations: [], messages: [], activeConversationId: null,
            themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: 1 },
          },
          version: 0,
        }));
      }
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    });
  };
}

async function assertCompact(page: Page) {
  // Frame is always ≤430px by definition.
  const frameWidth = await page.locator('#app').evaluate((el) => el.getBoundingClientRect().width);
  expect(frameWidth).toBeLessThanOrEqual(430);

  // The frame must be measured as narrow at any browser width.
  await expect(page.locator('html')).toHaveAttribute('data-frame-size', 'narrow');

  // No horizontal overflow anywhere.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const frameOverflow = await page.locator('#app').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(frameOverflow).toBeLessThanOrEqual(0);

  // T1 closure: the approved appearance shell keeps all five categories live
  // (主題 / 背景 / 色彩 / 動效 / 文字). Supersedes the earlier "background + text
  // only" contract — nothing is retired, so nothing may be asserted as absent.
  await expect(page.locator('[data-testid="appearance-live-preview"]')).toBeVisible();
  await expect(page.locator('.appearance-tabs')).toHaveCount(1);
  expect(await page.getByRole('tablist', { name: '外觀設定分類' }).getByRole('tab').allTextContents())
    .toEqual(['主題', '背景', '色彩', '動效', '文字']);
  await expect(page.getByTestId('appearance-theme-panel')).toBeVisible();
  await expect(page.locator('.appearance-theme-card')).toHaveCount(5);
  await expect(page.getByText('外觀模式', { exact: true })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: '底部導覽列大小' })).toBeVisible();
  await expect(page.getByText('強調色', { exact: true })).toHaveCount(0); // 色彩 panel is not mounted until its tab opens
  await expect(page.getByText('月暈回饋', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('wallpaper-settings')).toHaveCount(0);
  await expect(page.getByTestId('appearance-type-panel')).toHaveCount(0);
  const h1Count = await page.locator('h1').count();
  expect(h1Count).toBe(1);
}

async function openAppearance(page: Page) {
  await page.goto('/settings/appearance/wallpaper');
  // True mount gates (boot splash + lazy settings panel), no blind timeouts.
  await page.waitForSelector('[data-testid="appearance-settings-page"]', { timeout: 25_000 });
  await page.waitForSelector('[role="tablist"][aria-label="外觀設定分類"]', { timeout: 10_000 });
}

const CASES = [
  { label: 'f430', viewport: { width: 1440, height: 900 }, windowWide: true }, // huge browser window, phone frame
  { label: 'f430-430', viewport: { width: 430, height: 932 }, windowWide: false },
  { label: 'f390', viewport: { width: 390, height: 844 }, windowWide: false },
];

for (const testCase of CASES) {
  test.describe(`Appearance responsive — ${testCase.label} (${testCase.viewport.width}×${testCase.viewport.height})`, () => {
    test.use({ viewport: testCase.viewport });

    test('compact single-column contract, tabs usable, no clipping, no overflow', async ({ page }) => {
      test.setTimeout(90_000);
      const { consoleErrors, pageErrors, rejections } = collectErrors(page);
      await seed()(page);
      await openAppearance(page);
      await assertCompact(page);

      // Type tab: all interactive controls arrive and stay within the frame.
      await page.getByRole('tab', { name: '文字', exact: true }).click();
      const typePanel = page.locator('[data-testid="appearance-type-panel"]');
      await expect(typePanel).toBeVisible();
      const panelBox = await typePanel.evaluate((el) => el.getBoundingClientRect().right);
      const frameRight = await page.locator('#app').evaluate((el) => el.getBoundingClientRect().right);
      expect(panelBox).toBeLessThanOrEqual(frameRight + 1);

      // Content width never exceeds the App Frame.
      const frameWidth = await page.locator('#app').evaluate((el) => el.getBoundingClientRect().width);
      const pageWidth = await page.locator('.appearance-page').evaluate((el) => el.getBoundingClientRect().width);
      expect(pageWidth).toBeLessThanOrEqual(frameWidth + 1);

      // Title hierarchy at 100%: the single page title must be settings-scale
      // (canonical shell header 32–34px), not display art.
      const titleSize = await page.locator('.settings-shared-header h1').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(titleSize).toBeGreaterThanOrEqual(20);
      expect(titleSize).toBeLessThanOrEqual(34);

      // Tab row / Bottom Dock vertical breathing room at maximum scroll.
      await page.locator('.ios-detail-scroll').evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await page.waitForTimeout(160);
      const applyBox = await page.locator('[data-testid="font-scale-apply"]').evaluate((el) => el.getBoundingClientRect());
      // The dock host wrapper is full-height; measure the actual dock bar (expanded
      // tab bar, collapsed reveal pill) — whichever is mounted.
      const dockBar = page.locator('[data-testid="mobile-dock-host"] :is(.mobile-tab-bar, .mobile-dock-reveal)');
      if (await dockBar.count()) {
        const dockBox = await dockBar.first().evaluate((el) => el.getBoundingClientRect());
        expect(dockBox.height, 'visible dock bar').toBeGreaterThan(0);
        expect(dockBox.top - applyBox.bottom, 'tab/Dock breathing gap').toBeGreaterThanOrEqual(8);
      } else {
        const frameBottom = await page.locator('#app').evaluate((el) => el.getBoundingClientRect().bottom);
        expect(frameBottom - applyBox.bottom, 'bottom breathing gap').toBeGreaterThanOrEqual(8);
      }

      await page.evaluate(() => (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts?.ready?.catch(() => undefined));
      await page.screenshot({ path: `e2e-screenshots/appearance-responsive-${testCase.label}-type.png`, timeout: 30_000 });

      // Dev-mode only artifact (Vite lazy-import abort on WebKit full loads).
      const isDevImportAbort = (message: string) => message.includes('Importing a module script failed');
      expect(pageErrors).toEqual([]);
      expect(consoleErrors.filter((error) => !isDevImportAbort(error))).toEqual([]);
      expect(rejections.filter((error) => !isDevImportAbort(error))).toEqual([]);
    });

    test('font scale 85/100/110/125: type-panel typography scales, control geometry does not', async ({ page }) => {
      test.setTimeout(150_000);
      const { consoleErrors, pageErrors } = collectErrors(page);
      const dockHeights: Record<string, number> = {};
      const avatarSizes: Record<string, number> = {};
      const panelTitleSizes: Record<string, number> = {};
      const resetButtonHeights: Record<string, number> = {};
      const sliderHeights: Record<string, number> = {};
      for (const scale of [0.85, 1, 1.1, 1.25]) {
        await seed()(page);
        await page.goto('/settings/appearance/wallpaper');
        await page.waitForSelector('[data-testid="appearance-settings-page"]', { timeout: 25_000 });
        await page.getByRole('tab', { name: '文字', exact: true }).click();
        await page.waitForSelector('[data-testid="appearance-type-panel"]', { timeout: 10_000 });
        const slider = page.locator('[data-testid="font-scale-slider"]');
        await slider.fill(String(scale));
        await page.locator('[data-testid="font-scale-apply"]').click();
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim())).toBe(String(scale));

        // Type-panel typography follows the scale; control geometry does not.
        panelTitleSizes[String(scale)] = Math.round(await page.locator('.appearance-type-panel h2').evaluate((el) => parseFloat(getComputedStyle(el).fontSize)) * 10) / 10;
        resetButtonHeights[String(scale)] = Math.round(await page.locator('[data-testid="font-scale-reset"]').evaluate((el) => el.getBoundingClientRect().height * 10) / 10);
        sliderHeights[String(scale)] = Math.round(await slider.evaluate((el) => el.getBoundingClientRect().height * 10) / 10);

        await page.goto('/');
        await page.waitForTimeout(700);
        await assertNoOverflowDoc(page);
        const avatar = page.getByTestId('route-status-island');
        if (testCase.viewport.width > 600) {
          const avatarBox = await avatar.evaluate((el) => el.getBoundingClientRect());
          avatarSizes[String(scale)] = Math.round(avatarBox.width * 10) / 10;
        } else {
          avatarSizes[String(scale)] = 0;
        }
        dockHeights[String(scale)] = Math.round(await page.locator('[data-testid="mobile-dock-host"]').evaluate((el) => el.getBoundingClientRect().height * 10) / 10);
      }
      for (const scale of [0.85, 1, 1.1, 1.25]) {
        expect(dockHeights[String(scale)], `dock at ${scale}`).toBe(dockHeights['1']);
        if (avatarSizes['1'] > 0) expect(avatarSizes[String(scale)], `avatar at ${scale}`).toBe(avatarSizes['1']);
      }
      // 19px baseline panel title follows the selected typography scale.
      expect(panelTitleSizes['0.85']).toBeLessThan(panelTitleSizes['1']);
      expect(panelTitleSizes['1.1']).toBeGreaterThan(panelTitleSizes['1']);
      expect(panelTitleSizes['1.25']).toBeGreaterThan(panelTitleSizes['1.1']);
      expect(Math.abs(panelTitleSizes['1'] - 19)).toBeLessThanOrEqual(0.5);
      // Button / slider geometry stays canonical at every scale.
      for (const scale of [0.85, 1.1, 1.25]) {
        expect(resetButtonHeights[String(scale)], `reset button height at ${scale}`).toBe(resetButtonHeights['1']);
        expect(sliderHeights[String(scale)], `slider height at ${scale}`).toBe(sliderHeights['1']);
      }
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });
}

async function assertNoOverflowDoc(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

import { expect, test, type Page } from '@playwright/test';

/**
 * Global Typography Scale (fontScale) acceptance.
 *
 * Contract:
 * - fontScale only scales typography (CSS var --font-scale → type tokens).
 * - Never root font-size, never transform/zoom, never geometry.
 * - Exclusions (Dock / Top Rune Avatar / icons) keep fixed geometry.
 */

const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 390, height: 844 };
const SCALES = [0.85, 1, 1.25] as const;

test.use({ viewport: DESKTOP });

/**
 * Environmental noise (not product errors): the offline Codex relay on
 * 127.0.0.1:47832 makes Chromium log `net::ERR_CONNECTION_REFUSED` and WebKit log
 * `Could not connect to the server.` The shared helper's filter misses both
 * spellings, so they are filtered locally instead of loosening the shared collector.
 */
const isEnvironmentalNoise = (message: string) =>
  /ERR_CONNECTION_REFUSED/.test(message)
  || message.includes('Could not connect to the server')
  || message.includes('Importing a module script failed');

function collectErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error' && !isEnvironmentalNoise(message.text())) consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => { const text = String(error); if (!isEnvironmentalNoise(text)) pageErrors.push(text); });
  return { consoleErrors, pageErrors };
}

function seed(scale?: number) {
  return async (page: Page) => {
    await page.addInitScript((value) => {
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      if (!localStorage.getItem('lunartide_data')) {
        localStorage.setItem('lunartide_data', JSON.stringify({
          state: {
            auth: { authEnabled: false },
            memoryEntries: [], activityLogs: [], chatContacts: [], providers: [],
            conversations: [], messages: [], activeConversationId: null,
            ...(value !== undefined ? { themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: value } } : {}),
          },
          version: 0,
        }));
      }
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    }, scale);
  };
}

async function assertNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function openTypeTab(page: Page) {
  await page.goto('/settings/appearance/wallpaper');
  // T1.0 restored the appearance shell: the type panel lives in the 文字 tab
  // alongside 主題 / 背景 / 色彩 / 動效. Wait for the lazy settings panel to
  // mount, then switch tabs.
  await page.waitForSelector('[data-testid="appearance-settings-page"]', { timeout: 25_000 });
  const typeTab = page.getByRole('tab', { name: '文字', exact: true });
  if (await typeTab.count()) await typeTab.click();
  const slider = page.locator('[data-testid="font-scale-slider"]');
  await expect(slider).toBeVisible();
  return slider;
}

async function persistedFontScale(page: Page): Promise<number | undefined> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    if (!raw) return undefined;
    const config = (JSON.parse(raw)?.state?.themeConfig) ?? {};
    return config.fontScale;
  });
}

test.describe('Global typography scale — desktop invariants', () => {
  test('pages render without overflow at 85/100/125% and Avatar geometry is stable', async ({ page }) => {
    test.setTimeout(120_000);
    const { consoleErrors, pageErrors } = collectErrors(page);
    const avatarSizes: Record<string, { w: number; h: number }> = {};
    for (const scale of SCALES) {
      await seed(scale)(page);
      await page.goto('/');
      await expect(page.getByTestId('route-status-island')).toBeVisible();
      const avatar = await page.getByTestId('route-status-island').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height };
      });
      avatarSizes[String(scale)] = avatar;
      for (const route of ['/', '/chat', '/settings/appearance/wallpaper', '/calendar']) {
        await page.goto(route);
        await page.waitForTimeout(600);
        await assertNoOverflow(page);
      }
    }
    const base = avatarSizes['1'];
    for (const scale of SCALES) {
      expect(avatarSizes[String(scale)].w, `avatar width at ${scale}`).toBeCloseTo(base.w, 1);
      expect(avatarSizes[String(scale)].h, `avatar height at ${scale}`).toBeCloseTo(base.h, 1);
    }
    // CLAWD desktop pet is decommissioned — no geometry surface exists to scale.
    const clawdHosts = await page.evaluate(() => document.querySelectorAll('.companion-pet, .clawd-desktop-host, .global-desktop-pet-host').length);
    expect(clawdHosts).toBe(0);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

test.describe('Appearance type panel — draft / preview / apply / cancel contract', () => {
  test('aria attributes, keyboard 5% steps, cancel reverts draft, apply persists, reload keeps, reset', async ({ page }) => {
    test.setTimeout(120_000);
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed()(page);
    const slider = await openTypeTab(page);

    await expect(slider).toHaveAttribute('aria-label', '文字大小');
    await expect(slider).toHaveAttribute('aria-valuemin', '0.85');
    await expect(slider).toHaveAttribute('aria-valuemax', '1.25');
    await expect(slider).toHaveAttribute('aria-valuenow', '1');
    await expect(slider).toHaveAttribute('aria-valuetext', '100%');
    await expect(slider).toHaveAttribute('step', '0.05');
    await expect(page.locator('[data-testid="font-scale-apply"]')).toBeDisabled(); // clean → disabled

    // Keyboard ArrowRight = +5% → updates DRAFT only; persistence untouched.
    await slider.focus();
    await slider.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuenow', '1.05');
    await expect(slider).toHaveAttribute('aria-valuetext', '105%');
    expect(await persistedFontScale(page)).toBe(1); // draft only
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim())).toBe('1.05');

    // ArrowLeft ×2 → 0.95 draft.
    await slider.press('ArrowLeft');
    await slider.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuetext', '95%');
    expect(await persistedFontScale(page)).toBe(1);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim())).toBe('0.95');

    // Leaving the page without applying must revert the live preview (unmount cleanup).
    await page.locator('.settings-back-button').click();
    await expect(page.locator('[data-testid="appearance-type-panel"]')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim())).toBe('1');
    expect(await persistedFontScale(page)).toBe(1); // nothing was written
    await openTypeTab(page); // re-enter with the persisted baseline

    // Quick presets update draft + selected state, still no persistence.
    await page.locator('[data-testid="font-scale-preset-large"]').click();
    await expect(slider).toHaveAttribute('aria-valuetext', '110%');
    expect(await persistedFontScale(page)).toBe(1);
    await expect(page.locator('[data-testid="font-scale-preset-large"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-testid="font-scale-preset-standard"]')).toHaveAttribute('aria-pressed', 'false');

    // Cancel reverts draft AND the live preview to persisted.
    await page.locator('[data-testid="font-scale-cancel"]').click();
    await expect(slider).toHaveAttribute('aria-valuenow', '1');
    expect(await persistedFontScale(page)).toBe(1);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim())).toBe('1');

    // Apply persists the draft and shows saved feedback.
    await page.locator('[data-testid="font-scale-preset-large"]').click();
    await expect(page.locator('[data-testid="font-scale-apply"]')).toBeEnabled();
    await page.locator('[data-testid="font-scale-apply"]').click();
    expect(await persistedFontScale(page)).toBe(1.1);
    await expect(page.locator('[data-testid="font-scale-saved"]')).toBeVisible();
    await expect(page.locator('[data-testid="font-scale-apply"]')).toBeDisabled(); // clean again

    // Reload keeps the committed value.
    await page.reload();
    const reloaded = page.locator('[data-testid="font-scale-slider"]');
    await openTypeTab(page);
    await expect(reloaded).toHaveAttribute('aria-valuenow', '1.1');
    await expect(reloaded).toHaveAttribute('aria-valuetext', '110%');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim())).toBe('1.1');

    // 恢復標準 previews 100% without persisting; Apply makes it permanent.
    await page.locator('[data-testid="font-scale-reset"]').click();
    await expect(reloaded).toHaveAttribute('aria-valuenow', '1');
    expect(await persistedFontScale(page)).toBe(1.1); // draft only until Apply
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim())).toBe('1');
    await page.locator('[data-testid="font-scale-apply"]').click();
    expect(await persistedFontScale(page)).toBe(1);
    const themeConfig = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data')!)?.state?.themeConfig);
    expect(themeConfig.backgroundPreset).toBe('default');
    expect(themeConfig.radius).toBe('soft');
    await page.reload();
    const afterReset = page.locator('[data-testid="font-scale-slider"]');
    await openTypeTab(page);
    await expect(afterReset).toHaveAttribute('aria-valuenow', '1');
    // Dev-mode artifact (see AGENTS.md): WebKit + Vite dev lazy-import abort on
    // full reload surfaces as "Importing a module script failed" rejections
    // (console + unhandledrejection channels).
    const isDevImportAbort = (message: string) => message.includes('Importing a module script failed');
    expect(pageErrors.filter((error) => !isDevImportAbort(error))).toEqual([]);
    expect(consoleErrors.filter((error) => !isDevImportAbort(error))).toEqual([]);
  });

  test('slider preview applies live before apply — blur does NOT commit', async ({ page }) => {
    test.setTimeout(60_000);
    const { pageErrors } = collectErrors(page);
    await seed()(page);
    const slider = await openTypeTab(page);
    // fill() dispatches input+change (live preview) but no pointerup/keyup/blur,
    // so the value is visible app-wide yet NOT persisted yet.
    await slider.fill('1.15');
    await expect(slider).toHaveAttribute('aria-valuenow', '1.15');
    await expect(slider).toHaveAttribute('aria-valuetext', '115%');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim())).toBe('1.15');
    expect(await persistedFontScale(page)).toBe(1); // not committed yet
    await slider.evaluate((el) => el.blur()); // blur no longer commits (draft contract)
    expect(await persistedFontScale(page)).toBe(1);
    await page.locator('[data-testid="font-scale-apply"]').click(); // explicit commit
    expect(await persistedFontScale(page)).toBe(1.15);
    expect(pageErrors).toEqual([]);
  });
});

test.describe('Global typography scale — mobile 390px', () => {
  test.use({ viewport: MOBILE });

  test('dock/topbar geometry stays stable at 85/100/125%', async ({ page }) => {
    test.setTimeout(150_000);
    const { consoleErrors, pageErrors } = collectErrors(page);
    const dockHeights: Record<string, number> = {};
    const topBarHeights: Record<string, number> = {};
    for (const scale of SCALES) {
      await seed(scale)(page);
      await page.goto('/');
      await page.waitForTimeout(600);
      await assertNoOverflow(page);
      dockHeights[String(scale)] = await page.locator('[data-testid="mobile-dock-host"]').evaluate((el) => el.getBoundingClientRect().height);
      topBarHeights[String(scale)] = await page.locator('.system-top-bar').evaluate((el) => el.getBoundingClientRect().height);

      await page.goto('/chat');
      await page.waitForTimeout(600);
      await assertNoOverflow(page);


    }
    for (const scale of SCALES) {
      expect(dockHeights[String(scale)], `dock height at ${scale}`).toBeCloseTo(dockHeights['1'], 1);
      expect(topBarHeights[String(scale)], `topbar height at ${scale}`).toBeCloseTo(topBarHeights['1'], 1);
    }
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

import { expect, test, type Page } from '@playwright/test';

/**
 * Hydration Cup 2.5D — production acceptance.
 *
 * The cup replaces the CSS water vessel inside the canonical 今日飲水 tab.
 * Everything else on that surface is the pre-integration contract: one 72×72
 * face check-in (+100 ml), one face undo, intake read-out inside the vessel.
 *
 * Storage is seeded through the real `useHydrationStore` key (v3 envelope), so
 * every assertion measures the production owner, not a fixture.
 */

const STORAGE = 'lunartide-hydration-v1';
const EVIDENCE = 'docs/reports/evidence/hydration-cup';

const pad = (value: number) => String(value).padStart(2, '0');
const dateKeyOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

async function seed(
  page: Page,
  options: { theme?: 'light' | 'dark'; goalMl?: number; todayMl?: number; yesterdayMl?: number } = {},
) {
  const { theme = 'dark', goalMl = 1500, todayMl = 0, yesterdayMl = 0 } = options;
  await page.addInitScript(({ seededTheme, storage, goal, today, yesterday }) => {
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    // First document only: a reload must keep what the app itself wrote.
    if (localStorage.getItem('lunartide_data')) return;
    const now = new Date();
    const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const todayKey = key(now);
    const yesterdayKey = key(new Date(now.getTime() - 86400000));
    const entries = [] as Array<Record<string, unknown>>;
    if (yesterday > 0) entries.push({ id: 'yesterday', dateKey: yesterdayKey, amountMl: yesterday, recordedAt: now.getTime() - 86400000, source: 'custom' });
    if (today > 0) entries.push({ id: 'today', dateKey: todayKey, amountMl: today, recordedAt: now.getTime() - 60000, source: 'custom' });

    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        theme: seededTheme,
        auth: { authEnabled: false, onboardingComplete: true },
        profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
        partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
        conversations: [], activeConversationId: null, messages: [], userName: '測試',
      },
      version: 0,
    }));
    localStorage.setItem(storage, JSON.stringify({
      state: {
        entries,
        settings: { dailyGoalMl: goal, quickAmounts: [100, 200, 250, 500] },
        legacyAppWaterMigrationVersion: 1,
      },
      version: 3,
    }));
  }, { seededTheme: theme, storage: STORAGE, goal: goalMl, today: todayMl, yesterday: yesterdayMl });
}

async function openHydration(page: Page) {
  await page.route('**://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', (route) => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20000 });
  const update = page.locator('.update-center-backdrop');
  try {
    await expect(update).toHaveCount(1, { timeout: 5000 });
    await page.locator('[aria-label="關閉更新公告"]').click();
    await expect(update).toHaveCount(0, { timeout: 5000 });
  } catch { /* no update notice in this run */ }
  await page.locator('[data-testid="top-utility-main"]').click();
  const tab = page.locator('[data-testid="hydration-tab"]');
  await expect(tab).toBeVisible();
  return tab;
}

const cup = (page: Page) => page.locator('[data-testid="hydration-cup"]');
const checkIn = (page: Page) => page.getByRole('button', { name: '記錄飲水 100 ml', exact: true });
const undo = (page: Page) => page.getByRole('button', { name: '撤回最後一筆飲水', exact: true });

async function level(page: Page) {
  return Number(await cup(page).getAttribute('data-level'));
}

async function storedEntries(page: Page) {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    if (!raw) return [] as Array<Record<string, unknown>>;
    const parsed = JSON.parse(raw) as { state?: { entries?: unknown[] } };
    return (parsed.state?.entries ?? []) as Array<Record<string, unknown>>;
  }, STORAGE);
}

test.describe('Hydration Cup 2.5D', () => {
  test('A. the cup renders the persisted total and only the face controls exist', async ({ page }) => {
    await seed(page, { todayMl: 300 });
    const tab = await openHydration(page);

    // The retired draft surface must be gone.
    await expect(tab.locator('[data-testid="hydration-level-slider"]')).toHaveCount(0);
    await expect(tab.locator('[data-testid="hydration-record"]')).toHaveCount(0);
    await expect(tab.locator('[data-testid="hydration-today-total"]')).toHaveCount(0);
    await expect(tab.getByRole('button')).toHaveCount(2);

    await expect(cup(page)).toHaveAttribute('data-ml', '300');
    await expect(cup(page)).toContainText('300 ml');
    await expect(page.locator('[data-testid="top-utility-main"] .obs-value')).toHaveText('水分摄入不足');

    // +100 records exactly one persisted entry and moves the water line.
    const before = await level(page);
    await checkIn(page).click();
    await expect(cup(page)).toHaveAttribute('data-ml', '400');
    expect(await level(page)).toBeLessThan(before);
    const entries = await storedEntries(page);
    expect(entries).toHaveLength(2);
    expect(entries[1].amountMl).toBe(100);
    expect(entries[1].source).toBe('quick_add');
    await expect(cup(page)).toHaveAttribute('data-animating', 'false', { timeout: 4000 });
    await page.screenshot({ path: `${EVIDENCE}/after-face-record.png` });
  });

  test('B. the level is total ÷ goal, not a fixed capacity', async ({ page }) => {
    await seed(page, { todayMl: 300, goalMl: 1500 });
    await openHydration(page);
    const smallGoal = await level(page);
    expect(await cup(page).getAttribute('data-capacity')).toBe('1500');

    // Same water, a bigger goal ⇒ emptier vessel ⇒ larger canvas Y.
    await page.evaluate((key) => {
      const parsed = JSON.parse(localStorage.getItem(key) as string) as { state: { settings: { dailyGoalMl: number } } };
      parsed.state.settings.dailyGoalMl = 3000;
      localStorage.setItem(key, JSON.stringify(parsed));
    }, STORAGE);
    await openHydration(page);
    const largeGoal = await level(page);

    expect(await cup(page).getAttribute('data-capacity')).toBe('3000');
    expect(largeGoal).toBeGreaterThan(smallGoal);
  });

  test('C. undo removes the last entry and never leaves a phantom level', async ({ page }) => {
    await seed(page, { todayMl: 200 });
    await openHydration(page);

    await expect(cup(page)).toHaveAttribute('data-ml', '200');

    // One 200 ml entry: undo removes it whole, the cup bottoms out, then locks.
    await undo(page).click();
    await expect(cup(page)).toHaveAttribute('data-ml', '0');
    await expect(undo(page)).toBeDisabled();

    const entries = await storedEntries(page);
    expect(entries).toHaveLength(0);
    await expect(cup(page)).toHaveAttribute('data-animating', 'false', { timeout: 4000 });
  });

  test('D. reduced motion, keyboard, focus return and no overflow at 360/390/430', async ({ page }) => {
    await seed(page, { todayMl: 0 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openHydration(page);

    await checkIn(page).click();
    await page.waitForTimeout(120);
    // No 450 ms ramp under reduced motion.
    await expect(cup(page)).toHaveAttribute('data-ml', '100');
    await expect(cup(page)).toHaveAttribute('data-animating', 'false');

    // Keyboard: the face is a real button in the tab order.
    await checkIn(page).focus();
    await page.keyboard.press('Enter');
    await expect(cup(page)).toHaveAttribute('data-ml', '200');

    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(200);
      const metrics = await page.evaluate(() => {
        const surface = document.querySelector('.dt-window, .dt-sheet, #daily-status-surface');
        const face = document.querySelector('.hyd-check-in');
        const body = document.querySelector('[data-testid="hydration-tab"]')?.closest('.dt-dock-body');
        const box = surface?.getBoundingClientRect();
        const inside = (element: Element | null) => {
          if (!box || !element) return false;
          const rect = element.getBoundingClientRect();
          return rect.top >= box.top - 0.5 && rect.bottom <= box.bottom + 0.5 && rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5;
        };
        return {
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          bodyScrolls: body ? body.scrollHeight - body.clientHeight : 0,
          faceInside: inside(face),
          cupInside: inside(document.querySelector('[data-testid="hydration-cup"]')),
        };
      });
      expect(metrics.overflowX, `horizontal overflow at ${width}`).toBeLessThanOrEqual(0);
      expect(metrics.faceInside, `check-in outside the panel at ${width}`).toBe(true);
      expect(metrics.cupInside, `cup outside the panel at ${width}`).toBe(true);
      expect(metrics.bodyScrolls, `body clipped at ${width}`).toBeLessThanOrEqual(0);
    }

    const trigger = page.locator('[data-testid="top-utility-main"]');
    await page.locator('.dt-dock-close').click();
    await expect(page.locator('[data-testid="hydration-tab"]')).toHaveCount(0);
    expect(await trigger.evaluate((el) => document.activeElement === el)).toBe(true);
  });

  test('E. recording stays in today and never rewrites yesterday', async ({ page }) => {
    await seed(page, { yesterdayMl: 750 });
    await openHydration(page);

    await expect(cup(page)).toHaveAttribute('data-ml', '0');
    await checkIn(page).click();
    await expect(cup(page)).toHaveAttribute('data-ml', '100');

    const entries = await storedEntries(page);
    const todayKey = dateKeyOf(new Date());
    const yesterday = entries.filter((entry) => entry.dateKey !== todayKey);
    const today = entries.filter((entry) => entry.dateKey === todayKey);
    expect(yesterday).toHaveLength(1);
    expect(yesterday[0].amountMl).toBe(750);
    expect(today).toHaveLength(1);
    expect(today[0].amountMl).toBe(100);

    // Persisted across a reload.
    await openHydration(page);
    await expect(page.locator('[data-testid="hydration-cup"]')).toHaveAttribute('data-ml', '100');
  });
});

test.describe('Hydration Cup — touch surface', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('F. a touch tap on the face records one entry', async ({ page }) => {
    await seed(page, { todayMl: 0 });
    await openHydration(page);
    await checkIn(page).tap();
    await expect(cup(page)).toHaveAttribute('data-ml', '100');
    await page.screenshot({ path: `${EVIDENCE}/touch-390.png` });
  });
});

test.describe('Hydration Cup — custom backdrop', () => {
  test('G. a custom background keeps the cup and both faces readable', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('lunartide-wallpaper-settings-v1', JSON.stringify({
        state: {
          applied: {
            backgroundKind: 'solid', builtinId: 'moon-tide', solidColor: '#e9c98f',
            gradientFrom: '#17272a', gradientTo: '#34283a', gradientAngle: 145,
            wallpaperId: null, imageOpacity: 0.78, blur: 0, brightness: 0.94, saturation: 0.9,
            scale: 1, fit: 'cover', positionX: 50, positionY: 50, tintColor: '#241d2a',
            tintOpacity: 0.22, interfaceClarity: 72, readabilityMode: 'standard',
          },
        },
        version: 0,
      }));
    });
    await seed(page, { theme: 'light', todayMl: 400 });
    await openHydration(page);

    await expect(cup(page)).toBeVisible();
    await expect(cup(page)).toHaveAttribute('data-ml', '400');
    await expect(checkIn(page)).toBeVisible();
    await page.screenshot({ path: `${EVIDENCE}/custom-backdrop-light-390.png` });
  });
});

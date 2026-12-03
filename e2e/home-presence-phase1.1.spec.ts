import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

/**
 * HOME PRESENCE PHASE 1.1 — Transparent Compact Signature Closure.
 *
 * Covers:
 *  - canonical signature binding for both owners (useAppStore.profile / partner)
 *  - live update without reload (identity editor save → presence re-render)
 *  - empty signature collapses the second line with no invented copy
 *  - translucent glass material, readable in light + dark
 *  - compact geometry with a 56–64px avatar and a single clamped signature line
 *  - responsive matrix with zero Rune Utility collision and correct Home order
 *  - zero-write proof: rendering Home mutates nothing; the editor is the only writer
 */

const TODAY = '2026-09-12';
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

const FORBIDDEN_COPY = ['你的月潮智能體夥伴。', '尚未設定', '你的夥伴', '正在陪著你'];
const clockInstalled = new WeakSet<Page>();

async function boot(page: Page, options: {
  viewport?: { width: number; height: number };
  theme?: 'light' | 'dark';
  userSignature?: string;
  charSignature?: string;
} = {}) {
  const errors = collectErrors(page);
  const theme = options.theme ?? 'light';
  // Pin "today" so the seeded dismissal applies and the check-in launcher
  // (not the auto panel) owns the space above Presence.
  const pinned = new Date(2026, 8, 12, 9, 12, 0);
  if (clockInstalled.has(page)) await page.clock.setSystemTime(pinned);
  else { await page.clock.install({ time: pinned }); clockInstalled.add(page); }
  await page.addInitScript(({ today, userSignature, charSignature, theme }) => {
    localStorage.setItem('lunartide-check-in', JSON.stringify({
      version: 1,
      state: {
        records: [], corrections: [], settlements: [],
        policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
        milestoneRewards: [], dismissedTodayDate: today,
      },
    }));
    localStorage.setItem('lunartide_data', JSON.stringify({
      version: 0,
      state: {
        auth: { authEnabled: false },
        theme,
        memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], activeConversationId: null,
        aiPrompting: { worldBookEntries: [] },
        profile: { displayName: '島鄉', status: '', bio: '', signature: userSignature, avatarInitial: '島', avatarColor: 'user' },
        partner: { id: 'agent-default', name: 'agent', displayName: 'LUNARIS', status: '', bio: '', signature: charSignature, avatarInitial: 'L', avatarColor: 'char' },
      },
    }));
  }, {
    today: TODAY,
    userSignature: options.userSignature ?? '在潮線之上慢慢走',
    charSignature: options.charSignature ?? '今晚月色剛好',
    theme,
  });
  await unlockWithDefaults(page);
  await page.setViewportSize(options.viewport ?? VIEWPORTS[2]);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('home-presence-pill')).toBeVisible();
  return errors;
}

test('both owners bind their own canonical signature onto the presence card', async ({ page }) => {
  const errors = await boot(page, { userSignature: '在潮線之上慢慢走', charSignature: '今晚月色剛好' });
  await expect(page.getByTestId('char-presence-intro')).toHaveText('今晚月色剛好');
  await expect(page.getByTestId('user-presence-intro')).toHaveText('在潮線之上慢慢走');
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('editing the user signature updates Home without a reload', async ({ page }) => {
  const errors = await boot(page, { userSignature: '舊簽名' });
  await expect(page.getByTestId('user-presence-intro')).toHaveText('舊簽名');
  await page.locator('[data-testid="user-avatar"]').click();
  await page.locator('.profile-edit-sheet textarea').fill('新的個人簽名');
  await page.locator('.profile-edit-sheet button[type="submit"]').click();
  await expect(page.locator('.profile-edit-overlay')).not.toBeVisible({ timeout: 3000 });
  await expect(page.getByTestId('user-presence-intro')).toHaveText('新的個人簽名');
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('editing the rune signature updates Home without a reload', async ({ page }) => {
  const errors = await boot(page, { charSignature: '舊簽名' });
  await expect(page.getByTestId('char-presence-intro')).toHaveText('舊簽名');
  await page.locator('[data-testid="char-avatar"]').click();
  await page.locator('.profile-edit-sheet textarea').fill('新的智能體簽名');
  await page.locator('.profile-edit-sheet button[type="submit"]').click();
  await expect(page.locator('.profile-edit-overlay')).not.toBeVisible({ timeout: 3000 });
  await expect(page.getByTestId('char-presence-intro')).toHaveText('新的智能體簽名');
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('empty signatures collapse the second line with no invented copy', async ({ page }) => {
  const errors = await boot(page, { userSignature: '', charSignature: '' });
  await expect(page.locator('.home-presence-pill__name')).toHaveText(['LUNARIS', '島鄉']);
  await expect(page.locator('.home-presence-pill__intro')).toHaveCount(0);
  for (const copy of FORBIDDEN_COPY) {
    await expect(page.getByText(copy, { exact: false })).toHaveCount(0);
  }
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`[${theme}] surface is translucent glass and text stays readable`, async ({ page }) => {
    const errors = await boot(page, { theme });
    const probe = await page.evaluate(() => {
      const pill = document.querySelector('[data-testid="home-presence-pill"]') as HTMLElement;
      const name = document.querySelector('.home-presence-pill__name') as HTMLElement;
      const intro = document.querySelector('.home-presence-pill__intro') as HTMLElement;
      const style = getComputedStyle(pill);
      const parse = (color: string) => (color.match(/[\d.]+/g) || []).map(Number);
      const lum = (c: number[]) => {
        const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const nameColor = parse(getComputedStyle(name).color);
      const introColor = parse(getComputedStyle(intro).color);
      return {
        backdrop: style.backdropFilter || (style as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter || '',
        bgAlpha: parse(style.backgroundColor)[3] ?? 1,
        nameLum: lum(nameColor),
        introAlpha: introColor[3] ?? 1,
        hasSheen: getComputedStyle(pill, '::after').backgroundImage !== 'none',
      };
    });
    expect(probe.backdrop).toContain('blur');
    expect(probe.bgAlpha).toBeLessThan(1);
    expect(probe.bgAlpha).toBeGreaterThan(0);
    expect(probe.hasSheen).toBe(true);
    expect(probe.introAlpha).toBe(1);
    // Readability: light theme → dark ink; dark theme → light ink.
    if (theme === 'light') expect(probe.nameLum).toBeLessThan(0.4);
    else expect(probe.nameLum).toBeGreaterThan(0.6);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
}

test('avatar is 56–64px and the card stays compact with a single clamped signature line', async ({ page }) => {
  await boot(page, { viewport: { width: 430, height: 932 } });
  const geometry = await page.evaluate(() => {
    const avatar = document.querySelector('.capsule-avatar')!.getBoundingClientRect();
    const pill = document.querySelector('[data-testid="home-presence-pill"]')!.getBoundingClientRect();
    const hits = [...document.querySelectorAll<HTMLElement>('[data-testid="user-avatar"], [data-testid="char-avatar"]')].map((el) => el.getBoundingClientRect());
    const intro = document.querySelector<HTMLElement>('.home-presence-pill__intro')!;
    return {
      avatarW: avatar.width,
      pillH: pill.height,
      minHit: Math.min(...hits.map((h) => h.width), ...hits.map((h) => h.height)),
      introHeight: intro.getBoundingClientRect().height,
      introWhiteSpace: getComputedStyle(intro).whiteSpace,
    };
  });
  expect(geometry.avatarW).toBeGreaterThanOrEqual(56);
  expect(geometry.avatarW).toBeLessThanOrEqual(64);
  expect(geometry.minHit).toBeGreaterThanOrEqual(44);
  expect(geometry.pillH).toBeLessThanOrEqual(126);
  expect(geometry.pillH).toBeGreaterThanOrEqual(100);
  expect(geometry.introWhiteSpace).toBe('nowrap');
  expect(geometry.introHeight).toBeLessThanOrEqual(15);
});

for (const viewport of VIEWPORTS) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${viewport.width}x${viewport.height} [${theme}]: responsive matrix keeps Home order intact`, async ({ page }) => {
      const errors = await boot(page, {
        viewport,
        theme,
        userSignature: '這是一段非常非常長的個人簽名內容用來驗證單行省略與不溢出行為',
        charSignature: '這是一段非常非常長的智能體簽名內容用來驗證單行省略不換行',
      });
      const geometry = await page.evaluate(() => {
        const missing: string[] = [];
        const box = (s: string) => {
          const el = document.querySelector(s);
          if (!el) { missing.push(s); return null; }
          return el.getBoundingClientRect();
        };
        const presence = box('[data-testid="home-presence-pill"]')!;
        const entry = box('[data-testid="top-utility-main"]')!;
        const world = box('[data-testid="rune-pixel-world"]')!;
        const utility = document.querySelector<HTMLElement>('[aria-label="開啟 Rune 快捷工具"]')?.getBoundingClientRect();
        const overlap = utility
          ? !(presence.right <= utility.left || presence.left >= utility.right || presence.bottom <= utility.top || presence.top >= utility.bottom)
          : false;
        const intros = [...document.querySelectorAll<HTMLElement>('.home-presence-pill__intro')].map((el) => ({
          clientWidth: el.clientWidth,
          scrollWidth: el.scrollWidth,
          whiteSpace: getComputedStyle(el).whiteSpace,
          height: el.getBoundingClientRect().height,
        }));
        const names = [...document.querySelectorAll<HTMLElement>('.home-presence-pill__name')].map((el) => el.getBoundingClientRect());
        return {
          missing,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          utilityOverlap: overlap,
          presenceTop: presence.top,
          entryBottom: entry.bottom,
          worldTop: world.top,
          intros,
          namesCollide: names.length === 2 ? !(names[0].right <= names[1].left || names[1].right <= names[0].left) : false,
        };
      });
      expect(geometry.missing, `${viewport.width} missing nodes`).toEqual([]);
      expect(geometry.overflow, `${viewport.width} overflow`).toBeLessThanOrEqual(0);
      expect(geometry.utilityOverlap, `${viewport.width} rune-utility collision`).toBe(false);
      expect(geometry.presenceTop, `${viewport.width} check-in spacing`).toBeGreaterThanOrEqual(geometry.entryBottom - 1);
      expect(geometry.worldTop, `${viewport.width} world order`).toBeGreaterThanOrEqual(geometry.presenceTop);
      expect(geometry.namesCollide, `${viewport.width} names collide`).toBe(false);
      for (const intro of geometry.intros) {
        expect(intro.whiteSpace, `${viewport.width} nowrap`).toBe('nowrap');
        expect(intro.height, `${viewport.width} single line`).toBeLessThanOrEqual(15);
        expect(intro.scrollWidth, `${viewport.width} clamps`).toBeGreaterThan(intro.clientWidth);
      }
      expect(errors.consoleErrors).toEqual([]);
      expect(errors.pageErrors).toEqual([]);
    });
  }
}

test('visual proof: compact glass presence in light, dark and empty states', async ({ page }) => {
  const outline = () => page.addStyleTag({ content: `
    [data-testid="top-utility-main"]{outline:3px solid #ff9f43!important;outline-offset:2px}
    [data-testid="home-presence-pill"]{outline:3px solid #a55eea!important;outline-offset:2px}
    [data-testid="rune-pixel-world"]{outline:3px solid #eb3b5a!important;outline-offset:-3px}
  ` });
  await boot(page, { viewport: { width: 430, height: 932 }, theme: 'light' });
  await outline();
  await page.screenshot({ path: 'docs/reports/evidence/home-presence-phase1.1/430x932-light.png', fullPage: true });

  await boot(page, { viewport: { width: 430, height: 932 }, theme: 'dark' });
  await outline();
  await page.screenshot({ path: 'docs/reports/evidence/home-presence-phase1.1/430x932-dark.png', fullPage: true });

  await boot(page, { viewport: { width: 390, height: 844 }, theme: 'light', userSignature: '', charSignature: '' });
  await outline();
  await page.screenshot({ path: 'docs/reports/evidence/home-presence-phase1.1/390x844-light-empty.png', fullPage: true });

  await boot(page, { viewport: { width: 1440, height: 900 }, theme: 'light' });
  await outline();
  await page.screenshot({ path: 'docs/reports/evidence/home-presence-phase1.1/1440x900-light.png', fullPage: true });
});

test('zero-write: rendering Home writes nothing; only the editor save mutates the profile', async ({ page }) => {
  await boot(page, { userSignature: '只讀簽名' });
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
  const before = await read();
  await page.locator('[data-testid="user-avatar"]').hover();
  await page.mouse.move(10, 10);
  await page.locator('.home-presence-pill__connector').click({ force: true });
  await expect(page.locator('.profile-edit-overlay')).toHaveCount(0);
  const after = await read();
  expect(after.profile).toEqual(before.profile);
  expect(after.partner).toEqual(before.partner);
});

import { expect, test, type Page } from '@playwright/test';

const legacyColor = { id: 'legacy-color', type: 'color', title: 'Legacy mist', value: '#AABBCC', tags: ['legacy'], favorite: false, createdAt: 1, updatedAt: 1 };
const collection = { id: 'collection-1', type: 'color_collection', title: 'Moon Tide', value: 'Moon Tide', note: 'Quiet evening colors', tags: ['cool'], favorite: false, createdAt: 2, updatedAt: 2, swatches: [
  { id: 'mist', name: 'Mist', hex: '#DDEBF2' }, { id: 'tide', name: 'Tide', hex: '#5B8196' }, { id: 'ink', name: 'Ink', hex: '#172A35' }, { id: 'pearl', name: 'Pearl', hex: '#F6F0E6' },
  { id: 'ember', name: 'Ember With An Extended Descriptive Title For Ellipsis', hex: '#E8A05A' },
] };
// Presentation-only luminance derivation (ColorCollectionBoard.foregroundFor),
// verified per swatch: light swatches get dark ink, dark swatches get white.
const SWATCH_INK: Array<{ hex: string; ink: 'rgb(36, 55, 67)' | 'rgb(255, 255, 255)' }> = [
  { hex: '#DDEBF2', ink: 'rgb(36, 55, 67)' }, { hex: '#5B8196', ink: 'rgb(255, 255, 255)' },
  { hex: '#172A35', ink: 'rgb(255, 255, 255)' }, { hex: '#F6F0E6', ink: 'rgb(36, 55, 67)' },
  { hex: '#E8A05A', ink: 'rgb(255, 255, 255)' },
];

const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const found: string[] = []; errors.set(page, found);
  page.on('console', (message) => { if (message.type() === 'error') found.push(`console.error: ${message.text()}`); });
  page.on('pageerror', (error) => found.push(`pageerror: ${error.message}`));
});

async function boot(page: Page, width: number, height: number, theme?: 'light' | 'dark') {
  // Block external Google Fonts so dev HMR does not stall / skew layout in
  // network-restricted environments (WebKit is sensitive).
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({ items, selectedTheme }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, ...(selectedTheme ? { theme: selectedTheme } : {}), conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    if (!sessionStorage.getItem('stash-phase-a-seeded')) {
      localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items }, version: 1 }));
      sessionStorage.setItem('stash-phase-a-seeded', 'true');
    }
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value: string) => { (window as Window & { __copied?: string }).__copied = value; } } });
    window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason));
  }, { items: [legacyColor, collection], selectedTheme: theme ?? null });
  await page.setViewportSize({ width, height });
  await page.goto('/stash');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.getByTestId('rune-stash-page')).toBeVisible();
  if (theme) await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

async function openCollections(page: Page, width: number) {
  await page.getByRole('tab', { name: '色彩' }).click();
  await page.getByRole('region', { name: '色彩工作區' }).getByRole('tab', { name: '已存配色' }).click();
}

test('legacy colors remain intact; collection search, detail, copy, cancel and ordered save use one owner', async ({ page }) => {
  await boot(page, 390, 844);
  const beforeBrowse = await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'));
  await expect(page.locator('[data-stash-id="legacy-color"]')).toBeVisible();
  await openCollections(page, 390);
  await expect(page.getByTestId('color-collection-preview')).toContainText('Moon Tide');
  await page.getByPlaceholder('搜尋內容、名稱或標籤').fill('#172A35');
  await expect(page.getByTestId('color-collection-preview')).toBeVisible();
  await page.getByPlaceholder('搜尋內容、名稱或標籤').fill('Mist');
  await expect(page.getByTestId('color-collection-preview')).toBeVisible();
  await page.getByRole('button', { name: '開啟已存配色 Moon Tide' }).click();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'))).toBe(beforeBrowse);
  await page.getByRole('button', { name: '複製 Mist #DDEBF2' }).click();
  expect(await page.evaluate(() => (window as Window & { __copied?: string }).__copied)).toBe('#DDEBF2');
  await expect(page.getByText('✓ 已複製')).toBeVisible();
  await page.getByRole('dialog', { name: 'Moon Tide' }).getByRole('button', { name: '編輯' }).click();
  const beforeCancel = await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'));
  await page.getByLabel('色票 1 名稱').fill('Changed but cancelled');
  await page.getByRole('button', { name: '取消' }).click();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'))).toBe(beforeCancel);
  await page.getByTestId('color-collection-preview').getByRole('button', { name: '編輯' }).click();
  await page.getByRole('button', { name: '色票 1 下移' }).click();
  await page.getByRole('button', { name: '儲存' }).click();
  await page.reload(); await page.waitForSelector('#pre-splash', { state: 'detached' });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-stash-v1') || '{}').state.items);
  expect(stored).toHaveLength(2); expect(stored.find((item: { id: string }) => item.id === 'legacy-color')).toEqual(legacyColor);
  expect(stored.find((item: { id: string }) => item.id === 'collection-1').swatches.map((swatch: { id: string }) => swatch.id)).toEqual(['tide', 'mist', 'ink', 'pearl', 'ember']);
});

test('create and delete mutate only the selected collection', async ({ page }) => {
  await boot(page, 430, 932);
  await openCollections(page, 430);
  await page.getByRole('button', { name: '新增' }).click();
  await page.getByRole('menuitem', { name: '新增已存配色' }).click();
  const editor = page.getByRole('dialog', { name: '新增已存配色' });
  await editor.getByLabel('名稱', { exact: true }).fill('Dawn Board');
  await editor.getByLabel('色票 1 名稱').fill('Dawn');
  await editor.getByLabel('色票 1 HEX').fill('#eeccaa');
  await editor.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText('Dawn Board')).toBeVisible();
  let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-stash-v1') || '{}').state.items);
  expect(stored).toHaveLength(3); expect(stored[0].swatches[0].hex).toBe('#EECCAA');
  await page.getByTestId('color-collection-preview').filter({ hasText: 'Dawn Board' }).getByRole('button', { name: '刪除' }).click();
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-stash-v1') || '{}').state.items);
  expect(stored.map((item: { id: string }) => item.id).sort()).toEqual(['collection-1', 'legacy-color']);
});

for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${width}x${height} ${theme}: preview and board geometry, contrast, dock inset, Avatar clearance`, async ({ page }) => {
      await boot(page, width, height, theme);
      await openCollections(page, width);
      const preview = page.getByTestId('color-collection-preview');
      await expect(preview).toBeVisible();
      for (const button of await preview.getByRole('button').all()) { const box = await button.boundingBox(); expect(box?.height).toBeGreaterThanOrEqual(44); }

      const landing = await page.evaluate(() => {
        const container = document.querySelector('.stash-palette-library')!;
        const card = document.querySelector<HTMLElement>('[data-testid="color-collection-preview"]')!;
        const surface = getComputedStyle(card).backgroundColor;
        const alpha = surface.match(/\/\s*([\d.]+)\s*\)$/);
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          fraction: card.getBoundingClientRect().width / container.getBoundingClientRect().width,
          surfaceAlpha: alpha ? Number(alpha[1]) : 1,
        };
      });
      expect(landing.overflow).toBe(0);
      if (width >= 800) expect(landing.fraction).toBeGreaterThan(.4); else expect(landing.fraction).toBeGreaterThan(.9);
      // Ambient Mist sits behind Stash; the card's own surface must stay opaque
      // enough that collection text remains readable over it.
      expect(landing.surfaceAlpha).toBeGreaterThanOrEqual(.5);

      // The Top Rune Avatar must clear the collection card controls.
      const avatarOverlap = await page.evaluate(() => {
        const avatar = document.querySelector<HTMLElement>('[data-testid="route-status-island"]');
        if (!avatar) throw new Error('Top Rune Avatar missing');
        const avatarRect = avatar.getBoundingClientRect();
        return Array.from(document.querySelectorAll<HTMLElement>('.stash-color-collection-preview button,.stash-header button,.stash-toolbar button')).some((node) => {
          const rect = node.getBoundingClientRect();
          return avatarRect.right > rect.left && avatarRect.left < rect.right && avatarRect.bottom > rect.top && avatarRect.top < rect.bottom;
        });
      });
      expect(avatarOverlap).toBe(false);

      await page.getByRole('button', { name: '開啟已存配色 Moon Tide' }).click();
      const board = page.locator('.stash-collection-board');
      await expect(board).toBeVisible();
      const boardGeometry = await page.evaluate(() => ({
        columns: getComputedStyle(document.querySelector('.stash-collection-board')!).gridTemplateColumns.split(' ').length,
        clipped: [...document.querySelectorAll('.stash-collection-board article')].some((node) => node.scrollWidth > node.clientWidth + 1),
        dialogOpen: Boolean(document.querySelector('.stash-collection-detail[role="dialog"]')),
      }));
      expect(boardGeometry.dialogOpen).toBe(true);
      expect(boardGeometry.columns).toBe(width >= 800 ? 3 : 2);
      expect(boardGeometry.clipped).toBe(false);
      // The long swatch name truncates inside its block, never bleeding out.
      const longName = await page.locator('.stash-collection-board article').filter({ hasText: 'Extended Descriptive' }).locator('strong').evaluate((node) => node.scrollWidth > node.clientWidth);
      expect(longName).toBe(true);
      // Luminance-derived ink per swatch (section 4 contract, presentation-only).
      for (const { hex, ink } of SWATCH_INK) {
        const article = page.locator('.stash-collection-board article').filter({ has: page.locator('code', { hasText: hex }) });
        await expect(article).toHaveCSS('color', ink);
      }
      // The retired floating Orb remains absent while the board is open.
      if (width >= 800) await expect(page.locator('[data-testid="rune-orb-host"]')).toHaveCount(0);

      await page.getByRole('dialog', { name: 'Moon Tide' }).getByRole('button', { name: '關閉' }).click();
      await expect(page.locator('.stash-collection-detail')).toHaveCount(0);

      // Dock collapsed/expanded safe inset: the last card clears the dock.
      if (width < 800) {
        const dock = page.locator('.mobile-tab-bar');
        await expect(dock).toBeVisible();
        await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
        await page.waitForTimeout(200);
        const inset = await page.evaluate(() => {
          const dockRect = document.querySelector('.mobile-tab-bar')!.getBoundingClientRect();
          const cards = [...document.querySelectorAll<HTMLElement>('[data-testid="color-collection-preview"]')];
          const last = cards[cards.length - 1]!.getBoundingClientRect();
          return { dockTop: dockRect.top, cardBottom: last.bottom };
        });
        expect(inset.cardBottom).toBeLessThanOrEqual(inset.dockTop + 2);
      }
    });
  }
}

import { expect, test } from '@playwright/test';
import { collectErrors, expectClean, unlockWithDefaults } from './helpers/unlock';

const wallpaper = {
  backgroundKind: 'builtin', builtinId: 'quiet-dawn', solidColor: '#151a1e',
  gradientFrom: '#17272a', gradientTo: '#34283a', gradientAngle: 145,
  wallpaperId: null, imageOpacity: 0.82, blur: 0, brightness: 0.96,
  saturation: 0.96, scale: 1, fit: 'cover', positionX: 50, positionY: 50,
  tintColor: '#241d2a', tintOpacity: 0.1, interfaceClarity: 58,
  readabilityMode: 'standard',
} as const;

type SidebarGeometry = {
  viewport: string;
  mounted: boolean;
  sidebar?: { width: number; height: number; scrollHeight: number; clientHeight: number; bodyScrollHeight: number; bodyClientHeight: number };
  brandHeight?: number;
  primaryRows?: Array<{ label: string; height: number; top: number }>;
  primaryGaps?: number[];
  workspaceTop?: number | null;
  workspaceRows?: number[];
  utilitiesTop?: number | null;
  active?: { width: number; height: number; top: number } | null;
  activeVisualHeight?: number | null;
};

async function measureSidebar(page: Parameters<typeof unlockWithDefaults>[0]): Promise<SidebarGeometry> {
  const viewport = page.viewportSize();
  return page.evaluate(({ width, height }) => {
    const sidebar = document.querySelector<HTMLElement>('.desktop-sidebar');
    if (!sidebar) return { viewport: `${width}x${height}`, mounted: false };
    const rect = sidebar.getBoundingClientRect();
    const rows = [...sidebar.querySelectorAll<HTMLElement>('.desktop-nav-item')].map((row) => {
      const box = row.getBoundingClientRect();
      return { label: row.textContent?.trim() || '', height: box.height, top: box.top };
    });
    const gaps = rows.slice(1).map((row, index) => row.top - (rows[index].top + rows[index].height));
    const workspace = sidebar.querySelector<HTMLElement>('.desktop-module-grid-section');
    const tiles = [...sidebar.querySelectorAll<HTMLElement>('.desktop-module-tile')];
    const rowTops = [...new Set(tiles.map((tile) => Math.round(tile.getBoundingClientRect().top)))];
    const workspaceRows = rowTops.map((top) => Math.max(...tiles.filter((tile) => Math.round(tile.getBoundingClientRect().top) === top).map((tile) => tile.getBoundingClientRect().height)));
    const footer = sidebar.querySelector<HTMLElement>('.desktop-sidebar-footer');
    const body = sidebar.querySelector<HTMLElement>('.desktop-sidebar-body');
    const active = sidebar.querySelector<HTMLElement>('.desktop-nav-item.active');
    const brand = sidebar.querySelector<HTMLElement>('.desktop-brand');
    const activeRect = active?.getBoundingClientRect();
    const activeSurface = active ? getComputedStyle(active, '::after') : null;
    const activeVisualHeight = activeRect && activeSurface
      ? activeRect.height - Number.parseFloat(activeSurface.top) - Number.parseFloat(activeSurface.bottom)
      : null;
    return {
      viewport: `${width}x${height}`,
      mounted: true,
      sidebar: { width: rect.width, height: rect.height, scrollHeight: sidebar.scrollHeight, clientHeight: sidebar.clientHeight, bodyScrollHeight: body?.scrollHeight ?? 0, bodyClientHeight: body?.clientHeight ?? 0 },
      brandHeight: brand?.getBoundingClientRect().height,
      primaryRows: rows,
      primaryGaps: gaps,
      workspaceTop: workspace?.getBoundingClientRect().top ?? null,
      workspaceRows,
      utilitiesTop: footer?.getBoundingClientRect().top ?? null,
      active: activeRect ? { width: activeRect.width, height: activeRect.height, top: activeRect.top } : null,
      activeVisualHeight,
    };
  }, viewport!);
}

async function seedSidebar(page: Parameters<typeof unlockWithDefaults>[0], theme: 'light' | 'dark') {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const target = window as Window & { __sidebarUnhandled?: string[] };
    target.__sidebarUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => target.__sidebarUnhandled?.push(String(event.reason)));
  });
  await page.addInitScript(({ nextTheme, nextWallpaper }) => {
    const persisted = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    persisted.state.theme = nextTheme;
    localStorage.setItem('lunartide_data', JSON.stringify(persisted));
    localStorage.setItem('lunartide-wallpaper-settings-v1', JSON.stringify({ state: { applied: nextWallpaper }, version: 0 }));
  }, { nextTheme: theme, nextWallpaper: wallpaper });
}

async function expectNoUnhandled(page: Parameters<typeof unlockWithDefaults>[0]) {
  expect(await page.evaluate(() => (window as Window & { __sidebarUnhandled?: string[] }).__sidebarUnhandled ?? [])).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} desktop keeps the wallpaper-visible glass sidebar readable`, async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedSidebar(page, theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });

    const sidebar = page.locator('.desktop-sidebar');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.locator('svg[aria-label="Lunartide"]')).toBeVisible();
    await expect(sidebar.getByText('月潮', { exact: true })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: '首頁' })).toHaveClass(/active/);
    await expect(sidebar.getByRole('button', { name: '外觀' })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: '每日緩存' })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: '設定' })).toBeVisible();

    const geometry = await sidebar.evaluate((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        width: rect.width,
        right: rect.right,
        scrollOverflow: element.scrollWidth - element.clientWidth,
        backdrop: style.backdropFilter || style.webkitBackdropFilter,
        background: style.backgroundColor,
      };
    });
    expect(geometry.width).toBe(288);
    expect(geometry.right).toBe(288);
    expect(geometry.scrollOverflow).toBeLessThanOrEqual(0);
    // Phase 1.4 contract: transparent base, no backdrop blur (wallpaper must pass through),
    // no opaque fill anywhere.
    expect(geometry.backdrop).toBe('none');
    expect(geometry.background).toBe('rgba(0, 0, 0, 0)');
    await expect(page.locator('[data-testid="global-wallpaper-layer"]')).toBeVisible();
    await page.screenshot({ path: `e2e/screenshots/sidebar-glass-${theme}-desktop.png`, fullPage: true });
    await expectNoUnhandled(page);
    expectClean(pageErrors, consoleErrors);
  });
}

test('tablet and mobile drawer retains hierarchy without overflow', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedSidebar(page, 'light');
  for (const viewport of [{ width: 820, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator('.mobile-header')).toBeVisible();
    await page.getByRole('button', { name: '開啟側邊欄' }).click();
    const sidebar = page.locator('.desktop-sidebar');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.locator('svg[aria-label="Lunartide"]')).toBeVisible();
    await expect(sidebar.getByRole('link', { name: '首頁' })).toHaveClass(/active/);
    expect((await sidebar.getByRole('link', { name: '首頁' }).evaluate((element) => element.getBoundingClientRect().height))).toBeGreaterThanOrEqual(44);
    expect(await sidebar.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (viewport.width === 820) await page.screenshot({ path: 'e2e/screenshots/sidebar-glass-tablet-drawer.png', fullPage: true });
    await page.getByRole('button', { name: '關閉側邊欄' }).click();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '開啟側邊欄' }).click();
  await page.screenshot({ path: 'e2e/screenshots/sidebar-glass-mobile-drawer.png', fullPage: true });
  await expectNoUnhandled(page);
  expectClean(pageErrors, consoleErrors);
});

test('phase 1.2 closure geometry audit', async ({ page }) => {
  await seedSidebar(page, 'light');
  const matrix: SidebarGeometry[] = [];
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    if (viewport.width < 1024) await page.getByRole('button', { name: '開啟側邊欄' }).click();
    matrix.push(await measureSidebar(page));
  }
  console.log(`SIDEBAR_GEOMETRY_AFTER=${JSON.stringify(matrix)}`);
  expect(matrix[0].sidebar!.bodyScrollHeight).toBeLessThanOrEqual(matrix[0].sidebar!.bodyClientHeight);
  expect(matrix[1].sidebar!.bodyScrollHeight).toBeLessThanOrEqual(matrix[1].sidebar!.bodyClientHeight);
  // Phase 1.4: active state no longer paints a filled pill (::after removed) —
  // activeVisualHeight is NaN/null, never a large card.
  expect(Number.isNaN(matrix[0].activeVisualHeight ?? NaN)).toBe(true);
  expect(matrix[3].mounted).toBe(true);
  await expectNoUnhandled(page);
});

test('all five presets preserve readable canonical glass in light and dark', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedSidebar(page, 'light');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  const presets = ['lunar-tide', 'amber-dusk', 'verdant-tide', 'eclipse', 'rosy-mist'];
  for (const theme of ['light', 'dark'] as const) {
    for (const presetId of presets) {
      await page.evaluate(({ theme, presetId }) => {
        const app = JSON.parse(localStorage.getItem('lunartide_data')!);
        app.state.theme = theme;
        localStorage.setItem('lunartide_data', JSON.stringify(app));
        localStorage.setItem('lunartide-theme-preset', JSON.stringify({ state: { presetId, accentOverride: null }, version: 0 }));
      }, { theme, presetId });
      await page.reload();
      await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
      const material = await page.locator('.desktop-sidebar').evaluate((element) => {
        const style = getComputedStyle(element);
        const label = element.querySelector<HTMLElement>('.desktop-nav-label');
        return { background: style.backgroundColor, backdrop: style.backdropFilter, labelColor: label ? getComputedStyle(label).color : '' };
      });
      expect(material.background).toBe('rgba(0, 0, 0, 0)');
      expect(material.backdrop).toBe('none');
      expect(material.labelColor).not.toBe('rgba(0, 0, 0, 0)');
    }
  }
  await expectNoUnhandled(page);
  expectClean(pageErrors, consoleErrors);
});

test('glass material remains translucent for no, builtin, and detailed custom wallpaper', async ({ page }) => {
  test.skip(test.info().project.name === 'webkit', 'WebKit IndexedDB cannot store Blob wallpapers (documented limitation)');
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedSidebar(page, 'light');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });

  await page.evaluate(async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><defs><pattern id="p" width="32" height="32" patternUnits="userSpaceOnUse"><rect width="32" height="32" fill="#29434a"/><circle cx="8" cy="8" r="5" fill="#d5a968"/><path d="M0 24Q8 16 16 24T32 24" fill="none" stroke="#88b8ad" stroke-width="3"/></pattern></defs><rect width="1200" height="800" fill="url(#p)"/></svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('lunartide-wallpapers', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('wallpapers', { keyPath: 'id' });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('wallpapers', 'readwrite');
        tx.objectStore('wallpapers').put({ id: 'sidebar-detail', original: blob, thumbnail: blob, fileType: blob.type, fileName: 'sidebar-detail.svg', createdAt: new Date().toISOString(), protectedOriginal: true });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
  });

  const modes = [
    { backgroundKind: 'theme', wallpaperId: null },
    { backgroundKind: 'builtin', wallpaperId: null },
    { backgroundKind: 'custom', wallpaperId: 'sidebar-detail' },
  ] as const;
  for (const mode of modes) {
    await page.evaluate(({ base, mode }) => {
      localStorage.setItem('lunartide-wallpaper-settings-v1', JSON.stringify({ state: { applied: { ...base, ...mode } }, version: 0 }));
    }, { base: wallpaper, mode });
    await page.reload();
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    const sidebar = page.locator('.desktop-sidebar');
    await expect(sidebar).toBeVisible();
    const material = await sidebar.evaluate((element) => ({
      background: getComputedStyle(element).backgroundColor,
      backdrop: getComputedStyle(element).backdropFilter,
    }));
    expect(material.backdrop).toBe('none');
    expect(material.background).toBe('rgba(0, 0, 0, 0)');
    if (mode.backgroundKind !== 'theme') await expect(page.locator('[data-testid="global-wallpaper-layer"]')).toBeVisible();
  }
  await expectNoUnhandled(page);
  expectClean(pageErrors, consoleErrors);
});

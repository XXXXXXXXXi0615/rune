import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp, collectErrors, expectClean } from './helpers/unlock';

for (const width of [390, 430, 1280]) {
  test(`appearance 5-tab shell keeps legacy preferences recoverable with fixed dock at ${width}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 932 });
    await page.emulateMedia({ colorScheme: width === 430 ? 'dark' : 'light', reducedMotion: 'reduce' });
    const errors = collectErrors(page);
    await unlockWithDefaults(page);
    await page.addInitScript((width) => {
      const app = JSON.parse(localStorage.getItem('lunartide_data')!);
      app.state.theme = width === 430 ? 'dark' : 'light';
      localStorage.setItem('lunartide_data', JSON.stringify(app));
      if (!localStorage.getItem('retirement-fixture')) {
        localStorage.setItem('lunartide-theme-preset', JSON.stringify({ state: { presetId: 'rosy-mist', accentOverride: null }, version: 0 }));
        localStorage.setItem('lunartide-dock-preferences', JSON.stringify({ state: { dockScale: 'small', manuallyCollapsed: false }, version: 0 }));
        localStorage.setItem('retirement-fixture', '1');
      }
    }, width);
    await page.goto('/settings/appearance/dock');
    await prepareInteractiveApp(page);
    await expect(page).toHaveURL(/\/settings\/appearance\/wallpaper$/);
    // T1 closure: the approved appearance shell keeps all five tabs, and the
    // theme presets + dock size control are live again (they were never retired).
    await expect(page.getByRole('tab', { name: '背景', exact: true })).toBeVisible();
    await expect(page.getByRole('tablist', { name: '外觀設定分類' }).getByRole('tab')).toHaveCount(5);
    await page.getByRole('tab', { name: '背景', exact: true }).click();
    await expect(page.getByTestId('wallpaper-settings')).toBeVisible();
    await page.getByRole('tab', { name: '主題', exact: true }).click();
    await expect(page.locator('.appearance-theme-card')).toHaveCount(5);
    await expect(page.getByRole('radiogroup', { name: '底部導覽列大小' })).toHaveCount(1);
    // The seeded preference is stored AND applied — presets style the app.
    await expect(page.locator('html')).toHaveAttribute('data-appearance-preset', 'rosy-mist');
    await expect(page.locator('#app')).toHaveAttribute('data-dock-scale', 'large');
    await expect(page.locator('.mobile-tab-bar')).toHaveAttribute('data-dock-scale', 'large');
    expect(await page.locator('#app').evaluate(el => getComputedStyle(el).getPropertyValue('--dock-visual-height').trim())).toBe('71.28px');
    await page.getByRole('button', { name: '收合導覽列', exact: true }).click();
    await expect(page.getByRole('button', { name: '展開導覽列', exact: true })).toBeFocused();
    await page.reload();
    await prepareInteractiveApp(page);
    await page.getByRole('button', { name: '展開導覽列', exact: true }).click();
    await expect(page.locator('.mobile-tab-bar')).toHaveAttribute('data-dock-scale', 'large');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-dock-preferences')!).state.dockScale)).toBe('small');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-theme-preset')!).state.presetId)).toBe('rosy-mist');
    expect(await page.locator('#app').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('appearance.png') });
    await page.goto('/settings');
    await expect(page.locator('[href="/settings/appearance/dock"]')).toHaveCount(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('uploaded wallpaper applies, survives reload and cancellation', async ({ browserName, playwright }, testInfo) => {
  // WebKit ephemeral contexts reject IndexedDB Blob writes on this macOS runtime.
  // Use an isolated persistent profile; never touch the operator's browser data.
  const profile = await mkdtemp(join(tmpdir(), 'rune-wallpaper-test-'));
  const context = await playwright[browserName].launchPersistentContext(profile, { baseURL: 'http://127.0.0.1:5173' });
  try {
    const page = await context.newPage();
    const errors = collectErrors(page);
    await unlockWithDefaults(page);
    await page.goto('/settings/appearance/wallpaper');
    await prepareInteractiveApp(page);
    // T1 closure: the wallpaper panel lives in the 背景 tab of the five-tab shell.
    await page.getByRole('tab', { name: '背景', exact: true }).click();
    await page.waitForSelector('[data-testid="wallpaper-settings"]', { timeout: 15_000 });
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 900;
      const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#dec8d4'; ctx.fillRect(0, 0, 600, 900);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.locator('input[type=file]').setInputFiles({ name: 'wallpaper.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await expect(page.locator('.wallpaper-apply')).toBeEnabled().catch(async (error) => {
      console.log(await page.locator('.wallpaper-settings').innerText());
      console.log(errors);
      await page.screenshot({ path: testInfo.outputPath('upload-failure.png') });
      throw error;
    });
    await page.locator('.wallpaper-apply').click();
    await page.reload();
    await prepareInteractiveApp(page);
    // T1 closure: the five-tab shell reopens on 主題 after a reload, so re-open 背景.
    await page.getByRole('tab', { name: '背景', exact: true }).click();
    await page.waitForSelector('[data-testid="wallpaper-settings"]', { timeout: 15_000 });
    await expect(page.getByTestId('global-wallpaper-layer')).toBeAttached();
    await expect(page.getByRole('button', { name: '更換圖片', exact: true })).toBeVisible();
    await page.getByRole('slider', { name: '圖片亮度', exact: true }).fill('0.5');
    await page.locator('.wallpaper-cancel').click();
    await expect(page.getByRole('slider', { name: '圖片亮度', exact: true })).not.toHaveValue('0.5');
    await expect(page.getByTestId('global-wallpaper-layer')).toBeAttached();
    const canvasBackground = () => page.locator('#settings-view').evaluate(el => ({
      color: getComputedStyle(el, '::before').backgroundColor,
      image: getComputedStyle(el, '::before').backgroundImage,
    }));
    await expect.poll(canvasBackground).toEqual({ color: 'rgba(0, 0, 0, 0)', image: 'none' });
    // The shell theme toggle still owns light/dark; the 主題 tab owns the
    // preset gallery and dock size (T1 closure — not retired).
    await page.getByRole('tab', { name: '主題', exact: true }).click();
    await expect(page.getByText('外觀模式', { exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: '模式', exact: true })).toHaveCount(0);
    const toggle = page.locator('.home-theme-toggle');
    const initialTheme = await page.locator('html').getAttribute('data-theme');
    await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', initialTheme === 'dark' ? 'light' : 'dark');
    await expect.poll(canvasBackground).toEqual({ color: 'rgba(0, 0, 0, 0)', image: 'none' });
    await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', initialTheme!);
    await expect.poll(canvasBackground).toEqual({ color: 'rgba(0, 0, 0, 0)', image: 'none' });
    await page.screenshot({ path: testInfo.outputPath('wallpaper.png') });
    const surfaces = await page.evaluate(() => {
      const selectors = ['html', '#root', '#app', '.global-wallpaper', '.global-wallpaper__layer', '.app-content-layer', '.app-workspace', '.app-main', '.system-top-bar', '.settings-page', '.settings-detail-window', '.settings-detail-body', '.appearance-page', '.mobile-tab-bar', '.mobile-tab-bar__surface'];
      return selectors.map(selector => {
        const el = document.querySelector(selector); if (!el) return {selector, missing:true};
        const css = getComputedStyle(el); const r = el.getBoundingClientRect();
        return {selector, background:css.background, opacity:css.opacity, filter:css.backdropFilter, zIndex:css.zIndex, rect:{x:r.x,y:r.y,width:r.width,height:r.height}, surfaceOpacity:css.getPropertyValue('--wallpaper-surface-opacity')};
      });
    });
    await testInfo.attach('wallpaper-surfaces', { body: JSON.stringify(surfaces,null,2), contentType:'application/json' });
    const rootSurface = surfaces.find(surface => surface.selector === 'html')!;
    const appSurface = surfaces.find(surface => surface.selector === '#app')!;
    expect(rootSurface.surfaceOpacity).not.toBe('');
    expect(appSurface.surfaceOpacity).toBe(rootSurface.surfaceOpacity);
    expect(appSurface.background).toContain('rgba(0, 0, 0, 0)');
    expectClean(errors.pageErrors, errors.consoleErrors);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

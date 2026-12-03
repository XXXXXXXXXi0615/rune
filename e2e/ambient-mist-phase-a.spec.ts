import { expect, test, type Page } from '@playwright/test';

const runtimeErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = []; runtimeErrors.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console.error: ${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.addInitScript(() => window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason)));
});
test.afterEach(({ page }) => expect(runtimeErrors.get(page)).toEqual([]));

async function boot(page: Page, path: string, width: number, height: number, theme: 'light' | 'dark') {
  await page.addInitScript(({ selectedTheme }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, theme: selectedTheme, conversations: [], providers: [], aiRoles: {}, dismissedTodayDate: new Date().toISOString().slice(0, 10) }, version: 2 }));
  }, { selectedTheme: theme });
  await page.setViewportSize({ width, height }); await page.goto(path);
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
  for (const theme of ['light', 'dark'] as const) test(`${width}x${height} ${theme}: Home and Stash mist stays behind content`, async ({ page }) => {
    await boot(page, '/', width, height, theme);
    const mist = page.getByTestId('ambient-mist'); await expect(mist).toBeVisible();
    const homeProof = await page.evaluate(() => {
      const mist = document.querySelector<HTMLElement>('[data-testid=ambient-mist]')!;
      const content = document.querySelector<HTMLElement>('.app-content-layer')!;
      const field = mist.querySelector<HTMLElement>('.ambient-mist__field')!;
      const style = getComputedStyle(field);
      return { pointer: getComputedStyle(mist).pointerEvents, position: getComputedStyle(mist).position, mistZ: Number(getComputedStyle(mist).zIndex), contentZ: Number(getComputedStyle(content).zIndex), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, animationName: style.animationName, animatedProperties: ['transform', 'opacity'] };
    });
    expect(homeProof).toMatchObject({ pointer: 'none', position: 'absolute', overflow: 0, animatedProperties: ['transform', 'opacity'] });
    expect(homeProof.contentZ).toBeGreaterThan(0);
    await page.goto('/stash'); await page.waitForSelector('#pre-splash', { state: 'detached' }); await expect(page.getByTestId('ambient-mist')).toBeVisible();
    const scrollBefore = await mist.evaluate((node) => node.getBoundingClientRect().top); await page.locator('.app-main').evaluate((node) => { node.scrollTop = 180; }); const scrollAfter = await mist.evaluate((node) => node.getBoundingClientRect().top);
    expect(scrollAfter).toBe(scrollBefore); expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.goto('/settings'); await page.waitForSelector('#pre-splash', { state: 'detached' }); await expect(page.getByTestId('ambient-mist')).toHaveCount(0);
  });
}

test('reduced motion keeps a static diffuse layer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await boot(page, '/stash', 390, 844, 'light');
  await expect(page.locator('.ambient-mist__field').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.ambient-mist__field').first()).toHaveCSS('will-change', 'auto');
});

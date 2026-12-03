import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const evidenceDir = fileURLToPath(new URL('../docs/reports/evidence/observatory-user-u1-visual-p0/', import.meta.url));

async function seedTrace(page: Page) {
  await page.evaluate(async () => {
    const { repo } = await import(/* @vite-ignore */'/e2e/helpers/activityLedgerFixture.ts');
    const now = Date.now();
    await repo.saveSemanticActivity({ actor: 'user', surface: 'chat', kind: 'text_committed', sourceId: 'u1-input', occurredAt: now, counts: { committedGraphemes: 123 } });
    await repo.saveSemanticActivity({ actor: 'agent', surface: 'agent', kind: 'agent_completed', sourceId: 'u1-agent', occurredAt: now, durationMs: 60_000, counts: { commandCount: 3, changedFileCount: 2 } });
    const usageSource = await (await fetch('/src/hooks/useUsageTracker.ts')).text();
    const usageUrl = usageSource.match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1];
    const { useUsageStore } = await import(/* @vite-ignore */usageUrl);
    const date = (offset: number) => {
      const value = new Date(); value.setDate(value.getDate() + offset);
      return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    };
    useUsageStore.getState().pauseSession();
    const boundary = useUsageStore.getState().boundary;
    useUsageStore.setState({
      isTracking: false,
      currentSession: null,
      dailyRecords: [
        { dateKey: date(0), totalDurationMs: 300_000, moduleDurationsMs: { chat: 240_000, other: 60_000 } },
        { dateKey: date(-1), totalDurationMs: 1_200_000, moduleDurationsMs: { chat: 1_200_000 } },
        { dateKey: date(-3), totalDurationMs: 0, moduleDurationsMs: {} },
      ],
      boundary: { ...boundary, episode: { ...boundary.episode, accruedMs: 10_560_000, activeSince: null } },
    });
    (window as Window & { __u1UsageBefore?: string }).__u1UsageBefore = JSON.stringify(useUsageStore.getState().dailyRecords);
    (window as Window & { __u1UsageStore?: typeof useUsageStore }).__u1UsageStore = useUsageStore;
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('.home-theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

const scenarios = [
  { name: '360x800', viewport: { width: 360, height: 800 } },
  { name: '390x844', viewport: { width: 390, height: 844 } },
  { name: '430x932', viewport: { width: 430, height: 932 } },
  { name: '390x500', viewport: { width: 390, height: 500 } },
  { name: '1440-shell430', viewport: { width: 1440, height: 900 } },
] as const;

for (const scenario of scenarios) {
  test(`${scenario.name} USER Moon Glass geometry`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    mkdirSync(evidenceDir, { recursive: true });
    const errors = collectErrors(page);
    await unlockWithDefaults(page);
    await page.route('http://127.0.0.1:47832/events', route => route.fulfill({ contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: ': no activity\n\n' }));
    await page.setViewportSize(scenario.viewport);
    await page.goto('/tidewatch');
    await prepareInteractiveApp(page);
    await seedTrace(page);

    const glass = page.getByTestId('observatory-user-moon-glass');
    await expect(glass).toBeVisible();
    await expect(glass).toHaveAttribute('data-rune-glass-variant', 'moon');
    await expect(glass).toHaveAttribute('data-rune-glass-scrim', 'local');
    await expect(page.locator('#tw-overview')).not.toContainText('Agent 執行');
    await expect(page.locator('#tw-overview')).not.toContainText('commands');
    await expect(page.getByTestId('trace-usage')).toHaveText('0h 5m');
    await expect(page.getByTestId('trace-text')).toContainText('123');
    await expect(page.getByTestId('trace-episode')).toHaveText('176 分');
    await expect(page.locator('.tw-data-disclosure')).toHaveCount(3);

    const metrics = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().toJSON();
      const glass = document.querySelector('[data-testid="observatory-user-moon-glass"]')!;
      const all = [glass, ...glass.querySelectorAll('*')];
      const blurred = all.filter(node => {
        const style = getComputedStyle(node);
        const filters = `${style.backdropFilter} ${style.webkitBackdropFilter}`;
        return /blur\((?!0(?:px)?\))/.test(filters);
      });
      const app = document.querySelector('#app')!;
      const trace = document.querySelector('.tw-trace')!;
      const glassStyle = getComputedStyle(glass);
      const safetyStyle = getComputedStyle(glass.querySelector('.tw-trace-summary')!);
      return {
        viewport: { width: innerWidth, height: innerHeight },
        app: { rect: rect('#app'), clientWidth: app.clientWidth, scrollWidth: app.scrollWidth },
        trace: { rect: rect('.tw-trace'), clientWidth: trace.clientWidth, scrollWidth: trace.scrollWidth },
        hero: rect('.tidewatch-header'),
        glass: rect('[data-testid="observatory-user-moon-glass"]'),
        glassStyle: {
          backgroundColor: glassStyle.backgroundColor,
          backdropFilter: glassStyle.backdropFilter,
          webkitBackdropFilter: glassStyle.webkitBackdropFilter,
          borderColor: glassStyle.borderColor,
        },
        localSafetyStyle: {
          backgroundColor: safetyStyle.backgroundColor,
          backdropFilter: safetyStyle.backdropFilter,
          webkitBackdropFilter: safetyStyle.webkitBackdropFilter,
        },
        captionFontSizes: [...glass.querySelectorAll('small')].map(node => Number.parseFloat(getComputedStyle(node).fontSize)),
        blurLayerCount: blurred.length,
        blurLayers: blurred.map(node => (node as HTMLElement).className),
      };
    });
    expect(metrics.app.rect.width).toBeLessThanOrEqual(430.5);
    expect(metrics.app.scrollWidth).toBeLessThanOrEqual(metrics.app.clientWidth + 1);
    expect(metrics.trace.scrollWidth).toBeLessThanOrEqual(metrics.trace.clientWidth + 1);
    expect(metrics.blurLayerCount).toBe(1);
    expect(Math.min(...metrics.captionFontSizes)).toBeGreaterThanOrEqual(11);
    expect(metrics.hero.height).toBeLessThanOrEqual(scenario.viewport.width >= 720 ? 210 : 170);

    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme);
      await page.locator('.app-main').evaluate(element => { element.scrollTop = 0; });
      await page.screenshot({ path: `${evidenceDir}after-${testInfo.project.name}-${scenario.name}-${theme}.png` });
    }

    await page.getByRole('button', { name: '30 日', exact: true }).click();
    await page.locator('.tw-data-disclosure').first().locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.tw-data-disclosure').first()).toHaveAttribute('open', '');
    await page.keyboard.press('Enter');
    await expect(page.locator('.tw-data-disclosure').first()).not.toHaveAttribute('open', '');
    const targets = await page.locator('.tw-data-disclosure > summary, .tw-trace-range button').evaluateAll(nodes => nodes.map(node => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })));
    for (const target of targets) { expect(target.width).toBeGreaterThanOrEqual(44); expect(target.height).toBeGreaterThanOrEqual(44); }
    const unchanged = await page.evaluate(() => {
      const win = window as Window & { __u1UsageBefore?: string; __u1UsageStore?: { getState(): { dailyRecords: unknown[] } } };
      return JSON.stringify(win.__u1UsageStore?.getState().dailyRecords) === win.__u1UsageBefore;
    });
    expect(unchanged).toBe(true);
    writeFileSync(`${evidenceDir}after-${testInfo.project.name}-${scenario.name}.json`, JSON.stringify(metrics, null, 2));
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('USER fallbacks, font scale and reduced preferences remain truthful', async ({ page, browserName }) => {
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({ contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: ': no activity\n\n' }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/tidewatch');
  await prepareInteractiveApp(page);
  await page.evaluate(async () => {
    const usageSource = await (await fetch('/src/hooks/useUsageTracker.ts')).text();
    const usageUrl = usageSource.match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1];
    const { useUsageStore } = await import(/* @vite-ignore */usageUrl);
    useUsageStore.getState().pauseSession();
    useUsageStore.setState({ dailyRecords: [], currentSession: null, isTracking: false });
  });
  await page.getByRole('tab', { name: 'AGENT', exact: true }).click();
  await page.getByRole('tab', { name: 'USER', exact: true }).click();
  const glass = page.getByTestId('observatory-user-moon-glass');
  await expect(page.getByTestId('trace-usage')).toHaveText('未記錄');
  await expect(page.getByTestId('trace-text')).toHaveText('未記錄');
  for (const scale of [.85, 1, 1.25]) {
    await page.locator('html').evaluate((element, value) => element.style.setProperty('--font-scale', String(value)), scale);
    const trace = page.getByTestId('user-trace');
    expect(await trace.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  }
  const duration = await glass.evaluate(node => getComputedStyle(node).transitionDuration);
  expect(duration === '0s' || duration.split(',').every(value => Number.parseFloat(value) === 0)).toBe(true);
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    await expect.poll(() => glass.evaluate(node => getComputedStyle(node).backdropFilter)).toBe('none');
  }
});

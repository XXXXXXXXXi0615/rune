import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Global focus capsule persistence — the owner's rejection case.
 * One capsule on every AppShell route (including Home), one session, no legacy
 * modal on capsule click, and the countdown survives route changes.
 */

const screens = resolve('docs/reports/evidence/rune-focus-global-island/screens');
const videos = resolve('docs/reports/evidence/rune-focus-global-island/video');

async function blockFonts(page: Page) {
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.route('https://fonts.gstatic.com/**', route => route.abort());
}

async function boot(page: Page, url = '/') {
  await blockFonts(page);
  await unlockWithDefaults(page);
  await page.goto(url);
  await prepareInteractiveApp(page);
}

async function startFromTerminal(page: Page) {
  await page.goto('/tidewatch?shelf=focus');
  await prepareInteractiveApp(page);
  const workspace = page.getByTestId('terminal-focus-workspace');
  await expect(workspace).toBeVisible({ timeout: 15000 });
  const start = workspace.getByRole('button', { name: '開始這一輪' }).first();
  await start.click();
  await expect(page.getByTestId('route-focus-status')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(400);
}

const capsuleTime = (page: Page) => page.evaluate(() => document.querySelector('[data-testid="route-focus-status"] .route-status-timer')?.textContent ?? '');
const toSeconds = (label: string) => {
  const match = label.match(/(\d{2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
};
const readHistory = (page: Page) => page.evaluate(() => {
  const raw = localStorage.getItem('lunartide_data');
  if (!raw) return 0;
  try { return (JSON.parse(raw) as { state?: { focusSessionLog?: unknown[] } })?.state?.focusSessionLog?.length ?? 0; } catch { return 0; }
});

/** SPA route change through the real BrowserRouter history listener. */
async function spa(page: Page, path: string, url: RegExp) {
  await page.evaluate(next => {
    window.history.pushState({}, '', next);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
  await expect(page).toHaveURL(url);
  await expect(page.getByTestId('focus-capsule')).toHaveCount(1);
}

/** Real UI navigation path (launcher) used at least once per flow. */
async function viaLauncher(page: Page, label: string, url: RegExp) {
  await page.getByTestId('route-status-island').click();
  await expect(page.getByTestId('rune-launcher-popover')).toBeVisible();
  await page.getByRole('button', { name: `打開${label}` }).click();
  await expect(page).toHaveURL(url);
  await expect(page.getByTestId('focus-capsule')).toHaveCount(1);
}

async function goHome(page: Page) {
  await spa(page, '/', /\/$/);
  await expect(page.getByTestId('focus-capsule')).toHaveCount(1);
}

test.describe.configure({ mode: 'serial' });

test('Terminal start → Home keeps exactly one capsule and the old modal stays closed', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await startFromTerminal(page);
  const before = await capsuleTime(page);
  expect(before).toMatch(/\d{2}:\d{2}/);
  await page.screenshot({ path: `${screens}/01-terminal-running.png` });

  await goHome(page);
  await expect(page.getByTestId('tidebound-quick-panel')).toHaveCount(0);
  await page.waitForTimeout(1600);
  const after = await capsuleTime(page);
  expect(toSeconds(after)).toBeLessThan(toSeconds(before));
  await page.screenshot({ path: `${screens}/02-home-capsule.png` });
  await info.attach('home-capsule', { body: Buffer.from(JSON.stringify({ before, after }), 'utf8'), contentType: 'application/json' });
});

test('Home → Chat → Map → Calendar → Lexicon keeps one capsule, one session, no modal', async ({ page }, info) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await startFromTerminal(page);
  const samples: Array<{ route: string; label: string }> = [];
  await goHome(page);
  const capture = async (route: string) => {
    await expect(page.getByTestId('focus-capsule')).toHaveCount(1);
    await expect(page.getByTestId('tidebound-quick-panel')).toHaveCount(0);
    await page.waitForTimeout(1200);
    const label = await capsuleTime(page);
    const stored = await page.evaluate(() => {
      const raw = localStorage.getItem('focus-session');
      if (!raw) return null;
      try { const p = JSON.parse(raw); return { status: p.state?.status, remaining: p.state?.remainingSeconds, endAt: p.state?.endAt }; } catch { return null; }
    });
    expect(label).toMatch(/\d{2}:\d{2}/);
    samples.push({ route, label, stored });
  };
  await capture('home');
  await viaLauncher(page, 'Chat', /\/chat/);
  await capture('chat');
  await spa(page, '/map', /\/map/);
  await capture('map');
  await viaLauncher(page, 'Calendar', /\/calendar/);
  await capture('calendar');
  await spa(page, '/moonlex', /\/moonlex/);
  await capture('lexicon');

  // Terminal via a full navigation: persistence must survive a reload too.
  await page.goto('/tidewatch?shelf=focus');
  await prepareInteractiveApp(page);
  await capture('terminal');

  for (let index = 1; index < samples.length; index += 1) {
    expect(toSeconds(samples[index].label)).toBeLessThan(toSeconds(samples[index - 1].label) + 1);
  }
  expect(samples.at(-1)!.label).not.toBe(samples[0].label);
  await page.screenshot({ path: `${screens}/03-lexicon-capsule.png` });
  await info.attach('route-samples', { body: Buffer.from(JSON.stringify(samples, null, 2)), contentType: 'application/json' });
});

test('Home expand, pause, resume and Escape keep the same surface', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await startFromTerminal(page);
  await goHome(page);

  await page.getByTestId('route-focus-status').click();
  await expect(page.getByTestId('focus-capsule')).toHaveAttribute('data-expanded', 'true');
  await expect(page.getByTestId('focus-capsule-panel')).toBeVisible();
  await page.screenshot({ path: `${screens}/04-home-expanded.png` });
  await page.getByTestId('focus-capsule-toggle').click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  await expect(page.getByTestId('focus-capsule')).toHaveAttribute('data-expanded', 'false');
  await expect(page.getByTestId('route-focus-status')).toContainText('Ⅱ');
  const paused = await capsuleTime(page);
  await page.waitForTimeout(2200);
  expect(await capsuleTime(page)).toBe(paused);

  await page.getByTestId('route-focus-status').click();
  await page.getByTestId('focus-capsule-toggle').click();
  await page.waitForTimeout(2300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  expect(toSeconds(await capsuleTime(page))).toBeLessThan(toSeconds(paused));
});

test('reload on Home restores, and break state survives navigation', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await startFromTerminal(page);
  await goHome(page);
  await page.waitForTimeout(1200);
  const before = await capsuleTime(page);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('focus-capsule')).toHaveCount(1, { timeout: 15000 });
  await page.waitForTimeout(700);
  const after = await capsuleTime(page);
  expect(toSeconds(after)).toBeLessThanOrEqual(toSeconds(before));
  expect(toSeconds(after)).toBeGreaterThanOrEqual(toSeconds(before) - 6);

  // Force the persisted contract to near-zero endAt, then let the real tick
  // transition focus → break (no store import, no extra timer).
  const shortened = await page.evaluate(() => {
    const raw = localStorage.getItem('focus-session');
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { state?: { endAt?: number; remainingSeconds?: number } };
    if (!parsed.state) return false;
    parsed.state.endAt = Date.now() + 1200;
    parsed.state.remainingSeconds = 2;
    localStorage.setItem('focus-session', JSON.stringify(parsed));
    return true;
  });
  expect(shortened).toBe(true);
  await page.reload();
  await prepareInteractiveApp(page);
  await page.waitForTimeout(2600);
  await expect(page.getByTestId('route-focus-status')).toContainText('休息', { timeout: 10000 });
  const breakLabel = await capsuleTime(page);
  await spa(page, '/calendar', /\/calendar/);
  await expect(page.getByTestId('route-focus-status')).toContainText('休息');
  await expect(page.getByTestId('focus-capsule')).toHaveCount(1);
  await page.screenshot({ path: `${screens}/05-break-calendar.png` });
  await info.attach('break', { body: Buffer.from(JSON.stringify({ breakLabel }), 'utf8'), contentType: 'application/json' });
});

test('ending on Home writes exactly one history record', async ({ page }, info) => {
  test.setTimeout(140000);
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  const before = await readHistory(page);
  await startFromTerminal(page);
  await goHome(page);
  await page.waitForTimeout(31_000);
  await page.getByTestId('route-focus-status').click();
  await page.getByTestId('focus-capsule-end').click();
  await page.waitForTimeout(1600);
  const after = await readHistory(page);
  expect(after).toBe(before + 1);
  await expect(page.getByTestId('focus-capsule')).toHaveCount(0);
  await page.screenshot({ path: `${screens}/06-home-ended.png` });
  await info.attach('history', { body: Buffer.from(JSON.stringify({ before, after }), 'utf8'), contentType: 'application/json' });
});

test('Home viewport matrix keeps the capsule and header controls inside the frame', async ({ browser }) => {
  for (const [width, height] of [[320, 700], [360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    try {
      await boot(page);
      await startFromTerminal(page);
      await goHome(page);
      await page.waitForTimeout(700);
      const collapsed = await page.evaluate(() => {
        const rect = (selector: string) => {
          const element = document.querySelector(selector);
          if (!element) return null;
          const box = element.getBoundingClientRect();
          return { x: +box.x.toFixed(1), w: +box.width.toFixed(1), right: +box.right.toFixed(1) };
        };
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          capsule: rect('[data-testid="focus-capsule"]'),
          theme: rect('.home-theme-toggle, .stb-right'),
          daily: rect('.capsule-status'),
          frame: rect('#app'),
        };
      });
      expect(collapsed.overflow, `${width} overflow`).toBe(0);
      expect(collapsed.capsule, `${width} capsule`).not.toBeNull();
      expect(collapsed.theme!.right, `${width} theme`).toBeLessThanOrEqual(width + 0.5);
      if (width === 320 || width === 390 || width === 1440) await page.screenshot({ path: `${screens}/07-home-${width}.png` });

      await page.getByTestId('route-focus-status').click();
      await page.waitForTimeout(800);
      const expanded = await page.evaluate(() => {
        const rect = (selector: string) => {
          const element = document.querySelector(selector)!;
          const box = element.getBoundingClientRect();
          return { x: +box.x.toFixed(1), y: +box.y.toFixed(1), w: +box.width.toFixed(1), right: +box.right.toFixed(1), bottom: +box.bottom.toFixed(1) };
        };
        const panel = rect('[data-testid="focus-capsule-panel"]');
        const daily = rect('.stb-utility');
        const dock = document.querySelector('.mobile-tab-bar')?.getBoundingClientRect();
        const overlap = Math.max(0, Math.min(panel.right, daily.right) - Math.max(panel.x, daily.x))
          * Math.max(0, Math.min(panel.bottom, daily.y + daily.bottom) - Math.max(panel.y, daily.y));
        return { panel, overlap: Math.round(overlap), dockClear: dock ? panel.bottom < dock.y : true };
      });
      expect(expanded.overlap, `${width} daily overlap`).toBe(0);
      expect(expanded.dockClear, `${width} dock`).toBe(true);
    } finally {
      await context.close();
    }
  }
});

test('cross-page morph recording', async ({ browser }) => {
  if (!existsSync(videos)) mkdirSync(videos, { recursive: true });
  const before = new Set(readdirSync(videos));
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    recordVideo: { dir: videos, size: { width: 390, height: 844 } },
  });
  const page = await context.newPage();
  try {
    await boot(page, '/tidewatch?shelf=focus');
    await startFromTerminal(page);
    await goHome(page);
    await page.waitForTimeout(1200);
    await page.getByTestId('route-focus-status').click();
    await page.waitForTimeout(1300);
    await page.getByTestId('focus-capsule-toggle').click();
    await page.waitForTimeout(900);
    await page.getByTestId('focus-capsule-toggle').click();
    await page.waitForTimeout(900);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
    await viaLauncher(page, 'Chat', /\/chat/);
    await page.waitForTimeout(900);
    await spa(page, '/calendar', /\/calendar/);
    await page.waitForTimeout(900);
    await goHome(page);
    await page.waitForTimeout(800);
    await page.getByTestId('route-focus-status').click();
    await page.waitForTimeout(900);
    await page.getByTestId('focus-capsule-end').click();
    await page.waitForTimeout(1200);
  } finally {
    await context.close();
  }
  const created = readdirSync(videos).filter(name => name.endsWith('.webm') && !before.has(name));
  expect(created.length).toBe(1);
  renameSync(resolve(videos, created[0]), resolve(videos, 'cross-page-demo.webm'));
});

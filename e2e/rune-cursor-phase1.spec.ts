import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const runtimeErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  runtimeErrors.length = 0;
  page.on('console', (message) => { if (message.type() === 'error') runtimeErrors.push(`console.error: ${message.text()}`); });
  page.on('pageerror', (error) => runtimeErrors.push(`pageerror: ${error.message}`));
  await page.addInitScript(() => {
    const nativeMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const result = nativeMatchMedia(query);
      const forced = query === '(pointer: fine)' ? true : query === '(hover: none)' ? false : undefined;
      if (forced === undefined) return result;
      return new Proxy(result, {
        get(target, property) {
          if (property === 'matches') return forced;
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
    window.addEventListener('unhandledrejection', (event) => {
      (window as typeof window & { __runeCursorUnhandled?: string[] }).__runeCursorUnhandled ??= [];
      (window as typeof window & { __runeCursorUnhandled?: string[] }).__runeCursorUnhandled!.push(String(event.reason));
    });
  });
});

test.afterEach(async ({ page }) => {
  const unhandled = await page.evaluate(() => (window as typeof window & { __runeCursorUnhandled?: string[] }).__runeCursorUnhandled ?? []);
  expect([...runtimeErrors, ...unhandled]).toEqual([]);
});

async function waitForShell(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/');
  await page.evaluate(() => {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule && rule.conditionText === '(pointer: fine)') rule.media.mediaText = 'all';
      }
    }
  });
  await page.locator('#pre-splash').waitFor({ state: 'detached' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
}

test.describe('Rune Cursor Phase 1', () => {
  test('uses scoped cursor semantics without changing native high-information cursors', async ({ page }) => {
    await waitForShell(page);
    await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-enabled', '');

    const probe = await page.evaluate(() => {
      const host = document.createElement('section');
      host.innerHTML = `
        <button id="cursor-button">button</button>
        <input id="cursor-input" value="text">
        <textarea id="cursor-textarea">text</textarea>
        <button id="cursor-disabled" disabled>disabled</button>
        <div id="cursor-grab" role="button" data-rune-cursor="native" style="cursor:grab">grab</div>
        <div id="cursor-wait" data-rune-cursor="wait">wait</div>`;
      document.body.append(host);
      return true;
    });
    expect(probe).toBe(true);

    await page.locator('#cursor-button').hover();
    await page.locator('#cursor-grab').hover();
    const cursors = await page.evaluate(() => Object.fromEntries(
      ['cursor-button', 'cursor-input', 'cursor-textarea', 'cursor-disabled', 'cursor-grab', 'cursor-wait']
        .map((id) => [id, getComputedStyle(document.getElementById(id)!).cursor]),
    ));
    expect(cursors['cursor-button']).toContain('rune-cursor-pointer');
    expect(cursors['cursor-input']).toBe('text');
    expect(cursors['cursor-textarea']).toBe('text');
    expect(cursors['cursor-disabled']).toBe('not-allowed');
    expect(cursors['cursor-grab']).toBe('grab');
    expect(cursors['cursor-wait']).toContain('rune-cursor-wait');
    expect(await page.evaluate(() => getComputedStyle(document.body).cursor)).toContain('rune-cursor-default');
  });

  test('uses a bounded non-interactive pool and cleans sparkle nodes', async ({ page }) => {
    await waitForShell(page);
    const trail = page.getByTestId('rune-cursor-trail');
    await expect(trail).toHaveAttribute('aria-hidden', 'true');
    await expect(trail.locator('[data-rune-sparkle]')).toHaveCount(10);
    expect(await trail.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');

    for (let index = 0; index < 16; index += 1) {
      await page.mouse.move(80 + index * 24, 120 + (index % 2) * 20);
      await page.waitForTimeout(45);
    }
    expect(await trail.locator('[data-active="true"]').count()).toBeLessThanOrEqual(10);
    await page.waitForTimeout(520);
    await expect(trail.locator('[data-active="true"]')).toHaveCount(0);

    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    }));
    expect(overflow.x).toBeLessThanOrEqual(0);
    expect(overflow.y).toBeLessThanOrEqual(0);
  });

  test('does not mount the trail for reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await waitForShell(page);
    await expect(page.getByTestId('rune-cursor-trail')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).cursor)).toContain('rune-cursor-default');
  });

  test('does not enable a fake cursor in a touch context', async ({ browser }) => {
    const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
    const touchPage = await context.newPage();
    try {
      await unlockWithDefaults(touchPage);
      await touchPage.goto('/');
      await touchPage.locator('#pre-splash').waitFor({ state: 'detached' });
      await expect(touchPage.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled', '');
      await expect(touchPage.getByTestId('rune-cursor-trail')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

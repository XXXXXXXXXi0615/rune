import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page, width = 1440, theme: 'light' | 'dark' = 'dark') {
  const errors = collectErrors(page);
  await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: ': identity motion acceptance\n\n',
  }));
  await page.addInitScript((value) => {
    const raw = localStorage.getItem('lunartide_data');
    if (!raw) return;
    const persisted = JSON.parse(raw);
    persisted.state = {
      ...persisted.state,
      theme: value,
      userName: '島鄉',
      profile: { displayName: '島鄉', avatarInitial: '島', avatarColor: 'user', status: '', signature: '', bio: '' },
      partner: { id: 'agent-default', name: 'agent', displayName: '智能體', avatarInitial: '智', avatarColor: 'char', status: '', bio: '', personalityNote: '', signature: '' },
    };
    localStorage.setItem('lunartide_data', JSON.stringify(persisted));
  }, theme);
  await page.goto('http://127.0.0.1:5173/');
  await prepareInteractiveApp(page);
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.locator('.home-theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
  return errors;
}

function expectClean(errors: ReturnType<typeof collectErrors>) {
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors.filter(text => !/ERR_|Could not connect|Importing a module script failed/.test(text))).toEqual([]);
}

test.describe('Rune Identity Motion Phase 1B', () => {
  test('opening and reverse close use the single delayed-unmount lifecycle', async ({ page }) => {
    const errors = await boot(page);
    await page.getByTestId('user-avatar').evaluate((button: HTMLButtonElement) => {
      (window as typeof window & { __uidMotionStarted?: number }).__uidMotionStarted = performance.now();
      button.click();
    });
    const panel = page.locator('.uid-panel');
    await expect(panel).toHaveAttribute('data-motion-phase', 'opening');
    await expect(panel).toHaveCSS('animation-duration', '0.44s');
    await expect(panel).toHaveAttribute('data-motion-phase', 'open');
    const openElapsed = await page.evaluate(() => performance.now() - ((window as typeof window & { __uidMotionStarted?: number }).__uidMotionStarted ?? 0));
    expect(openElapsed).toBeGreaterThanOrEqual(380);
    // Attribute polling adds scheduler latency; the authored duration above is
    // the strict contract while this guards against a stuck lifecycle.
    expect(openElapsed).toBeLessThan(1000);

    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await expect(panel).toHaveAttribute('data-motion-phase', 'closing');
    await expect(panel).toHaveCSS('transition-duration', '0.32s, 0.32s');
    await expect(panel).toHaveAttribute('inert', '');
    const closeStarted = Date.now();
    await expect(panel).toHaveCount(0);
    const closeElapsed = Date.now() - closeStarted;
    expect(closeElapsed).toBeGreaterThanOrEqual(250);
    expect(closeElapsed).toBeLessThan(1000);
    await expect(page.getByTestId('user-avatar')).toBeFocused();
    expectClean(errors);
  });

  test('opening interruption and repeated close requests complete once', async ({ page }) => {
    const errors = await boot(page);
    await page.getByTestId('agent-avatar-button').click();
    const panel = page.locator('.uid-panel');
    await expect(panel).toHaveAttribute('data-motion-phase', 'opening');
    await page.getByTestId('agent-avatar-button').dispatchEvent('click');
    await expect(page.locator('.uid-panel')).toHaveCount(1);
    await page.evaluate(() => {
      for (let index = 0; index < 4; index += 1) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }
    });
    await expect(panel).toHaveAttribute('data-motion-phase', 'closing');
    await expect(page.locator('.uid-panel')).toHaveCount(1);
    await expect(panel).toHaveCount(0);
    await expect(page.getByTestId('agent-avatar-button')).toBeFocused();
    expectClean(errors);
  });

  test('fallback unmount completes when transitionend is unavailable', async ({ page }) => {
    const errors = await boot(page);
    await page.getByTestId('user-avatar').click();
    const panel = page.locator('.uid-panel');
    await expect(panel).toHaveAttribute('data-motion-phase', 'open');
    await page.addStyleTag({ content: '.uid-panel { transition: none !important; }' });
    await page.keyboard.press('Escape');
    await expect(panel).toHaveAttribute('data-motion-phase', 'closing');
    await expect(panel).toHaveCount(0, { timeout: 1200 });
    await expect(page.getByTestId('user-avatar')).toBeFocused();
    expectClean(errors);
  });

  test('successful save uses the shared closing lifecycle', async ({ page }) => {
    const errors = await boot(page);
    await page.getByTestId('user-avatar').click();
    const panel = page.locator('.uid-panel');
    await expect(panel).toHaveAttribute('data-motion-phase', 'open');
    await page.locator('#uid-pane-user input[type="text"]').fill('島鄉 Phase 1B');
    await page.locator('#uid-pane-user button[type="submit"]').click();
    await expect(panel).toHaveAttribute('data-motion-phase', 'closing', { timeout: 1500 });
    await expect(panel).toHaveCount(0);
    await page.getByTestId('user-avatar').click();
    await expect(page.locator('#uid-pane-user input[type="text"]')).toHaveValue('島鄉 Phase 1B');
    expectClean(errors);
  });

  test('decorative card is inert and the editable form never enters the 3D transform tree', async ({ page }) => {
    const errors = await boot(page);
    await page.getByTestId('user-avatar').click();
    const card = page.getByTestId('identity-motion-card');
    await expect(card).toHaveAttribute('aria-hidden', 'true');
    await expect(card).toHaveAttribute('inert', '');
    await expect(card).toHaveCSS('pointer-events', 'none');
    await expect(card.locator('input, textarea, button, a')).toHaveCount(0);
    await expect(page.locator('.uid-form')).toHaveCount(2);
    const formStyles = await page.locator('.uid-form').first().evaluate(node => {
      const style = getComputedStyle(node);
      return { transform: style.transform, transformStyle: style.transformStyle, filter: style.filter };
    });
    expect(formStyles.transform).toBe('none');
    expect(formStyles.transformStyle).toBe('flat');
    expect(formStyles.filter).toBe('none');
    expectClean(errors);
  });

  test('dirty guard wins before closing and tab switching does not replay opening', async ({ page }) => {
    const errors = await boot(page, 390);
    await page.getByTestId('user-avatar').click();
    const panel = page.locator('.uid-panel');
    await expect(panel).toHaveAttribute('data-motion-phase', 'open');
    await page.locator('#uid-pane-user input[type="text"]').fill('USER-DRAFT');
    await page.getByTestId('identity-tab-agent').click();
    await expect(panel).toHaveAttribute('data-motion-phase', 'open');
    await page.locator('#uid-pane-agent input[type="text"]').fill('AGENT-DRAFT');
    await page.getByTestId('identity-tab-user').click();
    await expect(page.locator('#uid-pane-user input[type="text"]')).toHaveValue('USER-DRAFT');
    await page.getByRole('button', { name: '關閉' }).click();
    await expect(panel).toHaveAttribute('data-motion-phase', 'open');
    await expect(page.getByRole('alertdialog', { name: '未儲存的修改' })).toBeVisible();
    await page.getByRole('button', { name: '繼續編輯' }).click();
    await expect(page.locator('#uid-pane-agent input[type="text"]')).toHaveValue('AGENT-DRAFT');
    expectClean(errors);
  });

  test('reduced motion removes 3D choreography and closes without a full wait', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = await boot(page, 390);
    await page.getByTestId('user-avatar').click();
    const panel = page.locator('.uid-panel');
    await expect(panel).toHaveAttribute('data-motion-phase', 'open', { timeout: 300 });
    const card = page.getByTestId('identity-motion-card');
    const motion = await card.evaluate(node => {
      const style = getComputedStyle(node);
      return { transform: style.transform, duration: style.transitionDuration, animation: style.animationName };
    });
    expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(motion.transform);
    expect(motion.duration).toBe('0.001s');
    expect(motion.animation).toBe('none');
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0, { timeout: 300 });
    expectClean(errors);
    await context.close();
  });

  for (const width of [360, 390, 430] as const) {
    test(`${width}px compact choreography stays clear of tabs, fields and footer`, async ({ page }) => {
      const errors = await boot(page, width, 'dark');
      await page.getByTestId('agent-avatar-button').click();
      const panel = page.locator('.uid-panel');
      await expect(panel).toHaveAttribute('data-motion-phase', 'open');
      const geometry = await page.evaluate(() => {
        const rect = (selector: string) => {
          const box = document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
        };
        return {
          viewport: { width: innerWidth, height: innerHeight },
          overflow: document.documentElement.scrollWidth - innerWidth,
          panel: rect('.uid-panel'), card: rect('.uid-motion-card'), tabs: rect('.uid-tabs'),
          input: rect('#uid-pane-agent input[type="text"]'), footer: rect('#uid-pane-agent .uid-footer'),
        };
      });
      expect(geometry.overflow).toBeLessThanOrEqual(0);
      expect(geometry.panel.height).toBeLessThanOrEqual(geometry.viewport.height * 0.8 + 2);
      expect(geometry.card.width).toBeLessThanOrEqual(104);
      expect(geometry.card.top).toBeGreaterThanOrEqual(geometry.tabs.bottom);
      expect(geometry.card.bottom).toBeLessThanOrEqual(geometry.input.top);
      expect(geometry.card.bottom).toBeLessThanOrEqual(geometry.footer.top);

      await page.locator('#uid-pane-agent textarea').focus();
      await page.setViewportSize({ width, height: 620 });
      await expect(panel).toHaveAttribute('data-motion-phase', 'open');
      await expect(page.getByTestId('identity-motion-card')).toHaveCount(1);
      expectClean(errors);
    });
  }

  for (const theme of ['light', 'dark'] as const) {
    test(`desktop ${theme} visual evidence and WebKit-safe compositing`, async ({ page }, testInfo) => {
      const errors = await boot(page, 1440, theme);
      await page.getByTestId('user-avatar').click();
      const panel = page.locator('.uid-panel');
      await expect(panel).toHaveAttribute('data-motion-phase', 'open');
      const card = page.getByTestId('identity-motion-card');
      const styles = await card.evaluate(node => {
        const style = getComputedStyle(node);
        return { preserve3d: style.transformStyle, pointer: style.pointerEvents };
      });
      expect(styles.preserve3d).toBe('preserve-3d');
      expect(styles.pointer).toBe('none');
      await page.screenshot({ path: `docs/reports/evidence/rune-identity-motion-phase1b/${testInfo.project.name}-desktop-${theme}.png` });
      expectClean(errors);
    });

    test(`mobile ${theme} visual evidence`, async ({ page }, testInfo) => {
      const errors = await boot(page, 390, theme);
      await page.getByTestId('agent-avatar-button').click();
      await expect(page.locator('.uid-panel')).toHaveAttribute('data-motion-phase', 'open');
      await page.screenshot({ path: `docs/reports/evidence/rune-identity-motion-phase1b/${testInfo.project.name}-mobile-${theme}.png` });
      expectClean(errors);
    });
  }
});

import { expect, test, type Page } from '@playwright/test';

async function unlock(page: Page) {
  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', event => console.error('unhandledrejection', String(event.reason)));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    if (!sessionStorage.getItem('rune-orb-phase1-seeded')) {
      localStorage.removeItem('lunartide-rune-orb-position-v1');
      sessionStorage.setItem('rune-orb-phase1-seeded', 'true');
    }
  });
}

async function ready(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await unlock(page);
  await page.goto('/');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror:${error.message}`));
  return errors;
}

test('Rune Orb visual metrics, states, tooltip, drag and snap close cleanly', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  const orb = page.locator('.rune-orb');
  const host = page.getByTestId('rune-orb-host');
  await expect(orb).toBeVisible();
  const visualBead = page.locator('.rune-orb__bead');
  await expect(orb).toHaveCSS('width', '46px');
  await expect(visualBead).toHaveCSS('width', '40px');
  await page.screenshot({ path: 'test-results/rune-orb-phase1-after-light-closed.png', fullPage: true });

  await orb.hover();
  await page.screenshot({ path: 'test-results/rune-orb-phase1-after-light-hover.png', fullPage: true });
  await orb.focus();
  await page.screenshot({ path: 'test-results/rune-orb-phase1-after-light-focus.png', fullPage: true });
  await page.keyboard.press('Enter');
  await page.screenshot({ path: 'test-results/rune-orb-phase1-after-light-expanded.png', fullPage: true });
  await page.mouse.move(720, 100);
  await page.waitForTimeout(200);

  const metrics = await page.evaluate(() => {
    const orb = document.querySelector<HTMLElement>('.rune-orb')!;
    const visualOrb = document.querySelector<HTMLElement>('.rune-orb__bead')!;
    const host = document.querySelector<HTMLElement>('.rune-orb-host')!;
    const actions = document.querySelector<HTMLElement>('.rune-orb-actions')!;
    const child = document.querySelector<HTMLElement>('.rune-utility-action')!;
    const bead = document.querySelector<HTMLElement>('.rune-utility-action__hit')!;
    const icon = document.querySelector<SVGElement>('.rune-utility-action svg')!;
    const orbRect = orb.getBoundingClientRect();
    const visualOrbRect = visualOrb.getBoundingClientRect();
    const actionRects = Array.from(document.querySelectorAll<HTMLElement>('.rune-utility-action')).map(node => node.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    const beadRects = Array.from(document.querySelectorAll<HTMLElement>('.rune-utility-action__hit')).map(node => node.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    const style = getComputedStyle(orb);
    const actionStyle = getComputedStyle(actions);
    return {
      orbHit: { width: orbRect.width, height: orbRect.height },
      orbVisual: { width: visualOrbRect.width, height: visualOrbRect.height },
      host: host.getBoundingClientRect().toJSON(),
      childHit: child.getBoundingClientRect().toJSON(),
      childBead: bead.getBoundingClientRect().toJSON(),
      icon: icon.getBoundingClientRect().toJSON(),
      visualGap: Math.round((beadRects[1].top - beadRects[0].bottom) * 100) / 100,
      mainToChildGap: Math.round((visualOrbRect.top - beadRects.at(-1)!.bottom) * 100) / 100,
      expandedTotalHeight: Math.round((visualOrbRect.bottom - actionRects[0].top) * 100) / 100,
      safeMargins: { left: visualOrbRect.left, right: innerWidth - visualOrbRect.right },
      border: `${getComputedStyle(visualOrb).borderWidth} ${getComputedStyle(visualOrb).borderStyle} ${getComputedStyle(visualOrb).borderColor}`,
      shadow: getComputedStyle(visualOrb).boxShadow,
      backdropFilter: getComputedStyle(visualOrb).backdropFilter || getComputedStyle(visualOrb).webkitBackdropFilter,
      orbTransitions: `${style.transitionDuration} / ${style.transitionProperty}`,
      childAnimation: `${getComputedStyle(bead).animationDuration} / ${getComputedStyle(bead).animationName}`,
      actionGap: actionStyle.gap,
    };
  });
  console.log(`RUNE_ORB_AUDIT=${JSON.stringify(metrics)}`);
  expect(metrics.orbVisual).toEqual({ width: 40, height: 40 });
  expect(metrics.orbHit).toEqual({ width: 46, height: 46 });
  expect(metrics.childBead.width).toBe(32);
  expect(metrics.childHit.width).toBe(44);
  expect(metrics.visualGap).toBeGreaterThanOrEqual(6);
  expect(metrics.visualGap).toBeLessThanOrEqual(10);
  expect(metrics.mainToChildGap).toBeGreaterThanOrEqual(8);
  expect(metrics.mainToChildGap).toBeLessThanOrEqual(10);

  const firstAction = page.getByRole('menuitem').first();
  await firstAction.hover();
  await page.waitForTimeout(320);
  const tooltip = firstAction.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  const tooltipBox = await tooltip.boundingBox();
  expect(tooltipBox!.x).toBeGreaterThanOrEqual(0);
  expect(tooltipBox!.x + tooltipBox!.width).toBeLessThanOrEqual(1440);

  await page.keyboard.press('Escape');
  await orb.hover();
  await page.mouse.down();
  await page.mouse.move(70, 350, { steps: 10 });
  await expect(host).toHaveClass(/is-dragging/);
  await expect(host).toHaveAttribute('data-edge-hint', 'left');
  await page.screenshot({ path: 'test-results/rune-orb-phase1-after-dragging.png', fullPage: true });
  await page.mouse.up();
  // Chromium may release pointer capture while taking a screenshot with the
  // mouse held down. Re-run the snap gesture without a screenshot in flight.
  await page.reload();
  await orb.hover();
  await page.mouse.down();
  await page.mouse.move(70, 350, { steps: 10 });
  await page.mouse.up();
  await expect(host).toHaveAttribute('data-edge', 'left');
  await page.screenshot({ path: 'test-results/rune-orb-phase1-after-left-snap.png', fullPage: true });
  await orb.hover();
  await page.mouse.down();
  await page.mouse.move(1370, 350, { steps: 10 });
  await page.mouse.up();
  await expect(host).toHaveAttribute('data-edge', 'right');
  await page.screenshot({ path: 'test-results/rune-orb-phase1-after-right-snap.png', fullPage: true });
  await page.reload();
  await expect(host).toHaveAttribute('data-edge', 'right');

  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.screenshot({ path: 'test-results/rune-orb-phase1-after-dark-closed.png', fullPage: true });
  await orb.click();
  await page.screenshot({ path: 'test-results/rune-orb-phase1-after-dark-expanded.png', fullPage: true });
  expect(errors).toEqual([]);
});

test('390px uses the shared registry in the Rune utility sheet', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 390, 844);
  await page.getByRole('button', { name: '開啟 Rune 快捷工具' }).click();
  await expect(page.getByRole('dialog', { name: 'Rune 快捷工具' })).toBeVisible();
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  await expect(page.getByRole('menuitem')).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/rune-orb-phase1-after-mobile-sheet.png', fullPage: true });
  expect(errors).toEqual([]);
});

test('reduced motion removes translate and scale', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  const orb = page.locator('.rune-orb');
  await orb.click();
  const animationName = await page.locator('.rune-utility-action__hit').first().evaluate(node => getComputedStyle(node).animationName);
  expect(animationName).toBe('rune-utility-fade');
  expect(await orb.evaluate(node => getComputedStyle(node).transform)).toBe('none');
});

test('Home, Chat and Calendar keep Rune Orb clear of CLAWD and Dock on both edges', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  for (const route of ['/', '/chat', '/calendar']) {
    for (const edge of ['left', 'right'] as const) {
      await page.evaluate((value) => localStorage.setItem('lunartide-rune-orb-position-v1', JSON.stringify({ edge: value, normalizedY: .62 })), edge);
      await page.goto(route);
      await page.waitForSelector('#pre-splash', { state: 'detached' });
      await expect(page.getByTestId('rune-orb-host')).toBeVisible();
      const overlaps = await page.evaluate(() => {
        const orb = document.querySelector('.rune-orb__bead')!.getBoundingClientRect();
        const selectors = ['.companion-pet', '.mobile-tab-bar'];
        return selectors.map(selector => {
          const target = document.querySelector<HTMLElement>(selector);
          if (!target || getComputedStyle(target).visibility === 'hidden') return { selector, overlap: false };
          const rect = target.getBoundingClientRect();
          const overlap = rect.width > 0 && rect.height > 0 && orb.right > rect.left && orb.left < rect.right && orb.bottom > rect.top && orb.top < rect.bottom;
          return { selector, overlap };
        });
      });
      expect(overlaps, `${route} ${edge}`).toEqual([
        { selector: '.companion-pet', overlap: false },
        { selector: '.mobile-tab-bar', overlap: false },
      ]);
    }
  }
  expect(errors).toEqual([]);
});

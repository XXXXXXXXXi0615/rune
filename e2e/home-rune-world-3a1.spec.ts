import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

test.beforeEach(async ({ page }) => {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as any).__worldErrors = [];
    window.addEventListener('unhandledrejection', (e) => (window as any).__worldErrors.push(String(e.reason)));
  });
});

async function boot(page: Page, width = 390, hour = 11, theme = 'light') {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.clock.install({ time: new Date(2026, 8, 8, hour, 5, 28) });
  await page.goto('/'); await prepareInteractiveApp(page);
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
}

async function collisions(page: Page) {
  return page.evaluate(() => {
    const pet = document.querySelector('.companion-pet')!.getBoundingClientRect();
    const hits = (r: DOMRect) => pet.left < r.right && pet.right > r.left && pet.top < r.bottom && pet.bottom > r.top;
    return [...document.querySelectorAll('.rune-world-hotspot,.rune-world-hotspot__label,[data-testid="moon-glass-clock"],.mobile-tab-bar,.mobile-tab-bar__chat-orb')]
      .filter((el) => hits(el.getBoundingClientRect())).map((el) => el.className);
  });
}

for (const [width, theme, hour] of [[390,'light',11],[390,'light',22],[390,'dark',11],[390,'dark',22],[430,'light',11],[430,'dark',22],[1440,'light',11],[1440,'dark',22]] as const) {
  test(`${width} ${theme} ${hour} composition`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await boot(page, width, hour, theme);
    await expect(page.locator('.companion-pet')).toBeVisible();
    await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-world-daypart', hour === 11 ? 'day' : 'night');
    const clock = await page.getByTestId('moon-glass-clock').boundingBox();
    expect(clock!.width).toBeGreaterThanOrEqual(320); expect(clock!.width).toBeLessThanOrEqual(430);
    expect(clock!.height).toBeGreaterThan(140);
    await expect.poll(() => collisions(page)).toEqual([]);
    await page.screenshot({ path: `e2e/screenshots/world-3a1-${width}-${theme}-${hour}-${info.project.name}.png` });
    await page.locator('.app-main').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => collisions(page)).toEqual([]);
    expect(await page.evaluate(() => {
      const main = document.querySelector('.app-main')!;
      const map = document.querySelector('.rune-pixel-world__viewport')!.getBoundingClientRect();
      const orb = document.querySelector('.mobile-tab-bar__chat-orb')!.getBoundingClientRect();
      return { overflow: document.documentElement.scrollWidth - innerWidth, clear: map.bottom < orb.top,
        nested: [...main.querySelectorAll('*')].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1).length };
    })).toEqual({ overflow: 0, clear: true, nested: 0 });
    await page.screenshot({ path: `e2e/screenshots/world-3a1-${width}-${theme}-${hour}-bottom-${info.project.name}.png` });
    expect(errors).toEqual([]); expect(await page.evaluate(() => (window as any).__worldErrors)).toEqual([]);
  });
}

test('single label, keyboard navigation, six destinations and relocation', async ({ page }, info) => {
  await boot(page);
  const spots = page.locator('.rune-world-hotspot'); await expect(spots).toHaveCount(6);
  const layout = await spots.evaluateAll((nodes) => nodes.map((el) => ({
    x: Number((el as HTMLElement).style.getPropertyValue('--hotspot-x')),
    y: Number((el as HTMLElement).style.getPropertyValue('--hotspot-y')),
    marker: el.querySelector('.rune-world-hotspot__core')!.getBoundingClientRect().width,
  })));
  expect(layout.map(({ x, y }) => [x, y])).toEqual([[.2,.145],[.62,.185],[.82,.365],[.18,.385],[.18,.69],[.84,.705]]);
  expect(layout.every(({ marker }) => marker >= 10 && marker <= 14)).toBe(true);
  await expect(page.locator('.rune-world-hotspot__label')).toHaveCount(0);
  await page.getByTestId('moon-glass-clock').locator('[data-pillar]').first().focus();
  for (let i = 0; i < 20 && !(await spots.first().evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(spots.first()).toBeFocused();
  await expect(page.locator('.rune-world-hotspot__label')).toHaveCount(1);
  await spots.nth(1).hover();
  await expect(page.locator('.rune-world-hotspot__label')).toHaveCount(1);
  await page.screenshot({ path: `e2e/screenshots/world-3a1-active-${info.project.name}.png` });
  await page.keyboard.press('Enter'); await expect(page).toHaveURL(/\/tidewatch$/);
  for (const [id, route] of [['stash','stash'],['moonlex','moonlex'],['chat','chat'],['music','music'],['calendar','calendar']]) {
    await page.goto('/'); await prepareInteractiveApp(page);
    const spot = page.locator(`.rune-world-hotspot[data-module-id="${id}"]`);
    const box = await spot.boundingBox(); expect(box!.width).toBeGreaterThanOrEqual(44);
    if (id === 'stash') { await spot.focus(); await page.keyboard.press('Space'); } else await spot.click();
    await expect(page).toHaveURL(new RegExp(`/${route}$`));
  }
  await page.goto('/'); await prepareInteractiveApp(page);
  const pet = page.locator('.companion-pet'); const before = await pet.boundingBox();
  const target = await spots.first().boundingBox();
  await page.mouse.move(before!.x + 20, before!.y + 20); await page.mouse.down();
  await page.mouse.move(target!.x + 20, target!.y + 20, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => collisions(page)).toEqual([]);
  await page.screenshot({ path: `e2e/screenshots/world-3a1-relocated-${info.project.name}.png` });
});

test('direct full clock uses canonical boundaries', async ({ page }) => {
  await boot(page, 430, 0);
  for (const hour of [0, 6, 12, 18, 23]) {
    await page.clock.setSystemTime(new Date(2026, 8, 8, hour, 5, 28));
    await page.clock.runFor(1000);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('.fdc-time-hm')).toHaveText(`${String(hour).padStart(2,'0')}:05`);
    await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-world-daypart', ({ 0: 'night', 6: 'dawn', 12: 'day', 18: 'dusk', 23: 'night' } as Record<number,string>)[hour]);
    await expect(page.getByTestId('flow-day-digital-clock')).not.toContainText(/上午|下午|AM|PM|24:/);
  }
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
  await expect(page.locator('.fdc-time-hm')).toHaveText('23:05');
  await expect(page.getByTestId('world-time')).toHaveCount(0);
});

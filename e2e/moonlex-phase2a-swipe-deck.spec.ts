import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

const EVIDENCE = 'e2e/screenshots';

async function boot(page: Page, width: number, height: number) {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (r) => { const u = r.request().url(); if (u.includes('fonts.g')) return r.abort(); return r.continue(); });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width, height });
  await page.goto('/moonlex', { waitUntil: 'commit' });
  await page.evaluate(() => localStorage.removeItem('lunartide-moonlex-v1'));
  await page.reload({ waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  // Open the first card of the default library deck.
  await page.locator('.moonlex-overview-hitbox').first().click();
  await expect(page.locator('.moonlex-active-card')).toBeVisible();
  await page.waitForTimeout(350);
  return errors;
}

const term = (page: Page) => page.locator('.moonlex-active-term strong');

async function swipe(page: Page, dx: number, slow = false) {
  const box = await page.locator('.moonlex-deck-stage').boundingBox();
  const cx = box!.x + box!.width / 2;
  const cy = box!.y + box!.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  const steps = Math.max(6, Math.round(Math.abs(dx) / 24));
  for (let s = 1; s <= steps; s++) {
    await page.mouse.move(cx + (dx * s) / steps, cy);
    if (slow) await page.waitForTimeout(22);
  }
  await page.mouse.up();
}

test.describe('MOONLEX PHASE 2A — Swipeable Deck Foundation', () => {
  test('drag left commits next; drag right returns previous', async ({ page }) => {
    await boot(page, 390, 844);
    const firstTerm = await term(page).textContent();
    await expect(page.locator('[data-testid="moonlex-deck-fan-1"]')).toBeVisible();
    await expect(page.locator('[data-testid="moonlex-deck-fan--1"]')).toHaveCount(0);
    await swipe(page, -220);
    await expect(term(page)).not.toHaveText(firstTerm!);
    const secondTerm = await term(page).textContent();
    await expect(page.locator('[data-testid="moonlex-deck-fan--1"]')).toBeVisible();
    await swipe(page, 220);
    await expect(term(page)).toHaveText(firstTerm!);
    expect(secondTerm).not.toBe(firstTerm);
  });

  test('insufficient drag springs back without navigation', async ({ page }) => {
    await boot(page, 390, 844);
    const before = await term(page).textContent();
    await swipe(page, -40, true);
    await page.waitForTimeout(500);
    expect(await term(page).textContent()).toBe(before);
  });

  test('fast swipe commits with short distance', async ({ page }) => {
    await boot(page, 430, 932);
    const before = await term(page).textContent();
    await swipe(page, -90);
    await expect(term(page)).not.toHaveText(before!);
  });

  test('buttons keep working on the same seam', async ({ page }) => {
    await boot(page, 430, 932);
    const first = await term(page).textContent();
    await page.getByRole('button', { name: '下一個' }).click();
    await expect(term(page)).not.toHaveText(first!);
    await page.getByRole('button', { name: '上一個' }).click();
    await expect(term(page)).toHaveText(first!);
  });

  test('favorite click does not drag the card', async ({ page }) => {
    const errors = await boot(page, 360, 800);
    const before = await term(page).textContent();
    await page.locator('.moonlex-active-card header button').click();
    expect(await term(page).textContent()).toBe(before);
    expect(errors).toEqual([]);
  });

  test('keyboard ArrowLeft/ArrowRight navigates', async ({ page }) => {
    await boot(page, 360, 800);
    const first = await term(page).textContent();
    await page.locator('.moonlex-active-card').press('ArrowRight');
    await expect(term(page)).not.toHaveText(first!);
    await page.locator('.moonlex-active-card').press('ArrowLeft');
    await expect(term(page)).toHaveText(first!);
  });

  test('zero data write during pure browsing', async ({ page }) => {
    await boot(page, 390, 844);
    const snapshot = () => page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('lunartide-moonlex-v1')!).state;
      return {
        entries: state.entries.map((e: { id: string; favorite: boolean; mastery: string; difficulty: number }) => ({ id: e.id, favorite: e.favorite, mastery: e.mastery, difficulty: e.difficulty })),
        practice: state.practiceRecords.length,
      };
    });
    const before = await snapshot();
    await swipe(page, -220);
    await swipe(page, 220);
    const after = await snapshot();
    expect(after).toEqual(before);
  });

  test('reduced motion: swipe still commits', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = await boot(page, 430, 932);
    const before = await term(page).textContent();
    await swipe(page, -240);
    await expect(term(page)).not.toHaveText(before!);
    expect(errors).toEqual([]);
  });

  test('responsive: no horizontal overflow, peek bounds, deck stage clips', async ({ page }) => {
    for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]]) {
      await boot(page, width, height);
      const geo = await page.evaluate(() => {
        const stage = document.querySelector<HTMLElement>('.moonlex-deck-stage')!.getBoundingClientRect();
        const card = document.querySelector<HTMLElement>('.moonlex-active-card')!.getBoundingClientRect();
        return {
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          mainOverflow: document.querySelector('.app-main')!.scrollWidth - document.querySelector('.app-main')!.clientWidth,
          stageW: Math.round(stage.width), cardW: Math.round(card.width),
          next: Boolean(document.querySelector('[data-testid="moonlex-deck-fan-1"]')),
          prev: Boolean(document.querySelector('[data-testid="moonlex-deck-fan--1"]')),
        };
      });
      expect(geo.docOverflow, `${width} doc`).toBe(0);
      expect(geo.mainOverflow, `${width} main`).toBeLessThanOrEqual(0);
      expect(geo.cardW).toBeLessThanOrEqual(geo.stageW);
      expect(geo.next).toBe(true);
      expect(geo.prev).toBe(false);
      await page.screenshot({ path: `${EVIDENCE}/moonlex-2a-deck-${width}.png`, fullPage: false });
    }
  });
});

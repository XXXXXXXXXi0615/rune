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
  await page.locator('.moonlex-overview-hitbox').first().click();
  await expect(page.locator('.moonlex-active-card')).toBeVisible();
  await page.waitForTimeout(450);
  return errors;
}

const term = (page: Page) => page.locator('.moonlex-active-term strong');

const fanSnapshot = (page: Page) => page.evaluate(() => {
  const stage = document.querySelector<HTMLElement>('.moonlex-deck-stage')!.getBoundingClientRect();
  const centre = document.querySelector<HTMLElement>('.moonlex-active-card')!.getBoundingClientRect();
  const cx = stage.x + stage.width / 2;
  const cards = Array.from(document.querySelectorAll<HTMLElement>('.moonlex-deck-fan-card'));
  return {
    mounted: document.querySelectorAll('[data-fan-offset]').length,
    activeScale: getComputedStyle(document.querySelector<HTMLElement>('.moonlex-active-card')!).transform,
    activeZ: getComputedStyle(document.querySelector<HTMLElement>('.moonlex-active-card')!).zIndex,
    fan: cards.map((card) => {
      const rect = card.getBoundingClientRect();
      const style = getComputedStyle(card);
      return {
        offset: card.getAttribute('data-fan-offset'),
        dx: Math.round(rect.x + rect.width / 2 - cx),
        y: Math.round(rect.y - centre.y),
        opacity: Number(style.opacity),
        z: style.zIndex,
        transform: style.transform,
        width: Math.round(rect.width),
      };
    }).sort((a, b) => Number(a.offset) - Number(b.offset)),
  };
});

test.describe('MOONLEX PHASE 2B — Fanned / Tarot deck presentation', () => {
  test('resting fan geometry, depth and mounted window', async ({ page }) => {
    await boot(page, 390, 844);
    const fan = await fanSnapshot(page);
    expect(fan.mounted, 'presentation window ≤ 5').toBeLessThanOrEqual(5);
    // First card of the deck: no previous neighbours.
    const offsets = fan.fan.map((card) => Number(card.offset));
    expect(offsets).not.toContain(-1);
    expect(offsets).toContain(1);
    const next1 = fan.fan.find((card) => card.offset === '1')!;
    expect(next1.dx).toBeGreaterThan(0);
    expect(next1.y).toBeGreaterThan(8);
    expect(next1.opacity).toBeLessThan(0.95);
    expect(Number(next1.z)).toBeLessThan(Number(fan.activeZ));
    if (fan.fan.some((card) => card.offset === '2')) {
      const next2 = fan.fan.find((card) => card.offset === '2')!;
      expect(next2.dx).toBeGreaterThan(next1.dx);
      expect(next2.opacity).toBeLessThanOrEqual(next1.opacity);
    }
    await page.screenshot({ path: `${EVIDENCE}/moonlex-2b-fan-390.png`, fullPage: false });
  });

  test('drag interpolates the whole fan continuously', async ({ page }) => {
    await boot(page, 390, 844);
    const before = await fanSnapshot(page);
    const box = await page.locator('.moonlex-deck-stage').boundingBox();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 60, cy);
    await page.mouse.move(cx - 120, cy);
    await page.waitForTimeout(120);
    const during = await fanSnapshot(page);
    await page.mouse.up();
    // active follows the pointer; the next card moves toward the centre.
    const beforeNext = before.fan.find((card) => card.offset === '1')!;
    const duringNext = during.fan.find((card) => card.offset === '1')!;
    expect(duringNext.dx).toBeLessThan(beforeNext.dx);
    const restActiveX = await page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>('.moonlex-deck-stage')!.getBoundingClientRect();
      const card = document.querySelector<HTMLElement>('.moonlex-active-card')!.getBoundingClientRect();
      return card.x - stage.x;
    });
    expect(duringNext.dx).toBeLessThan(beforeNext.dx);
    expect(Math.abs(duringNext.dx - beforeNext.dx)).toBeGreaterThan(6);
    expect(restActiveX).toBeGreaterThanOrEqual(0);
    await page.waitForTimeout(700);
    const after = await fanSnapshot(page);
    const afterNext = after.fan.find((card) => card.offset === '1')!;
    expect(afterNext.dx).toBeGreaterThan(duringNext.dx);
    expect(Math.abs(afterNext.dx - beforeNext.dx)).toBeLessThan(12);
  });

  test('insufficient drag springs the whole fan back', async ({ page }) => {
    await boot(page, 390, 844);
    const before = await fanSnapshot(page);
    const box = await page.locator('.moonlex-deck-stage').boundingBox();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let s = 1; s <= 6; s++) { await page.mouse.move(cx - 7 * s, cy); await page.waitForTimeout(24); }
    await page.mouse.up();
    await page.waitForTimeout(700);
    const after = await fanSnapshot(page);
    const beforeNext = before.fan.find((card) => card.offset === '1')!;
    const afterNext = after.fan.find((card) => card.offset === '1')!;
    expect(Math.abs(afterNext.dx - beforeNext.dx)).toBeLessThan(12);
    expect(await term(page).textContent()).toBeTruthy();
  });

  test('tapping a side card promotes it to active', async ({ page }) => {
    await boot(page, 430, 932);
    const first = await term(page).textContent();
    const nextCard = page.locator('[data-testid="moonlex-deck-fan-1"]');
    const nextTerm = await nextCard.locator('strong').textContent();
    const stageBox = await page.locator('[data-testid="moonlex-deck-stage"]').boundingBox();
    const cardBox = await nextCard.boundingBox();
    // Click the exposed right edge sliver (well inside the stage, outside the active wrapper)
    await page.mouse.click(stageBox!.x + stageBox!.width - 8, cardBox!.y + cardBox!.height / 2);
    await expect(term(page)).toHaveText(nextTerm!);
    expect(nextTerm).not.toBe(first);
    await expect(page.locator('[data-testid="moonlex-deck-fan--1"]')).toBeVisible();
  });

  test('viewport matrix: geometry, no overflow, active card keeps Phase 1 baseline', async ({ page }) => {
    for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]]) {
      await boot(page, width, height);
      const geo = await page.evaluate(() => {
        const stage = document.querySelector<HTMLElement>('.moonlex-deck-stage')!.getBoundingClientRect();
        const card = document.querySelector<HTMLElement>('.moonlex-active-card')!.getBoundingClientRect();
        const fan = Array.from(document.querySelectorAll<HTMLElement>('.moonlex-deck-fan-card'));
        return {
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          mainOverflow: document.querySelector('.app-main')!.scrollWidth - document.querySelector('.app-main')!.clientWidth,
          stageW: Math.round(stage.width), cardW: Math.round(card.width),
          cardPadding: getComputedStyle(document.querySelector<HTMLElement>('.moonlex-active-card')!).padding,
          cardRadius: getComputedStyle(document.querySelector<HTMLElement>('.moonlex-active-card')!).borderRadius,
          mounted: document.querySelectorAll('[data-fan-offset]').length,
          stageOverflowHidden: getComputedStyle(document.querySelector<HTMLElement>('.moonlex-deck-stage')!).overflow === 'hidden',
          fanChildrenOfStage: fan.every((node) => !!node.closest('.moonlex-deck-stage')),
          fanBoxW: Math.round(Math.max(...fan.map((node) => node.getBoundingClientRect().width))),
        };
      });
      expect(geo.docOverflow, `${width} doc`).toBe(0);
      expect(geo.mainOverflow, `${width} main`).toBeLessThanOrEqual(0);
      expect(geo.cardW).toBeLessThanOrEqual(geo.stageW);
      expect(geo.mounted).toBeLessThanOrEqual(5);
      expect(geo.cardPadding).toBe('0px');
      expect(geo.cardRadius).toBe('24px');
      expect(geo.stageOverflowHidden).toBe(true);
      expect(geo.fanChildrenOfStage).toBe(true);
      expect(geo.fanBoxW).toBeLessThanOrEqual(geo.stageW + 40);
      await page.screenshot({ path: `${EVIDENCE}/moonlex-2b-fan-${width}.png`, fullPage: false });
    }
  });

  test('reduced motion: fan keeps resting geometry without rotation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = await boot(page, 430, 932);
    const fan = await fanSnapshot(page);
    const next1 = fan.fan.find((card) => card.offset === '1')!;
    expect(next1.transform === 'none' || next1.transform.includes('matrix')).toBe(true);
    const rotated = await page.evaluate(() => {
      const node = document.querySelector<HTMLElement>('[data-fan-offset="1"]')!;
      const matrix = new DOMMatrixReadOnly(getComputedStyle(node).transform);
      return Math.abs(Math.atan2(matrix.b, matrix.a) * 180 / Math.PI);
    });
    expect(rotated).toBeLessThan(0.6);
    expect(errors).toEqual([]);
  });

  test('zero canonical data writes while fan browsing', async ({ page }) => {
    await boot(page, 390, 844);
    const snapshot = () => page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('lunartide-moonlex-v1')!).state;
      return { entries: state.entries.map((e: { id: string; favorite: boolean; mastery: string; difficulty: number }) => ({ id: e.id, favorite: e.favorite, mastery: e.mastery, difficulty: e.difficulty })), practice: state.practiceRecords.length };
    });
    const before = await snapshot();
    const stageBox = await page.locator('[data-testid="moonlex-deck-stage"]').boundingBox();
    const nextCard = page.locator('[data-testid="moonlex-deck-fan-1"]');
    const cardBox = await nextCard.boundingBox();
    await page.mouse.click(stageBox!.x + stageBox!.width - 8, cardBox!.y + cardBox!.height / 2);
    await page.getByRole('button', { name: '上一個' }).click();
    await page.locator('.moonlex-active-card').press('ArrowRight');
    const after = await snapshot();
    expect(after).toEqual(before);
  });
});

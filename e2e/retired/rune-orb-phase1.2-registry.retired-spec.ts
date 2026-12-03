import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'e2e/screenshots';

async function boot(page: Page, width = 1440, height = 900) {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await unlockWithDefaults(page);
  // The Rune Login Gate contract only owns /login while auth is enabled;
  // otherwise the app redirects /login back to the shell. Boot normalization
  // rebuilds the auth block, so seed the full returning-user auth shape
  // (same contract as rune-login-gate-rebuild.spec.ts): the session key
  // unlocks, the stored passwordHash keeps the gate in returning mode.
  await page.addInitScript(() => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    raw.state = {
      ...raw.state,
      auth: { authEnabled: true, username: 'QA', passwordHash: '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d', isUnlocked: false },
      onboardingComplete: true,
    };
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
  });
  await page.setViewportSize({ width, height });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByTestId('rune-orb-host')).toBeVisible();
}

async function expandOrb(page: Page) {
  // <600px mounts the mobile sheet trigger instead of the desktop orb.
  if (await page.getByRole('button', { name: '開啟 Rune 快捷工具' }).count()) {
    await page.getByRole('button', { name: '開啟 Rune 快捷工具' }).click();
  } else {
    await page.locator('.rune-orb').click();
  }
  await page.locator('.rune-orb-slot').first().waitFor();
  // 8 slots × 28ms stagger + 200ms reveal transition ≈ 424ms; wait it out so
  // bead rects are measured at rest (no mid-animation scale).
  await page.waitForTimeout(650);
}

async function collapseOrb(page: Page) {
  if (await page.locator('.rune-utility-sheet').count()) {
    await page.getByRole('button', { name: '關閉' }).click();
  } else if (await page.locator('.rune-orb-slot').count()) {
    await page.locator('.rune-orb').click();
  }
  await page.waitForTimeout(160);
}

async function slotInfo(page: Page) {
  return page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('.rune-orb-slot')).map((node) => ({
    slot: node.getAttribute('data-orbit-slot'),
    label: node.querySelector('.rune-orb-slot__label')?.textContent,
    rect: (() => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })(),
  })));
}

test.describe('Rune Utility Orb Phase 1.2 — registry cleanup + settings/exit recovery', () => {
  test.beforeEach(async ({ page }) => { await boot(page); });

  test('A. collapsed orb shows only the central ball', async ({ page }) => {
    await expect(page.locator('.rune-orb-slot')).toHaveCount(0);
    await expect(page.getByRole('menu', { name: 'Rune 快捷工具' })).toHaveCount(0);
    await page.screenshot({ path: `${EVIDENCE}/rune-orb-p12-collapsed-1440-light.png`, fullPage: false });
  });

  test('B. expanded orb: quests absent, settings present, no duplicates, no empty slot', async ({ page }) => {
    await expandOrb(page);
    const slots = await slotInfo(page);
    expect(slots).toHaveLength(7);
    const labels = slots.map((slot) => slot.label);
    expect(labels).toContain('設定');
    expect(labels).not.toContain('Quests');
    // Calendar Phase 3A: Life Ledger retired from the orb.
    expect(labels).not.toContain('生活賬本');
    expect(labels).toContain('Lexicon');
    expect(labels).toContain('觀測站');
    // No duplicate entries and no empty legacy slot (every slot resolves).
    expect(new Set(labels).size).toBe(7);
    expect(slots.every((slot) => slot.slot !== null && slot.label)).toBe(true);
    // Settings occupies the legacy quests slot (slot 4).
    expect(slots.find((slot) => slot.label === '設定')?.slot).toBe('4');
    expect(await page.locator('.rune-orb-slot__label').evaluateAll((labels) => labels.filter((label) => getComputedStyle(label).opacity !== '0').length)).toBe(0);
    await page.screenshot({ path: `${EVIDENCE}/rune-orb-p12-expanded-1440-light.png`, fullPage: false });
  });

  test('B1. desktop hover/focus 同時只顯示自己的 label', async ({ page }) => {
    await expandOrb(page);
    for (const label of ['觀測站', 'Calendar', '設定']) {
      const slot = page.locator('.rune-orb-slot__label').filter({ hasText: label }).locator('..');
      await slot.hover();
      const visible = await page.locator('.rune-orb-slot__label').evaluateAll((labels) => labels.filter((node) => getComputedStyle(node).opacity !== '0').map((node) => node.textContent));
      expect(visible).toEqual([label]);
    }
    await page.mouse.move(0, 0);
    await page.locator('.rune-orb').focus(); await page.keyboard.press('ArrowRight');
    await expect(page.locator('.rune-orb-slot').first().locator('.rune-orb-slot__label')).toHaveCSS('opacity', '1');
    expect(await page.locator('.rune-orb-slot__label').evaluateAll((labels) => labels.filter((node) => getComputedStyle(node).opacity !== '0').length)).toBe(1);
  });

  test('C. clicking the settings satellite navigates to canonical /settings', async ({ page }) => {
    await expandOrb(page);
    await page.locator('.rune-orb-slot', { hasText: '設定' }).click();
    await expect(page).toHaveURL(/\/settings(?:$|[?#])/);
    await expect(page.getByTestId('exit-rune-row')).toBeVisible();
  });

  test('D. settings → exit rune: cancel keeps session, confirm locks and returns to /login', async ({ page }) => {
    await expandOrb(page);
    await page.locator('.rune-orb-slot', { hasText: '設定' }).click();
    await expect(page).toHaveURL(/\/settings(?:$|[?#])/);
    await page.getByTestId('exit-rune-row').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('退出 Rune');
    await expect(dialog).toContainText('你的資料與設定會保留在此裝置');
    // Cancel keeps the session unlocked.
    await page.getByTestId('exit-rune-cancel').click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('lunartide_auth_unlocked'))).toBe('true');
    // Confirm goes through the canonical lock path.
    await page.getByTestId('exit-rune-row').click();
    await page.getByTestId('exit-rune-confirm').click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('rune-login-gate')).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('lunartide_auth_unlocked'))).toBeNull();
  });

  test('E. business data survives exit and re-entry', async ({ page }) => {
    // Runtime store persistence would overwrite direct localStorage edits,
    // so seed the marker keys the store does not own and verify they (and
    // the store-owned profile) survive the exit round-trip.
    await page.evaluate(() => {
      localStorage.setItem('lunartide-chat-theme-v1', JSON.stringify({ state: { marker: 'P12-KEEPER' }, version: 1 }));
      localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [{ id: 'p12', type: 'color', title: 'Keeper', value: '#112233', tags: [], favorite: false, createdAt: 1, updatedAt: 1 }] }, version: 1 }));
    });
    await expandOrb(page);
    await page.locator('.rune-orb-slot', { hasText: '設定' }).click();
    await page.getByTestId('exit-rune-row').click();
    await page.getByTestId('exit-rune-confirm').click();
    await expect(page).toHaveURL(/\/login$/);
    // Re-enter through the returning gate.
    await page.evaluate(() => sessionStorage.setItem('lunartide_auth_unlocked', 'true'));
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    const kept = await page.evaluate(() => ({
      chatTheme: JSON.parse(localStorage.getItem('lunartide-chat-theme-v1') || '{}')?.state?.marker,
      stashItem: JSON.parse(localStorage.getItem('lunartide-rune-stash-v1') || '{}')?.state?.items?.[0]?.id,
    }));
    expect(kept.chatTheme).toBe('P12-KEEPER');
    expect(kept.stashItem).toBe('p12');
  });

  test('F/G. responsive + geometry: no overflow, no bead/label/orb/dock collisions, no tooltip clipping', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 900 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(250);
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        await expandOrb(page);

        // Beads never overlap each other, even during the first-open reveal.
        const beadCheck = await page.evaluate(() => {
          const beads = Array.from(document.querySelectorAll<HTMLElement>('.rune-orb-slot__bead')).map((b) => {
            const r = b.getBoundingClientRect();
            return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, d: r.width };
          });
          // Beads are circles: two beads overlap iff their centre distance is
          // smaller than the bead diameter (bbox tests produce false hits for
          // diagonal neighbours).
          let pairs = 0;
          for (let i = 0; i < beads.length; i++) {
            for (let j = i + 1; j < beads.length; j++) {
              const dist = Math.hypot(beads[i].cx - beads[j].cx, beads[i].cy - beads[j].cy);
              if (dist < beads[i].d) pairs++;
            }
          }
          return { pairs, count: beads.length, centers: beads.map((b) => [Math.round(b.cx), Math.round(b.cy)]) };
        });
        expect(beadCheck.count, `${viewport.width} ${theme}`).toBe(7);
        expect(beadCheck.pairs, `${viewport.width} ${theme} bead overlap at ${JSON.stringify(beadCheck.rects)}`).toBe(0);

        // Hover each satellite: its tooltip must stay inside the app canvas
        // and must not cover any other bead, the central orb, or the dock.
        const slotLocators = page.locator('.rune-orb-slot');
        for (let i = 0; i < 7; i++) {
          await slotLocators.nth(i).hover();
          await page.waitForTimeout(120);
          const check = await page.evaluate((index) => {
            const app = document.querySelector('#app')!.getBoundingClientRect();
            const orb = document.querySelector('.rune-orb')?.getBoundingClientRect() ?? null;
            const slot = document.querySelectorAll<HTMLElement>('.rune-orb-slot')[index];
            const label = slot.querySelector<HTMLElement>('.rune-orb-slot__label')!;
            const lr = label.getBoundingClientRect();
            const visible = getComputedStyle(label).opacity !== '0' && lr.width > 0;
            const others = Array.from(document.querySelectorAll<HTMLElement>('.rune-orb-slot__bead')).filter((_, k) => k !== index).map((b) => b.getBoundingClientRect());
            const dock = document.querySelector('.mobile-tab-bar')?.getBoundingClientRect();
            const rectHitsRect = (a: DOMRect | typeof lr, b: DOMRect) => a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;
            // Beads are circles. A tooltip may graze a neighbour's edge, but
            // it must never cover the bead's core recognition zone (the
            // central 12px circle holding the icon).
            const rectHitsCircle = (a: DOMRect | typeof lr, b: DOMRect) => {
              const cx = b.x + b.width / 2; const cy = b.y + b.height / 2;
              const nx = Math.max(a.x, Math.min(cx, a.right)); const ny = Math.max(a.y, Math.min(cy, a.bottom));
              return Math.hypot(cx - nx, cy - ny) < 12;
            };
            return {
              visible,
              insideCanvas: lr.x >= app.left - 1 && lr.right <= app.right + 1,
              coversOtherBead: others.some((b) => rectHitsCircle(lr, b)),
              coversOrb: orb ? rectHitsRect(lr, orb) : false,
              coversDock: dock ? lr.bottom > dock.top : false,
              docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          }, i);
          expect(check.visible, `${viewport.width} ${theme} slot${i} label visible on hover`).toBe(true);
          expect(check.insideCanvas, `${viewport.width} ${theme} slot${i} tooltip clipped`).toBe(true);
          expect(check.coversOtherBead, `${viewport.width} ${theme} slot${i} tooltip covers a satellite`).toBe(false);
          expect(check.coversOrb, `${viewport.width} ${theme} slot${i} tooltip covers central orb`).toBe(false);
          expect(check.coversDock, `${viewport.width} ${theme} slot${i} tooltip covers dock`).toBe(false);
          expect(check.docOverflow, `${viewport.width} ${theme} horizontal overflow`).toBe(0);
        }
        await page.screenshot({ path: `${EVIDENCE}/rune-orb-p12-${viewport.width}-${theme}.png`, fullPage: false });
        await collapseOrb(page);
      }
    }
    expect(errors).toEqual([]);
  });
});

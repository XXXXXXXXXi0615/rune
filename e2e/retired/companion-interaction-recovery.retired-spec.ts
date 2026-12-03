import { clickCompanion, dragCompanion, pressCompanionBox } from './helpers/companion';
import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

/**
 * Companion Interaction Recovery Closure.
 *
 * Fixes the existing desktop-pet display / lock / drag / suppression behaviour.
 * No new expressions, animations, packs or pet features.
 *
 * Audit findings (measured before any change):
 *  - `.app-switch` computed 4×4 with a 0×0 knob → the Settings switches were
 *    literally a dot: the only base rule lived in `themes/tide-island.css`,
 *    which is never imported. Fixed with a theme-independent base rule.
 *  - Settings suppression already worked through the canonical pipeline
 *    (AppShell → setSuppression('modal-critical') → CompanionPetHost.shouldRender);
 *    a redundant `body:has(#settings-view) … visibility:hidden` hack duplicated
 *    that behaviour and was removed.
 */

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

const HOST = '[data-testid="companion-pet-host"]';
const PET = '.companion-pet';

async function seed(page: Page, theme: 'light' | 'dark') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ seededTheme }) => {
    const now = Date.now();
    if (!localStorage.getItem('lunartide-identities')) localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: [{ id: 'self', kind: 'user', displayName: '我', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: ['self'], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now }] }, version: 0 }));
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme: seededTheme,
      auth: { authEnabled: true, username: '測試', passwordHash: 'test', isUnlocked: false },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations: [{ id: 'companion-direct', kind: 'direct', type: 'direct', title: 'LUNARIS', messages: [], createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'] }],
      activeConversationId: 'companion-direct', messages: [], userName: '測試',
    }, version: 0 }));
    if (!localStorage.getItem('lunartide-companion-pet-v1')) localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { version: 6, enabled: true, manuallyHidden: false, pinned: false, scale: 1, selectedPetPackId: 'clawd' } }, version: 6 }));
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, { seededTheme: theme });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function goto(page: Page, path: string) {
  await page.route('**://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto(path);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
  await page.waitForTimeout(260);
}

function petState(page: Page) {
  return page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('lunartide-companion-pet-v1') || '{}');
    return { preferences: raw.state?.preferences, suppressionReasons: raw.state?.suppressionReasons ?? [] };
  });
}

// C1: drags start on the painted character (the hit region), not the box centre,
// which is deliberately click-through since the hit-region closure.
const dragPet = (page: Page, dx: number, dy: number) => dragCompanion(page, dx, dy, { settle: 320 });

async function setSwitch(page: Page, label: string, value: boolean) {
  const sw = page.getByRole('switch', { name: label });
  await expect(sw).toBeVisible();
  if ((await sw.getAttribute('aria-checked')) === String(value)) return;
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', String(value));
}

test.describe('Companion Interaction Recovery Closure', () => {
  for (const viewport of VIEWPORTS) {
    test(`A/F. settings hide the companion, Home/Chat show it at ${viewport.width}`, async ({ page }) => {
      const runtime = monitor(page);
      await seed(page, 'light');
      await page.setViewportSize(viewport);

      await goto(page, '/settings');
      await expect(page.locator(HOST)).toHaveCount(0);
      await goto(page, '/settings/companion');
      await expect(page.locator(HOST)).toHaveCount(0);

      await goto(page, '/');
      await expect(page.locator(HOST)).toHaveCount(1);
      await expect(page.locator(PET)).toBeVisible();

      await goto(page, '/chat/companion-direct');
      await expect(page.locator(HOST)).toHaveCount(1);
      await expect(page.locator(PET)).toBeVisible();

      expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
      expect(runtime.pageErrors).toEqual([]);
    });
  }

  test('B. switch geometry: 52x30 visual with a >=44x44 hit target', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'light');
    await page.setViewportSize({ width: 390, height: 844 });
    await goto(page, '/settings/companion');

    for (const label of ['顯示桌寵', '鎖定位置']) {
      const sw = page.getByRole('switch', { name: label });
      const box = (await sw.boundingBox())!;
      expect(Math.round(box.width)).toBe(52);
      expect(Math.round(box.height)).toBe(44);

      // The control box is the hit target (>=44x44); the visible track stays 52x30.
      const hit = await sw.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const track = getComputedStyle(element, '::before');
        const probe = (x: number, y: number) => {
          const target = document.elementFromPoint(x, y) as HTMLElement | null;
          return Boolean(target && (target === element || element.contains(target)));
        };
        return {
          boxWidth: rect.width,
          boxHeight: rect.height,
          trackWidth: track.width,
          trackHeight: track.height,
          centreHits: probe(rect.left + rect.width / 2, rect.top + 3) && probe(rect.left + rect.width / 2, rect.bottom - 3),
        };
      });
      expect(hit.boxWidth).toBeGreaterThanOrEqual(44);
      expect(hit.boxHeight).toBeGreaterThanOrEqual(44);
      expect(hit.trackWidth).toBe('52px');
      expect(hit.trackHeight).toBe('30px');
      expect(hit.centreHits, `${label} top/bottom of the control must be clickable`).toBe(true);
    }
    await expect(page.locator('.app-switch__knob').first()).toBeVisible();

    await setSwitch(page, '顯示桌寵', false);
    expect((await petState(page)).preferences.enabled).toBe(false);
    await setSwitch(page, '顯示桌寵', true);
    expect((await petState(page)).preferences.enabled).toBe(true);
    await setSwitch(page, '鎖定位置', true);
    expect((await petState(page)).preferences.pinned).toBe(true);
    await setSwitch(page, '鎖定位置', false);
    expect((await petState(page)).preferences.pinned).toBe(false);

    await page.screenshot({ path: 'docs/reports/evidence/companion-interaction-recovery/B-switch-390.png' });
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('C/D/E. pinned blocks drag, unlocking restores it, position persists across reload', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'light');
    await page.setViewportSize({ width: 390, height: 844 });

    await goto(page, '/settings/companion');
    await setSwitch(page, '鎖定位置', true);
    await goto(page, '/');
    await expect(page.locator(PET)).toBeVisible();

    const lockedVisual = await page.locator(PET).evaluate((element) => {
      const button = element as HTMLButtonElement;
      return {
        disabled: button.disabled,
        pointerEvents: getComputedStyle(button).pointerEvents,
        className: button.className,
        ariaLabel: button.getAttribute('aria-label'),
        hostLocked: document.querySelector('[data-testid="companion-pet-host"]')?.getAttribute('data-companion-locked'),
      };
    });
    expect(lockedVisual.disabled, 'pinned pet must be non-interactive').toBe(true);
    expect(lockedVisual.pointerEvents).toBe('none');
    expect(lockedVisual.hostLocked).toBe('true');
    expect(lockedVisual.className).toContain('is-locked');
    expect(lockedVisual.ariaLabel).toContain('純展示');

    const beforePinned = (await petState(page)).preferences.routePresentation['/'];
    // Locked: no hit region exists, so the pointer is aimed at the box centre and
    // must reach the page behind it without moving the Companion.
    await pressCompanionBox(page, -110, -220);
    const afterPinned = (await petState(page)).preferences.routePresentation['/'];
    expect(afterPinned ?? null).toEqual(beforePinned ?? null);

    await goto(page, '/settings/companion');
    await setSwitch(page, '鎖定位置', false);
    await goto(page, '/');
    await expect(page.locator(PET)).toBeVisible();
    // C1 contract: the DOM box is click-through, the painted character region is
    // the interactive surface.
    const unlocked = await page.locator(PET).evaluate((element) => {
      const button = element as HTMLButtonElement;
      const hit = button.querySelector<HTMLElement>('[data-testid="companion-hit"]');
      return {
        disabled: button.disabled,
        pointerEvents: getComputedStyle(button).pointerEvents,
        hitPointerEvents: hit ? getComputedStyle(hit).pointerEvents : null,
      };
    });
    expect(unlocked.disabled).toBe(false);
    expect(unlocked.pointerEvents).toBe('none');
    expect(unlocked.hitPointerEvents).toBe('auto');

    const beforeDrag = (await petState(page)).preferences.routePresentation['/'];
    await dragPet(page, -120, -240);
    const afterDrag = (await petState(page)).preferences.routePresentation['/'];
    expect(afterDrag).toBeTruthy();
    expect(Math.abs(afterDrag.x - (beforeDrag?.x ?? 0.86)) + Math.abs(afterDrag.y - (beforeDrag?.y ?? 0.68))).toBeGreaterThan(0.02);

    const rectBefore = await page.locator(PET).boundingBox();
    await page.reload();
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    if (await page.locator('[aria-label="關閉更新公告"]').count()) await page.locator('[aria-label="關閉更新公告"]').click();
    await expect(page.locator(PET)).toBeVisible();
    await page.waitForTimeout(320);
    const rectAfter = await page.locator(PET).boundingBox();
    expect(Math.abs(rectAfter!.x - rectBefore!.x)).toBeLessThanOrEqual(6);
    expect(Math.abs(rectAfter!.y - rectBefore!.y)).toBeLessThanOrEqual(6);
    const persisted = (await petState(page)).preferences.routePresentation['/'];
    expect(persisted.x).toBeCloseTo(afterDrag.x, 2);
    expect(persisted.y).toBeCloseTo(afterDrag.y, 2);

    await page.screenshot({ path: 'docs/reports/evidence/companion-interaction-recovery/E-position-390.png' });
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('4. route switch keeps a legal position, Reset works, route-specific scale survives', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'light');
    await page.setViewportSize({ width: 1440, height: 900 });
    await goto(page, '/');

    await clickCompanion(page);
    await expect(page.locator('[data-testid="companion-menu"]')).toBeVisible();
    await page.getByRole('button', { name: '放大' }).click();
    await page.getByRole('button', { name: '放大' }).click();
    await page.locator('[aria-label="關閉"]').first().click();
    const scaled = await petState(page);
    expect(scaled.preferences.routePresentation['/'].scale).toBeGreaterThan(1);

    await goto(page, '/chat/companion-direct');
    await expect(page.locator(PET)).toBeVisible();
    const rect = (await page.locator(PET).boundingBox())!;
    expect(rect.x).toBeGreaterThanOrEqual(-1);
    expect(rect.x + rect.width).toBeLessThanOrEqual(1441);
    expect(rect.y).toBeGreaterThanOrEqual(-1);
    expect(rect.y + rect.height).toBeLessThanOrEqual(901);

    await goto(page, '/settings/companion');
    await page.getByRole('button', { name: '重設位置' }).click();
    const afterReset = await petState(page);
    expect(afterReset.preferences.position.desktop).toEqual({ x: 0.94, y: 0.78 });
    expect(afterReset.preferences.routePresentation['/'].scale, 'route-specific scale must survive reset').toBeGreaterThan(1);

    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('G. modal / sheet / dialog suppress the companion through the canonical pipeline', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'light');
    await page.setViewportSize({ width: 390, height: 844 });
    await goto(page, '/');
    await expect(page.locator(HOST)).toHaveCount(1);

    await page.evaluate(() => {
      const modal = document.createElement('div');
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.id = 'probe-modal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.4)';
      document.body.appendChild(modal);
    });
    await page.waitForTimeout(280);
    await expect(page.locator(HOST)).toHaveCount(0);
    await page.screenshot({ path: 'docs/reports/evidence/companion-interaction-recovery/G-modal-suppressed-390.png' });

    await page.evaluate(() => document.getElementById('probe-modal')?.remove());
    await expect(page.locator(HOST)).toHaveCount(1);

    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('light/dark parity for the companion surface', async ({ page }) => {
    const runtime = monitor(page);
    for (const theme of ['light', 'dark'] as const) {
      await seed(page, theme);
      await page.setViewportSize({ width: 430, height: 932 });
      await goto(page, '/settings/companion');
      await expect(page.locator(HOST)).toHaveCount(0);
      const sw = page.getByRole('switch', { name: '鎖定位置' });
      const box = (await sw.boundingBox())!;
      expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
      expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);
      await goto(page, '/');
      await expect(page.locator(PET)).toBeVisible();
      await page.screenshot({ path: `docs/reports/evidence/companion-interaction-recovery/F-home-${theme}-430.png` });
    }
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});

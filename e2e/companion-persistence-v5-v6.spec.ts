import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'e2e/screenshots';
const STORAGE_KEY = 'lunartide-companion-pet-v1';

/** Real v5 payload: no routePresentation, version 5. */
const V5_PAYLOAD = {
  state: {
    preferences: {
      version: 5,
      selectedPetPackId: 'clawd',
      selectedVisualByPack: { clawd: 'clawd-sleeping', logos: 'logos-idle' },
      enabled: true,
      manuallyHidden: false,
      expressionMode: 'manual',
      manualExpression: 'idle',
      bubbleEnabled: true,
      pinned: false,
      scale: 1.2,
      position: {
        desktop: { x: 0.4, y: 0.6 },
        tablet: { x: 0.5, y: 0.5 },
        mobile: { x: 0.3, y: 0.4 },
      },
      presentationMode: { desktop: 'free', tablet: 'free', mobile: 'free' },
      miniOffset: { desktop: 0, tablet: 0, mobile: 0 },
      placement: { desktop: { mode: 'free' }, tablet: { mode: 'free' }, mobile: { mode: 'free' } },
    },
  },
  version: 5,
};

async function bootWithV5(page: Page, width = 1440, height = 900, payload = V5_PAYLOAD) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (/ERR_(FAILED|CONNECTION_CLOSED|RESET|REFUSED)/.test(message.text())) return;
    errors.push(message.text());
  });
  await page.route('**/*', (r) => { const u = r.request().url(); if (u.includes('fonts.g')) return r.abort(); return r.continue(); });
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, payload }) => {
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: {
          authEnabled: true,
          onboardingComplete: true,
          username: 'QA',
          passwordHash: 'locked-for-companion-persistence-test',
          isUnlocked: false,
        },
        todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [],
        agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 3,
    }));
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(payload));
  }, { key: STORAGE_KEY, payload });
  await page.setViewportSize({ width, height });
  await page.goto('/login', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByTestId('companion-pet-host')).toBeVisible();
  await page.waitForTimeout(400);
  return errors;
}

test.describe('Companion persistence: v5 → v6 real browser migration', () => {
  test('v5 data survives hydration with no console error and v6 defaults applied', async ({ page }) => {
    const errors = await bootWithV5(page);
    const host = page.getByTestId('companion-pet-host');
    await expect(host).toHaveAttribute('data-companion-mode', 'manual-only');
    await expect(host).toHaveAttribute('data-timer-owner', 'none');
    // visual + pack preserved
    await expect(host).toHaveAttribute('data-pet-pack', 'clawd');
    await expect(host).toHaveAttribute('data-companion-rendered-asset', 'clawd-sleeping');
    // scale preserved (1.2) and breakpoint position preserved
    const state = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), STORAGE_KEY);
    expect(state.version).toBe(6);
    expect(state.state.preferences.version).toBe(6);
    expect(state.state.preferences.scale).toBe(1.2);
    expect(state.state.preferences.selectedVisualByPack.clawd).toBe('clawd-sleeping');
    expect(state.state.preferences.position.desktop).toEqual({ x: 0.4, y: 0.6 });
    expect(state.state.preferences.position.mobile).toEqual({ x: 0.3, y: 0.4 });
    // v6-only field initialised; any entry present afterwards is a legitimate
    // route-scoped write by the safe-region resolver, not migration damage.
    expect(typeof state.state.preferences.routePresentation).toBe('object');
    expect(state.state.preferences.routePresentation).not.toBeNull();
    expect(errors).toEqual([]);
    await page.screenshot({ path: `${EVIDENCE}/companion-v5-v6-migrated-1440-light.png`, fullPage: false });
  });

  test('second reload is stable v6 (no repeated destructive migration)', async ({ page }) => {
    const errors = await bootWithV5(page);
    const before = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.getByTestId('companion-pet-host')).toBeVisible();
    const after = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    const parsed = JSON.parse(after!);
    expect(parsed.version).toBe(6);
    expect(parsed.state.preferences.scale).toBe(1.2);
    expect(parsed.state.preferences.selectedVisualByPack.clawd).toBe('clawd-sleeping');
    expect(typeof parsed.state.preferences.routePresentation).toBe('object');
    expect(parsed.state.preferences.routePresentation).not.toBeNull();
    // Only the transient normalisation: no data loss between reloads.
    expect(JSON.parse(before!).state.preferences.position).toEqual(parsed.state.preferences.position);
    expect(errors).toEqual([]);
  });

  test('retired Logos selection falls back to CLAWD without deleting unrelated preferences', async ({ page }) => {
    const payload = structuredClone(V5_PAYLOAD);
    payload.state.preferences.selectedPetPackId = 'logos';
    const errors = await bootWithV5(page, 1440, 900, payload);
    await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-pet-pack', 'clawd');
    const persisted = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), STORAGE_KEY);
    expect(persisted.state.preferences.selectedPetPackId).toBe('clawd');
    expect(persisted.state.preferences.selectedVisualByPack.logos).toBe('logos-idle');
    expect(persisted.state.preferences.scale).toBe(1.2);
    expect(persisted.state.preferences.position.desktop).toEqual({ x: 0.4, y: 0.6 });
    expect(persisted.state.preferences.position.mobile).toEqual({ x: 0.3, y: 0.4 });
    expect(errors).toEqual([]);
  });
});

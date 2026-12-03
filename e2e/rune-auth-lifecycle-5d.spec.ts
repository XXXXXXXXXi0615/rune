import { completeEntryChallenge } from './helpers/entryChallenge';
import { expect, type Page } from '@playwright/test';
import { test } from './helpers/headerClosure';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
async function prepare(page: Page) {
  const errors: string[] = [];
  page.on('console', event => { if(event.text() === '__5d_rejection__') errors.push('unhandledrejection'); });
  page.on('pageerror', () => errors.push('pageerror'));
  await page.addInitScript(() => {
    addEventListener('unhandledrejection', () => console.debug('__5d_rejection__'));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  const key = await page.getByTestId('rune-access-key').textContent() || '';
  await page.getByTestId('rune-create').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
  return { key, clean: () => expect(errors).toEqual([]) };
}
async function lockFromSettings(page: Page) {
  await page.goto('/settings');
  await page.getByTestId('exit-rune-row').click();
  await page.getByTestId('exit-rune-confirm').click();
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  await expect(page.getByTestId('app-shell-ready')).toHaveCount(0);
}
async function unlock(page: Page, key: string, accepted: boolean) {
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await page.getByTestId('rune-access-input').fill(key);
  await page.getByTestId('rune-access-input').press('Enter');
  await completeEntryChallenge(page);
  if (accepted) await expect(page.getByTestId('app-shell-ready')).toBeVisible();
  else await expect(page.getByRole('alert')).toContainText('不正確');
}
async function issueKey(page: Page) {
  await page.getByTestId('rune-login-recovery-link').click();
  await page.getByTestId('rune-recovery-generate').click();
  const key = await page.getByTestId('rune-recovery-access-key').textContent() || '';
  await expect(page.getByTestId('rune-recovery-confirm-input')).toHaveAttribute('type', 'password');
  await page.getByTestId('rune-recovery-confirm-input').fill(key);
  await page.getByTestId('rune-recovery-acknowledge').check();
  await page.getByTestId('rune-recovery-submit').click();
  await expect(page.getByTestId('rune-recovery-page')).toHaveAttribute('data-recovery-stage', 'done');
  await expect(page.getByTestId('rune-recovery-done-message')).toContainText('新的 Rune Access Key 已建立');
  expect(await page.getByTestId('rune-recovery-access-key').textContent() === key).toBe(true);
  await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
  return key;
}
test.afterEach(async ({ page }) => {
  await page.evaluate(() => {
    document.querySelectorAll('[data-testid="rune-access-key"], [data-testid="rune-recovery-access-key"]').forEach(node => node.textContent = '[credential omitted]');
    document.querySelectorAll('input').forEach(input => input.value = '');
  }).catch(() => {});
});

for (const width of [360, 390, 430, 1024, 1440]) {
  test(`5D ${width}: production lock, key handoff, back/reload and data preservation`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 500 ? 932 : 900 });
    const { key: oldKey, clean } = await prepare(page);
    const before = await page.evaluate(async () => {
      const { useDailyMoodStore } = await import('/src/store/useDailyMoodStore.ts');
      const { useRuneStashStore } = await import('/src/features/stash/useRuneStashStore.ts');
      const { flushSemanticActivity } = await import('/src/features/tidewatch/activityLedgerStore.ts');
      useDailyMoodStore.getState().setValence('2026-10-07', 7);
      useRuneStashStore.getState().addItem({ type: 'text', value: 'Lifecycle preservation', tags: [] }, true);
      await flushSemanticActivity();
      const store = (window as any).__store.getState();
      return { accountId: store.auth.localIdentity.accountId, profileId: store.auth.localIdentity.profileId,
        profile: JSON.stringify(store.profile), mood: JSON.stringify(useDailyMoodStore.getState().moods),
        stash: JSON.stringify(useRuneStashStore.getState().items) };
    });
    await lockFromSettings(page);
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(1);
    expect(await page.evaluate(() => ['lunartide_session','lunartide_auth_unlocked'].every(key => sessionStorage.getItem(key) === null))).toBe(true);
    await page.goBack();
    await expect(page.getByTestId('rune-login-gate')).toBeVisible();
    await expect(page.getByTestId('app-shell-ready')).toHaveCount(0);
    await page.goto('/calendar');
    await expect(page.getByTestId('rune-login-gate')).toBeVisible();
    await expect(page.getByTestId('app-shell-ready')).toHaveCount(0);
    const key = await issueKey(page);
    expect(await page.evaluate((key) => !(localStorage.getItem('lunartide_data') || '').includes(key), key)).toBe(true);
    await page.getByTestId('rune-recovery-copy').click();
    await expect(page.getByTestId('rune-recovery-copy-label')).toHaveText(/已複製|複製失敗/);
    await page.getByTestId('rune-recovery-goto-login').click();
    await expect(page.getByTestId('rune-recovery-access-key')).toHaveCount(0);
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(1);
    await unlock(page, oldKey, false);
    await unlock(page, key, true);
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    expect(await page.evaluate(async (before) => {
      const { useDailyMoodStore } = await import('/src/store/useDailyMoodStore.ts');
      const { useRuneStashStore } = await import('/src/features/stash/useRuneStashStore.ts');
      const state = (window as any).__store.getState();
      return { account: state.auth.localIdentity.accountId === before.accountId, profileId: state.auth.localIdentity.profileId === before.profileId,
        profile: JSON.stringify(state.profile) === before.profile, mood: JSON.stringify(useDailyMoodStore.getState().moods) === before.mood,
        stash: JSON.stringify(useRuneStashStore.getState().items) === before.stash };
    }, before)).toEqual({ account: true, profileId: true, profile: true, mood: true, stash: true });
    await lockFromSettings(page);
    await page.goto('/recovery');
    await expect(page.getByTestId('rune-recovery-access-key')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#pre-splash')).toHaveCount(0);
    await expect(page.getByTestId('rune-recovery-access-key')).toHaveCount(0);
    expect(await page.evaluate((keys) => keys.every(key => !location.href.includes(key) && !(localStorage.getItem('lunartide_data') || '').includes(key)), [key, oldKey])).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    clean();
  });
}

test('5D mismatched recovery preserves the credential and complete auth snapshot', async ({ page }) => {
  const { key, clean } = await prepare(page);
  await lockFromSettings(page);
  expect(await page.evaluate(async () => {
    const { createRuneRecoveryKit } = await import('/src/features/auth/runeRecovery.ts');
    const { generateRuneAccessKey } = await import('/src/features/auth/runeIdentity.ts');
    const store = (window as any).__store;
    const before = store.getState().auth;
    const kit = createRuneRecoveryKit(before.localIdentity, { sequence: 1 });
    kit.accountId = crypto.randomUUID();
    const result = await store.getState().recoverRuneIdentity({ accessKey: generateRuneAccessKey(), kit, userConfirmed: true });
    return !result.ok && result.reason === 'ownership-mismatch' && store.getState().auth === before;
  })).toBe(true);
  await unlock(page, key, true);
  clean();
});

for (const reason of ['unsupported', 'corrupt']) test(`5D ${reason}: quarantine survives lock and recovery entry`, async ({ page }) => {
  const { clean } = await prepare(page);
  await lockFromSettings(page);
  expect(await page.evaluate((reason) => {
    const store = (window as any).__store;
    store.setState({ auth: { ...store.getState().auth, quarantine: { reason, payload: { keep: 'identity bytes' } } } });
    const before = JSON.stringify(store.getState().auth.quarantine);
    store.getState().lockAuth();
    return JSON.stringify(store.getState().auth.quarantine) === before;
  }, reason)).toBe(true);
  await page.goto('/recovery');
  await expect(page.getByTestId('rune-auth-protected-state')).toBeVisible();
  await expect(page.getByTestId('rune-recovery-submit')).toHaveCount(0);
  await expect(page.getByTestId('app-shell-ready')).toHaveCount(0);
  clean();
});

import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const COUNTDOWN_KEY = 'lunartide_countdown_v1';
const ROUTE = '/calendar/countdowns';

type SyntheticCountdown = {
  id: string;
  title: string;
  targetAt: string;
  timezone: string;
  direction: 'until' | 'since' | 'auto';
  recurrence: { type: 'none' | 'monthly' | 'yearly' };
  kind?: 'anniversary' | 'birthday' | 'important-date';
  subjects?: Array<{ role: 'user' | 'agent'; identityId: string }>;
  includeTargetDay: boolean;
  showTime: boolean;
  colorToken?: string;
  iconId?: string;
  pinnedToHome: boolean;
  createdAt: number;
  updatedAt: number;
};

function event(overrides: Partial<SyntheticCountdown> = {}): SyntheticCountdown {
  return {
    id: 'synthetic-anniversary',
    title: 'Synthetic Anniversary',
    targetAt: '2024-02-29',
    timezone: 'Asia/Shanghai',
    direction: 'since',
    recurrence: { type: 'yearly' },
    includeTargetDay: false,
    showTime: false,
    pinnedToHome: false,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

async function seedCountdownStorage(page: Page, version: number, events: SyntheticCountdown[]) {
  await page.addInitScript(({ key, version: persistedVersion, events: seededEvents }) => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({
      version: persistedVersion,
      state: {
        schemaVersion: persistedVersion,
        events: seededEvents,
        widgetConfig: { size: 'medium', secondaryCount: 1, showBackgroundImage: false, hideElapsed: false },
      },
    }));
  }, { key: COUNTDOWN_KEY, version, events });
}

async function boot(page: Page) {
  await unlockWithDefaults(page);
  await page.goto(ROUTE, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: '倒數日' })).toBeVisible();
}

test.describe('Rune Calendar Life Hub Phase 2C — Anniversary data runtime', () => {
  test('v1 hydrate is idempotent, keeps ids, missing fields, and invalid legacy dates', async ({ page }) => {
    const fixtures = [
      event({ id: 'v1-valid', targetAt: '2026-12-31', kind: undefined, subjects: undefined }),
      event({ id: 'v1-invalid', targetAt: '2026-02-30', kind: undefined, subjects: undefined }),
    ];
    await seedCountdownStorage(page, 1, fixtures);
    const errors = collectErrors(page);
    await boot(page);

    const first = await page.evaluate(async () => {
      const { useCountdownStore } = await import('/src/features/countdown/useCountdownStore.ts');
      return useCountdownStore.getState().events.map(({ id, targetAt, kind, subjects }) => ({ id, targetAt, kind, subjects }));
    });
    expect(first).toEqual([
      { id: 'v1-valid', targetAt: '2026-12-31', kind: undefined, subjects: undefined },
      { id: 'v1-invalid', targetAt: '2026-02-30', kind: undefined, subjects: undefined },
    ]);

    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
    const second = await page.evaluate(async () => {
      const { useCountdownStore } = await import('/src/features/countdown/useCountdownStore.ts');
      return useCountdownStore.getState().events.map(({ id, targetAt }) => ({ id, targetAt }));
    });
    expect(second).toEqual([
      { id: 'v1-valid', targetAt: '2026-12-31' },
      { id: 'v1-invalid', targetAt: '2026-02-30' },
    ]);
    expect(new Set(second.map((item) => item.id)).size).toBe(2);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('v2 kind and subjects persist through browser reload without duplication', async ({ page }) => {
    await seedCountdownStorage(page, 2, []);
    const errors = collectErrors(page);
    await boot(page);
    const id = await page.evaluate(async () => {
      const { useCountdownStore } = await import('/src/features/countdown/useCountdownStore.ts');
      return useCountdownStore.getState().addEvent({
        title: 'V2 Synthetic',
        targetAt: '2024-02-29',
        timezone: 'Asia/Shanghai',
        direction: 'since',
        recurrence: { type: 'yearly' },
        kind: 'anniversary',
        subjects: [
          { role: 'user', identityId: 'profile-synthetic' },
          { role: 'agent', identityId: 'agent-synthetic' },
        ],
        includeTargetDay: false,
        showTime: false,
      });
    });
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
    const reloaded = await page.evaluate(async (eventId) => {
      const { useCountdownStore } = await import('/src/features/countdown/useCountdownStore.ts');
      const matches = useCountdownStore.getState().events.filter((item) => item.id === eventId);
      return { count: matches.length, event: matches[0] };
    }, id);
    expect(reloaded.count).toBe(1);
    expect(reloaded.event).toMatchObject({
      id,
      kind: 'anniversary',
      subjects: [
        { role: 'user', identityId: 'profile-synthetic' },
        { role: 'agent', identityId: 'agent-synthetic' },
      ],
    });
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('existing Countdown Editor preserves additive fields while editing legacy fields', async ({ page }) => {
    await seedCountdownStorage(page, 2, [event({
      id: 'editor-preservation',
      kind: 'birthday',
      subjects: [{ role: 'user', identityId: 'profile-editor' }, { role: 'agent', identityId: 'agent-editor' }],
      iconId: 'moon',
      colorToken: 'teal',
    })]);
    const errors = collectErrors(page);
    await boot(page);

    const row = page.locator('.countdown-section-item[data-event-id="editor-preservation"]');
    await expect(row).toBeVisible();
    await row.locator('.countdown-section-more').click();
    await page.getByRole('menuitem', { name: '編輯' }).click();
    const editor = page.getByRole('dialog', { name: '編輯倒數' });
    await expect(editor).toBeVisible();
    await editor.locator('input[type="text"]').fill('Edited Synthetic Birthday');
    await editor.locator('input[type="date"]').fill('2028-03-01');
    await editor.getByRole('button', { name: '每月' }).click();
    await editor.locator('.cde-settings-row', { hasText: '包含目標日' }).locator('input').check();
    await editor.getByRole('button', { name: '更新' }).click();

    await expect(editor).toHaveCount(0);
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
    const stored = await page.evaluate(async () => {
      const { useCountdownStore } = await import('/src/features/countdown/useCountdownStore.ts');
      return useCountdownStore.getState().events.find((item) => item.id === 'editor-preservation');
    });
    expect(stored).toMatchObject({
      id: 'editor-preservation',
      title: 'Edited Synthetic Birthday',
      targetAt: '2028-03-01',
      recurrence: { type: 'monthly' },
      includeTargetDay: true,
      iconId: 'moon',
      colorToken: 'teal',
      kind: 'birthday',
      subjects: [{ role: 'user', identityId: 'profile-editor' }, { role: 'agent', identityId: 'agent-editor' }],
    });
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('shared projection is pure, source-aware, ambiguity-safe, and selector-ready', async ({ page }) => {
    await seedCountdownStorage(page, 2, []);
    const errors = collectErrors(page);
    await boot(page);
    const result = await page.evaluate(async () => {
      const { projectAnniversaries } = await import('/src/features/anniversary/anniversaryProjection.ts');
      const { selectAnniversariesToday, selectAnniversaryProjection, selectNextAnniversary } = await import('/src/features/anniversary/anniversarySelectors.ts');
      const countdownEvents = [{
        id: 'canonical', title: 'Shared Day', targetAt: '2023-10-15', timezone: 'Asia/Shanghai', direction: 'since' as const,
        recurrence: { type: 'yearly' as const }, kind: 'anniversary' as const, subjects: [{ role: 'user' as const, identityId: 'missing-profile' }],
        includeTargetDay: false, showTime: false, pinnedToHome: false, createdAt: 1, updatedAt: 1,
      }, {
        id: 'canonical-duplicate', title: 'Shared Day', targetAt: '2023-10-15', timezone: 'Asia/Shanghai', direction: 'since' as const,
        recurrence: { type: 'yearly' as const }, kind: 'anniversary' as const,
        includeTargetDay: false, showTime: false, pinnedToHome: false, createdAt: 2, updatedAt: 2,
      }];
      const calendarEntries = [
        { id: 'calendar-same', type: 'event' as const, date: '2023-10-15', title: 'Shared Day', completed: false, description: '', isAllDay: true, category: 'anniversary' as const, repeat: 'yearly' as const },
        { id: 'calendar-distinct', type: 'event' as const, date: '2023-10-15', title: 'Different Event', completed: false, description: '', isAllDay: true, category: 'birthday' as const, repeat: 'yearly' as const },
      ];
      const legacyCountdownItems = [{ id: 'legacy-countdown', title: 'Legacy Countdown', targetDate: '2020-06-01', type: 'anniversary' as const, color: 'gold', pinned: false, createdAt: 1, updatedAt: 1 }];
      const legacyAnniversaries = [{ id: 'legacy-anniversary', title: 'Legacy Anniversary', date: '2019-03-02', pinned: false }];
      const sources = { countdownEvents, calendarEntries, legacyCountdownItems, legacyAnniversaries };
      const before = JSON.stringify(sources);
      const storageBefore = localStorage.getItem('lunartide_data');
      const projections = projectAnniversaries({ asOfDate: '2026-10-15', ...sources });
      const shared = selectAnniversaryProjection({ asOfDate: '2026-10-15', ...sources });
      return {
        projections,
        sameOutput: JSON.stringify(projections) === JSON.stringify(shared),
        today: selectAnniversariesToday(shared).map((item) => item.eventId),
        next: selectNextAnniversary(shared)?.eventId,
        sourceUnchanged: before === JSON.stringify(sources),
        storageUnchanged: storageBefore === localStorage.getItem('lunartide_data'),
      };
    });
    expect(result.projections).toHaveLength(6);
    expect(result.sameOutput).toBe(true);
    expect(result.today).toEqual(['canonical', 'canonical-duplicate', 'calendar-same', 'calendar-distinct']);
    expect(result.next).toBe('canonical');
    expect(result.sourceUnchanged).toBe(true);
    expect(result.storageUnchanged).toBe(true);
    expect(result.projections.filter((item) => item.duplicateStatus === 'possible')).toHaveLength(2);
    expect(result.projections.find((item) => item.eventId === 'legacy-countdown')).toMatchObject({ recurrence: 'unknown', calculability: 'partial' });
    expect(result.projections.find((item) => item.eventId === 'legacy-anniversary')).toMatchObject({ recurrence: 'unknown', calculability: 'partial' });
    expect(result.projections.find((item) => item.eventId === 'canonical')?.identitySubjects).toEqual([
      { role: 'user', identityId: 'missing-profile', resolution: 'unknown' },
    ]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('date runtime keeps elapsed and next occurrence independent at boundaries', async ({ page }) => {
    await seedCountdownStorage(page, 2, []);
    const errors = collectErrors(page);
    await boot(page);
    const results = await page.evaluate(async () => {
      const { projectAnniversaries } = await import('/src/features/anniversary/anniversaryProjection.ts');
      const project = (id: string, originDate: string, asOfDate: string, recurrence: 'none' | 'yearly' = 'none') =>
        projectAnniversaries({
          asOfDate,
          countdownEvents: [{
            id, title: id, targetAt: originDate, timezone: 'America/New_York', direction: 'auto', recurrence: { type: recurrence },
            kind: 'important-date', subjects: [{ role: 'user', identityId: 'synthetic' }], includeTargetDay: false,
            showTime: false, pinnedToHome: false, createdAt: 1, updatedAt: 1,
          }],
          identityDirectory: [{ role: 'user', identityId: 'synthetic', status: 'active' }],
        })[0];
      return {
        today: project('today', '2026-10-15', '2026-10-15'),
        yesterday: project('yesterday', '2026-10-14', '2026-10-15'),
        tomorrow: project('tomorrow', '2026-10-16', '2026-10-15'),
        crossMonth: project('cross-month', '2026-09-30', '2026-10-01'),
        crossYear: project('cross-year', '2020-01-01', '2026-12-31', 'yearly'),
        leap: project('leap', '2024-02-29', '2025-02-27', 'yearly'),
        dst: project('dst', '2026-03-07', '2026-03-08'),
        invalid: project('invalid', '2026-02-30', '2026-03-01'),
      };
    });
    expect(results.today).toMatchObject({ daysElapsed: 0, daysUntilNext: 0 });
    expect(results.yesterday).toMatchObject({ daysElapsed: 1, daysUntilNext: null });
    expect(results.tomorrow).toMatchObject({ daysElapsed: 0, daysUntilNext: 1 });
    expect(results.crossMonth.daysElapsed).toBe(1);
    expect(results.crossYear).toMatchObject({ nextOccurrenceDate: '2027-01-01', daysUntilNext: 1 });
    expect(results.leap).toMatchObject({ nextOccurrenceDate: '2025-02-28', daysUntilNext: 1 });
    expect(results.dst.daysElapsed).toBe(1);
    expect(results.invalid).toMatchObject({ calculability: 'invalid', daysElapsed: null, daysUntilNext: null });
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('consumer contract exposes one projection and two read-only selectors', async ({ page }) => {
    await seedCountdownStorage(page, 2, []);
    await boot(page);
    const contract = await page.evaluate(async () => {
      const selectors = await import('/src/features/anniversary/anniversarySelectors.ts');
      const projection = await import('/src/features/anniversary/anniversaryProjection.ts');
      return {
        projection: typeof selectors.selectAnniversaryProjection,
        today: typeof selectors.selectAnniversariesToday,
        next: typeof selectors.selectNextAnniversary,
        pureOwner: typeof projection.projectAnniversaries,
        persistenceKeys: Object.keys(localStorage).filter((key) => key.toLowerCase().includes('anniversary')),
      };
    });
    expect(contract).toEqual({ projection: 'function', today: 'function', next: 'function', pureOwner: 'function', persistenceKeys: [] });
  });
});

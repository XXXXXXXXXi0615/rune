import { describe, expect, it } from 'vitest';
import { createUsageStore, migrateUsageState } from '@/store/useUsageStore';
import { initialBoundary, nightContains, boundaryDecision, validRules, changeRules, reconcileBoundary, localMidnightAfter } from '@/features/usage/usageBoundary';

describe('Existing Routine schedule contract', () => {
  it('new profiles opt in; disabled schedule never activates scheduled restriction', () => {
    const state = initialBoundary(+new Date(2026, 9, 14, 23));
    expect(state.rules.lateNightBoundary).toBeNull();
    expect(boundaryDecision(state, 0, +new Date(2026, 9, 14, 23))).toBe('eligible');
  });
  for (const [start, end] of [[1380, 420], [1350, 405], [60, 300]]) {
    it(`local schedule ${start} → ${end} has inclusive start, exclusive end and correct wrap`, () => {
      const night = { startMinute: start, endMinute: end };
      expect(nightContains(night, start)).toBe(true);
      expect(nightContains(night, (end + 1439) % 1440)).toBe(true);
      expect(nightContains(night, end)).toBe(false);
      expect(nightContains(night, (start + 1439) % 1440)).toBe(false);
      const state = initialBoundary(+new Date(2026, 9, 14)); state.rules.lateNightBoundary = night;
      for (const minute of [start, end]) {
        const now = +new Date(2026, 9, 14, Math.floor(minute / 60), minute % 60);
        expect(boundaryDecision(state, 0, now)).toBe(minute === start ? 'late-night' : 'eligible');
      }
    });
  }
  it('equal start/end is rejected without inventing a full-day mode', () => {
    const state = initialBoundary(Date.now());
    expect(validRules({ ...state.rules, lateNightBoundary: { startMinute: 60, endMinute: 60 } })).toBe(false);
  });
  it.each([null, { startMinute: 1350, endMinute: 405 }])('existing persisted preference %j remains unchanged through migration and reload', night => {
    const now = +new Date(2026, 9, 14, 12), boundary = initialBoundary(now); boundary.rules.lateNightBoundary = night;
    const persisted = migrateUsageState({ boundary }, now);
    expect(persisted.boundary.rules.lateNightBoundary).toEqual(night);
    const values = new Map([['lunartide-usage', JSON.stringify({ version: 2, state: persisted })]]);
    const storage = { getItem: (key:string) => values.get(key) ?? null, setItem: (key:string,value:string) => { values.set(key,value); }, removeItem: (key:string) => { values.delete(key); } };
    expect(createUsageStore({ storage, now: () => now }).getState().boundary.rules.lateNightBoundary).toEqual(night);
  });
  it('disabling preserves active enforcement until the existing next-local-day commit boundary', () => {
    const now = +new Date(2026, 9, 14, 23, 30), state = initialBoundary(now);
    state.rules.lateNightBoundary = { startMinute: 1350, endMinute: 405 };
    const changed = changeRules(state, { ...state.rules, lateNightBoundary: null }, now);
    expect(changed.rules.lateNightBoundary).toEqual(state.rules.lateNightBoundary);
    expect(changed.pendingRuleChange?.rules.lateNightBoundary).toBeNull();
    expect(boundaryDecision(changed, 0, now)).toBe('late-night');
    const next = reconcileBoundary(changed, localMidnightAfter(changed.clock.localDate), 0);
    expect(next.rules.lateNightBoundary).toBeNull(); expect(boundaryDecision(next, 0, localMidnightAfter(changed.clock.localDate))).toBe('eligible');
  });
});

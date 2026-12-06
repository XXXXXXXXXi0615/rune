import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Hydration canonical ownership', () => {
  it('removes active legacy hydration writes from quick actions', () => {
    const menu = readFileSync('src/components/modals/AllModals.tsx', 'utf8');
    const waterSection = readFileSync('src/components/calendar/WaterSection.tsx', 'utf8');
    for (const source of [menu, waterSection]) {
      expect(source).not.toMatch(/\.addWater\(|s\s*=>\s*s\.addWater|resetWaterIfNeeded/);
      expect(source).toContain('useHydrationStore');
    }
  });

  it('does not keep a Period domain that could write hydration', () => {
    for (const file of ['src/utils/periodStorage.ts', 'src/components/period/PeriodRecordSheet.tsx', 'src/features/calendar/calendarPeriodAdapter.ts', 'src/features/period/getCycleSnapshot.ts', 'src/pages/PeriodPage.tsx', 'src/pages/SelenePage.tsx']) {
      expect(existsSync(file)).toBe(false);
    }
  });
});

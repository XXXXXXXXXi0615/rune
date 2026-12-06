import { describe, expect, it } from 'vitest';
import { createBirthNatalProfile, createDayMasterProfile, createManualNatalProfile, resolveCivilInstant, validateFourPillars } from './natalProfile';

describe('natal profile contract', () => {
  it('accepts a legal manual chart and derives the day master', () => {
    const profile = createManualNatalProfile('fixture', {
      year: '丙午', month: '己亥', day: '壬子', hour: null,
      dayBoundary: 'midnight', timeZone: 'Asia/Hong_Kong',
    }, new Date('2026-12-05T00:00:00Z'));
    expect(profile.dayMaster).toBe('壬');
    expect(profile.fourPillars.hour).toBeNull();
    expect(profile.birthTimeAccuracy).toBe('unknown');
    expect(profile.originalInput).toMatchObject({ day: '壬子' });
  });

  it('rejects impossible stem-branch parity', () => {
    expect(validateFourPillars({ year: '甲丑', month: '己亥', day: '壬子', hour: null })).not.toEqual([]);
    expect(() => createManualNatalProfile('fixture', {
      year: '甲丑', month: '己亥', day: '壬子', hour: null,
      dayBoundary: 'midnight', timeZone: 'Asia/Hong_Kong',
    })).toThrow(RangeError);
  });

  it('keeps an unknown birth hour null while calculating the known pillars', () => {
    const profile = createBirthNatalProfile('fixture', {
      calendar: 'solar', date: '2026-12-05', time: null, timeAccuracy: 'unknown',
      city: '香港', timeZone: 'Asia/Hong_Kong', dayBoundary: 'midnight',
    });
    expect(profile.fourPillars.year).toBeTruthy();
    expect(profile.fourPillars.month).toBeTruthy();
    expect(profile.fourPillars.day).toBeTruthy();
    expect(profile.fourPillars.hour).toBeNull();
    expect(profile.birthTime).toBeNull();
  });

  it('supports day-master-only mode without fabricating four pillars', () => {
    const profile = createDayMasterProfile('fixture', '辛', 'Asia/Taipei');
    expect(profile.source).toBe('day-master-only');
    expect(Object.values(profile.fourPillars)).toEqual([null, null, null, null]);
  });

  it('uses IANA history to reject a DST gap and choose the earlier instant in a fold', () => {
    expect(() => resolveCivilInstant('2026-03-08', '02:30', 'America/New_York')).toThrow(/不存在/);
    expect(resolveCivilInstant('2026-11-01', '01:30', 'America/New_York').toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });
});

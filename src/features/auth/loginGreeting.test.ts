import { describe, expect, it, beforeEach } from 'vitest';
import {
  MAX_LOGIN_DISPLAY_NAME,
  commitLoginGreeting,
  ensureLoginGreeting,
  formatLoginGreeting,
  getLoginGreetingName,
  greetingPeriodFor,
  loginGreetingById,
  normalizeLoginDisplayName,
  pickLoginGreeting,
  resetLoginGreetingForTests,
  shouldPrefillLoginDisplayName,
} from './loginGreeting';

const at = (hour: number) => new Date(2026, 10, 29, hour, 30, 0);

describe('normalizeLoginDisplayName', () => {
  it('trims, collapses whitespace and keeps CJK / Japanese / Latin names', () => {
    expect(normalizeLoginDisplayName('  小月  ')).toBe('小月');
    expect(normalizeLoginDisplayName('  Shuri   Moon ')).toBe('Shuri Moon');
    expect(normalizeLoginDisplayName('さくら')).toBe('さくら');
    expect(normalizeLoginDisplayName('月  潮')).toBe('月 潮');
  });

  it('drops control and bidi characters', () => {
    expect(normalizeLoginDisplayName('月\u0000潮\u202E')).toBe('月潮');
    expect(normalizeLoginDisplayName('\u2066Shuri\u2069')).toBe('Shuri');
  });

  it('caps the name at 24 graphemes', () => {
    const long = '一二三四五六七八九十'.repeat(4);
    expect([...normalizeLoginDisplayName(long)]).toHaveLength(MAX_LOGIN_DISPLAY_NAME);
    expect(normalizeLoginDisplayName('👩‍🚀'.repeat(30))).toBe('👩‍🚀'.repeat(MAX_LOGIN_DISPLAY_NAME));
  });

  it('returns empty for non-strings and blank input', () => {
    expect(normalizeLoginDisplayName(undefined)).toBe('');
    expect(normalizeLoginDisplayName('   ')).toBe('');
  });
});

describe('shouldPrefillLoginDisplayName', () => {
  it('rejects the exact legacy seed default and empty names', () => {
    expect(shouldPrefillLoginDisplayName('shuri')).toBe(false);
    expect(shouldPrefillLoginDisplayName('  shuri ')).toBe(false);
    expect(shouldPrefillLoginDisplayName('')).toBe(false);
  });

  it('accepts a real chosen name, including a capitalised spelling', () => {
    expect(shouldPrefillLoginDisplayName('Shuri')).toBe(true);
    expect(shouldPrefillLoginDisplayName('小月')).toBe(true);
    expect(shouldPrefillLoginDisplayName('Shuri Moon')).toBe(true);
  });
});

describe('greetingPeriodFor', () => {
  it('maps device hours to the documented buckets', () => {
    expect(greetingPeriodFor(at(2))).toBe('late-night');
    expect(greetingPeriodFor(at(5))).toBe('early-morning');
    expect(greetingPeriodFor(at(9))).toBe('morning');
    expect(greetingPeriodFor(at(14))).toBe('afternoon');
    expect(greetingPeriodFor(at(20))).toBe('evening');
    expect(greetingPeriodFor(at(23))).toBe('late-night');
  });
});

describe('formatLoginGreeting', () => {
  it('formats with and without a name, never doubling punctuation', () => {
    const welcome = loginGreetingById('welcome-back')!;
    expect(formatLoginGreeting(welcome, ' 小月 ')).toBe('歡迎回來，小月。');
    expect(formatLoginGreeting(welcome, '')).toBe('歡迎回來。');
    expect(formatLoginGreeting(welcome, 'Shuri.')).toBe('歡迎回來，Shuri。');
    expect(formatLoginGreeting(welcome, '   ')).toBe('歡迎回來。');
  });
});

describe('session greeting', () => {
  beforeEach(() => resetLoginGreetingForTests());

  it('keeps the committed sentence for the whole page session', () => {
    const first = pickLoginGreeting(at(9), () => 0);
    commitLoginGreeting(first, '小月');
    expect(ensureLoginGreeting(at(20), () => 0.99)).toBe(first);
    expect(ensureLoginGreeting(at(3), () => 0.5)).toBe(first);
  });

  it('never repeats the previous committed sentence on the next preview', () => {
    const first = pickLoginGreeting(at(9), () => 0);
    commitLoginGreeting(first, 'Shuri');
    const second = pickLoginGreeting(at(9), () => 0);
    expect(second.id).not.toBe(first.id);
  });

  it('a preview alone does not consume the previous sentence', () => {
    const first = pickLoginGreeting(at(9), () => 0);
    commitLoginGreeting(first, '');
    expect(pickLoginGreeting(at(9), () => 0).id).not.toBe(first.id);
    // Two previews before a commit may repeat; only a commit advances lastId.
    const a = pickLoginGreeting(at(9), () => 0.2);
    const b = pickLoginGreeting(at(9), () => 0.2);
    expect(a.id).toBe(b.id);
  });

  it('only offers time-appropriate pools', () => {
    for (const hour of [2, 6, 9, 14, 20]) {
      resetLoginGreetingForTests();
      const greeting = pickLoginGreeting(at(hour), () => 0);
      const period = greetingPeriodFor(at(hour));
      expect(greeting.periods.includes('general') || greeting.periods.includes(period)).toBe(true);
    }
  });

  it('freezes the session name, including an intentionally empty one', () => {
    const greeting = pickLoginGreeting(at(9), () => 0);
    expect(getLoginGreetingName()).toBeUndefined();
    commitLoginGreeting(greeting, '  小月  ');
    expect(getLoginGreetingName()).toBe('小月');
    commitLoginGreeting(greeting, '');
    expect(getLoginGreetingName()).toBe('');
  });
});

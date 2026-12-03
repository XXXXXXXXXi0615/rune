import { describe, expect, test } from 'vitest';
import {
  DAILY_DAYS_CAP, DAILY_MODEL_VERSION, DAILY_RECORD_VERSION, commitDailyRecord, emptyDailyRecord,
  pruneDays, serializeDailyRecord, validateDailyRecord, type DailyDay, type DailyRecord,
} from './dailyRecord';

const ZONE = 'Asia/Taipei';
const SIG = 'sig-test';
const DAY_MS = 86_400_000;
const base = Date.UTC(2026, 10, 23, 4);
const day = (index: number, identities: string[] = [`id-${index}`]): DailyDay => ({
  dayKey: new Date(base + index * DAY_MS).toISOString().slice(0, 10),
  assignedAtMs: base + index * DAY_MS,
  supply: 'full',
  identityKeys: identities,
  sourceVersions: identities.map(() => 'v1'),
});
// Sanity: the day key must match the frozen zone (Taipei = UTC+8, 12:00 local).
const taipeiDay = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(base);
const fixedDay = (index: number): DailyDay => ({
  dayKey: new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(base + index * DAY_MS),
  assignedAtMs: base + index * DAY_MS, supply: 'full', identityKeys: [`id-${index}`], sourceVersions: ['v1'],
});

describe('daily record', () => {
  test('round-trips an empty record', () => {
    const record = emptyDailyRecord(ZONE, SIG);
    const bytes = serializeDailyRecord(record);
    const checked = validateDailyRecord(bytes);
    expect(checked.ok).toBe(true);
    expect(bytes).toContain(`"version":${DAILY_RECORD_VERSION}`);
    expect(taipeiDay).toBe('2026-11-23');
  });

  test('accepts exactly the whitelist and refuses anything else', () => {
    const record = { ...emptyDailyRecord(ZONE, SIG), days: [fixedDay(0)] };
    const good = serializeDailyRecord(record);
    expect(validateDailyRecord(good).ok).toBe(true);
    expect(validateDailyRecord(good.replace(`"revision":0`, `"revision":0,"extra":1`))).toMatchObject({ ok: false, problem: 'unknown-field' });
    expect(validateDailyRecord(good.replace(`"version":1`, `"version":2`))).toMatchObject({ ok: false, problem: 'unsupported-version' });
    expect(validateDailyRecord(good.replace(DAILY_MODEL_VERSION, 'other-model'))).toMatchObject({ ok: false, problem: 'invalid-model' });
    expect(validateDailyRecord('{"version":1') ).toMatchObject({ ok: false, problem: 'corrupt-json' });
    expect(validateDailyRecord(null)).toMatchObject({ ok: false, problem: 'corrupt-json' });
  });

  test('refuses duplicate days, duplicate identities, day/zone mismatch and quota overflow', () => {
    const dupeDay = { ...emptyDailyRecord(ZONE, SIG), days: [fixedDay(0), fixedDay(0)] };
    expect(validateDailyRecord(serializeDailyRecord(dupeDay))).toMatchObject({ ok: false, problem: 'duplicate-day' });
    const dupeIdentity = { ...emptyDailyRecord(ZONE, SIG), days: [fixedDay(0), { ...fixedDay(1), identityKeys: ['id-0'], sourceVersions: ['v1'] }] };
    expect(validateDailyRecord(serializeDailyRecord(dupeIdentity))).toMatchObject({ ok: false, problem: 'duplicate-identity' });
    const shifted = { ...emptyDailyRecord(ZONE, SIG), days: [{ ...fixedDay(0), assignedAtMs: base + 12 * 3_600_000 }] };
    expect(validateDailyRecord(serializeDailyRecord(shifted))).toMatchObject({ ok: false, problem: 'day-zone-mismatch' });
    const over = { ...emptyDailyRecord(ZONE, SIG), days: [{ ...fixedDay(0), identityKeys: ['a', 'b', 'c', 'd', 'e', 'f'], sourceVersions: Array(6).fill('v1') }] };
    expect(validateDailyRecord(serializeDailyRecord(over))).toMatchObject({ ok: false, problem: 'quota-exceeded' });
  });

  test('prunes the oldest days but never the issued identities', () => {
    const days = Array.from({ length: DAILY_DAYS_CAP + 5 }, (_, index) => day(index));
    const pruned = pruneDays(days);
    expect(pruned).toHaveLength(DAILY_DAYS_CAP);
    expect(pruned[0].dayKey).toBe(days[5].dayKey);
    expect(pruned.at(-1)?.dayKey).toBe(days.at(-1)?.dayKey);
  });

  test('commit: fresh missing key writes; unchanged and adopted and refused are distinct', () => {
    const empty = emptyDailyRecord(ZONE, SIG);
    const next = { ...empty, days: [fixedDay(0)] };
    const store = { bytes: null as string | null };
    const first = commitDailyRecord({ store, base: empty, next });
    expect(first.outcome).toBe('written');
    expect(first.record.revision).toBe(1);
    expect(store.bytes).toBe(serializeDailyRecord(first.record));

    const second = commitDailyRecord({ store: { bytes: store.bytes }, base: first.record, next: first.record });
    expect(second.outcome).toBe('unchanged');

    const stale = { bytes: store.bytes };
    const adopted = commitDailyRecord({ store: stale, base: empty, next });
    expect(adopted.outcome).toBe('adopted-other-tab');
    expect(adopted.record.days).toHaveLength(1);

    const corrupt = { bytes: '{"version":1' };
    const refused = commitDailyRecord({ store: corrupt, base: empty, next });
    expect(refused.outcome).toBe('external-change');
    expect(corrupt.bytes).toBe('{"version":1');
  });

  test('a non-fresh base with a missing key is an external change', () => {
    const record: DailyRecord = { ...emptyDailyRecord(ZONE, SIG), revision: 3, days: [fixedDay(0)] };
    const store = { bytes: null as string | null };
    expect(commitDailyRecord({ store, base: record, next: record }).outcome).toBe('external-change');
    expect(store.bytes).toBeNull();
  });

  test('semantically equal bytes commit even when formatted or ordered differently', () => {
    const base: DailyRecord = { ...emptyDailyRecord(ZONE, SIG), revision: 3, days: [fixedDay(0)] };
    const formatted = JSON.stringify({ version: DAILY_RECORD_VERSION, state: JSON.parse(serializeDailyRecord(base)).state }, null, 2);
    expect(formatted).not.toBe(serializeDailyRecord(base));
    const next = { ...base, days: [fixedDay(0), fixedDay(1)] };
    const store = { bytes: formatted as string | null };
    const result = commitDailyRecord({ store, base, next });
    expect(result.outcome).toBe('written');
    expect(result.record.revision).toBe(4);
    expect(result.record.days).toHaveLength(2);
    expect(store.bytes).toBe(serializeDailyRecord(result.record));
  });
});

import { describe, expect, it } from 'vitest';
import type { JournalEntry } from '@/types';
import { projectDailyLogLibrary } from './dailyLogLibrary';

const today = '2026-10-21';
const record = (id: string, date: string, patch: Partial<JournalEntry> = {}): JournalEntry => ({
  id,
  purpose: 'daily-log',
  kind: 'diary',
  author: 'user',
  origin: 'user',
  source: 'manual',
  access: 'private',
  aiAccess: 'private',
  occurredOn: date,
  createdAt: `${date}T01:00:00Z`,
  updatedAt: `${date}T01:00:00Z`,
  content: id,
  tags: [],
  attachments: [],
  favorite: false,
  pinned: false,
  archived: false,
  ...patch,
});

describe('Daily Log Library projection', () => {
  it('shows one deterministic canonical primary per active date in descending date order', () => {
    const ordinary = record('ordinary', today, { purpose: undefined });
    const projection = projectDailyLogLibrary([
      ordinary,
      record('newer-id', '2026-10-20', { createdAt: '2026-10-20T02:00:00Z' }),
      record('primary-id', '2026-10-20', { createdAt: '2026-10-20T01:00:00Z' }),
      record('today', today),
    ], today);

    expect(projection.rows.map(row => row.id)).toEqual(['today', 'primary-id']);
    expect(projection.rows[1]).toMatchObject({ date: '2026-10-20', duplicates: true });
    expect(projection.rows[1].entry).not.toBe(ordinary);
  });

  it('keeps archived primaries discoverable and excludes tombstone-only dates without mutation', () => {
    const entries = [
      record('archived', '2026-10-19', { archived: true }),
      record('deleted', '2026-10-18', { deletedAt: 1, purgeAt: 9999999999999 }),
    ];
    const before = structuredClone(entries);
    const projection = projectDailyLogLibrary(entries, today);

    expect(projection.rows).toHaveLength(1);
    expect(projection.rows[0]).toMatchObject({ id: 'archived', archived: true });
    expect(entries).toEqual(before);
  });

  it('fails closed for invalid and future canonical dates and never exposes them as rows', () => {
    const projection = projectDailyLogLibrary([
      record('invalid', '2026-02-30'),
      record('future', '2026-10-22'),
      record('safe', '2026-10-20'),
    ], today);

    expect(projection.rows.map(row => row.id)).toEqual(['safe']);
    expect(projection.anomalyCount).toBe(2);
  });
});

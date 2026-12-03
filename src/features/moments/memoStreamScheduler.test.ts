import { expect, it } from 'vitest';
import { createMemoStreamSchedule } from './memoStreamScheduler';
it('measured trailing clearance prevents overlap and simultaneous record replay', () => {
  const schedule = createMemoStreamSchedule(Array.from({ length: 12 }, (_, i) => ({ id: String(i), width: 70 + i * 13 })), 360, 2);
  for (let frame = 0; frame < 5000; frame++) {
    const active = schedule.advance(.05);
    expect(new Set(active.map(p => p.id)).size).toBe(active.length);
    for (const lane of [0, 1]) {
      const row = active.filter(p => p.lane === lane).sort((a, b) => a.x - b.x);
      for (let i = 1; i < row.length; i++) expect(row[i].x - (row[i - 1].x + row[i - 1].width)).toBeGreaterThanOrEqual(23.99);
    }
  }
});
it('fewer records than lanes do not duplicate or fabricate records', () => {
  const schedule = createMemoStreamSchedule([{ id: 'only', width: 120 }], 360, 3);
  for (let i = 0; i < 1000; i++) expect(schedule.advance(.05).map(p => p.id)).toEqual(['only']);
});

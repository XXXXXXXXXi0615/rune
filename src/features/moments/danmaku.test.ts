import { describe, expect, it } from 'vitest';
import { assignDanmakuRow, withDanmakuRows, type DanmakuMessage } from '@/types/danmaku';

const message = (id: string, row?: 0 | 1 | 2): DanmakuMessage => ({ id, content: id, color: '#fffcf6', size: 'md', createdAt: '2026-10-10T00:00:00.000Z', row });

describe('danmaku row allocation', () => {
  it('seeds lanes evenly, round-robin, without leaving gaps', () => {
    const seeded = withDanmakuRows(['a', 'b', 'c', 'd', 'e'].map((id) => message(id)));
    expect(seeded.map((item) => item.row)).toEqual([0, 1, 2, 0, 1]);
  });

  it('always returns the lane holding the fewest messages', () => {
    expect(assignDanmakuRow([])).toBe(0);
    expect(assignDanmakuRow([message('a', 0), message('b', 0)])).toBe(1);
    expect(assignDanmakuRow([message('a', 0), message('b', 0), message('c', 1)])).toBe(2);
    expect(assignDanmakuRow([message('a', 0), message('b', 1), message('c', 2)])).toBe(0);
  });

  it('keeps an explicitly assigned lane', () => {
    expect(withDanmakuRows([message('a', 2)])[0].row).toBe(2);
  });
});

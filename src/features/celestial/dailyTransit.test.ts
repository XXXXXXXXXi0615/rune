import { describe, expect, it } from 'vitest';
import { HEAVENLY_STEMS } from '@/calendar/core';
import { calculateDailyTransit, type TenGod } from './dailyTransit';

const EXPECTED: Record<string, readonly TenGod[]> = {
  甲: ['比肩','劫財','食神','傷官','偏財','正財','七殺','正官','偏印','正印'],
  乙: ['劫財','比肩','傷官','食神','正財','偏財','正官','七殺','正印','偏印'],
  丙: ['偏印','正印','比肩','劫財','食神','傷官','偏財','正財','七殺','正官'],
  丁: ['正印','偏印','劫財','比肩','傷官','食神','正財','偏財','正官','七殺'],
  戊: ['七殺','正官','偏印','正印','比肩','劫財','食神','傷官','偏財','正財'],
  己: ['正官','七殺','正印','偏印','劫財','比肩','傷官','食神','正財','偏財'],
  庚: ['偏財','正財','七殺','正官','偏印','正印','比肩','劫財','食神','傷官'],
  辛: ['正財','偏財','正官','七殺','正印','偏印','劫財','比肩','傷官','食神'],
  壬: ['食神','傷官','偏財','正財','七殺','正官','偏印','正印','比肩','劫財'],
  癸: ['傷官','食神','正財','偏財','正官','七殺','正印','偏印','劫財','比肩'],
};

describe('deterministic daily transit ten-god matrix', () => {
  for (const dayMaster of HEAVENLY_STEMS) {
    for (const [index, transitStem] of HEAVENLY_STEMS.entries()) {
      it(`${dayMaster} day master × ${transitStem} transit`, () => {
        expect(calculateDailyTransit(dayMaster, transitStem).tenGod).toBe(EXPECTED[dayMaster][index]);
      });
    }
  }

  it('rejects non-stem input', () => {
    expect(() => calculateDailyTransit('子', '甲')).toThrow(RangeError);
  });
});

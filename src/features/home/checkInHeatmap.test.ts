import { describe, expect, it } from 'vitest';
import { buildCheckInYear, checkInHeatmapStatus, checkInHistoryTime, heatmapKeyboardIndex, indexCheckInRecords } from './checkInHeatmap';
import type { CheckInRecord } from '@/features/tideclock/types';
const record = (patch: Partial<CheckInRecord> = {}): CheckInRecord => ({
  id: 'original', date: '2026-01-01', kind: 'clock_in', status: 'completed', clockInAt: '2026-01-01T09:17:42', clockOutAt: null,
  isLate: false, graceMinutesUsed: 0, report: { sleepOk: true, mainTask: '閱讀', curfewNote: '既有備註' }, makeupReason: null,
  moonDewAwarded: 2, ticketNumber: 'existing-ticket', createdAt: '2026-01-01T09:17:42', updatedAt: '2026-01-01T09:17:42', ...patch,
});
describe('Daily Status year heatmap — read-only projection', () => {
  it.each([2023, 2024, 2026, 2028, 2032, 2100])('maps every local date exactly once in %i', year => {
    const days = buildCheckInYear(year);
    const count = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 366 : 365;
    expect(days).toHaveLength(count);
    expect(new Set(days.map(d => d.dateKey)).size).toBe(count);
    expect(days[0].dateKey).toBe(`${year}-01-01`);
    expect(days.at(-1)?.dateKey).toBe(`${year}-12-31`);
    expect(days.every((d, i) => d.column === Math.floor(i / 7) && d.row === i % 7 && d.column < 53)).toBe(true);
    expect(days.filter(d => d.date.getDate() === 1)).toHaveLength(12);
    for (let i = 1; i < days.length; i++) {
      const previous = new Date(days[i-1].date); previous.setDate(previous.getDate()+1);
      expect(+days[i].date).toBe(+previous);
    }
  });
  it.each(['Asia/Shanghai', 'America/Los_Angeles', 'Pacific/Auckland'])('has no UTC shift across month/year/DST in %s', timezone => {
    const prior = process.env.TZ; process.env.TZ = timezone;
    try {
      const days = buildCheckInYear(2026);
      expect(days[0].dateKey).toBe('2026-01-01');
      expect(days[31].dateKey).toBe('2026-02-01');
      expect(days.at(-1)?.dateKey).toBe('2026-12-31');
      expect(days.every(d => d.date.getHours() === 0)).toBe(true);
    } finally { process.env.TZ = prior; }
  });
  it('looks up canonical clock-in references without copying or mutating history', () => {
    const checkin = record(); const records = [record({ id: 'out', kind: 'clock_out' }), checkin];
    const before = JSON.stringify(records); const index = indexCheckInRecords(records);
    expect(index.get(checkin.date)).toBe(checkin); expect(index.size).toBe(1);
    checkInHeatmapStatus(checkin.date, '2026-11-05', index.get(checkin.date));
    expect(JSON.stringify(records)).toBe(before);
  });
  it('distinguishes reported, missed, pending, absent and future dates', () => {
    expect(checkInHeatmapStatus('2026-01-01', '2026-11-05', record()).reported).toBe(true);
    expect(checkInHeatmapStatus('2026-01-01', '2026-11-05', record({status:'late'})).label).toContain('遲到');
    for (const r of [undefined, record({status:'pending'}), record({status:'makeup_required'})]) expect(checkInHeatmapStatus('2026-01-01','2026-11-05',r)).toMatchObject({kind:'empty',label:'當日沒有簽到紀錄'});
    expect(checkInHeatmapStatus('2026-12-31','2026-11-05',record({date:'2026-12-31'}))).toMatchObject({kind:'future',reported:false,label:'尚未到來'});
  });
  it('uses only real receipt time; missing timestamps stay explicitly missing', () => {
    expect(checkInHistoryTime(record())).toBe('09:17:42');
    expect(checkInHistoryTime(record({clockInAt:null}))).toBeNull();
    expect(checkInHistoryTime(record({clockInAt:'invalid'}))).toBeNull();
  });
  it('supports spatial arrow navigation with clamped year boundaries', () => {
    expect(heatmapKeyboardIndex(31,'ArrowLeft',365)).toBe(24);
    expect(heatmapKeyboardIndex(31,'ArrowRight',365)).toBe(38);
    expect(heatmapKeyboardIndex(31,'ArrowUp',365)).toBe(30);
    expect(heatmapKeyboardIndex(31,'ArrowDown',365)).toBe(32);
    expect(heatmapKeyboardIndex(31,'Home',365)).toBe(28);
    expect(heatmapKeyboardIndex(31,'End',365)).toBe(34);
    expect(heatmapKeyboardIndex(31,'Home',365,true)).toBe(0);
    expect(heatmapKeyboardIndex(31,'End',365,true)).toBe(364);
    expect(heatmapKeyboardIndex(0,'ArrowLeft',365)).toBe(0);
    expect(heatmapKeyboardIndex(365,'ArrowDown',366)).toBe(365);
  });
});

import { buildCheckInMonth, getCellState, checkInStartDate } from './checkInHeatmap';
describe('calendar projection boundaries', () => {
  it('hides all dates before first real check-in, including empty history', () => {
    expect(checkInStartDate([record({status:'makeup_required'}), record({kind:'clock_out'})])).toBeNull();
    expect(getCellState('2026-11-05','2026-11-05',null)).toBe('beforeStart');
    const start = checkInStartDate([record({date:'2026-10-29'}), record({date:'2026-01-01',status:'makeup_required'})]);
    expect(start).toBe('2026-10-29');
    expect(getCellState('2026-10-28','2026-11-05',start)).toBe('beforeStart');
    expect(getCellState(start!,'2026-11-05',start,record())).toBe('done');
    expect(getCellState('2026-10-30','2026-11-05',start)).toBe('missed');
    expect(getCellState('2026-11-05','2026-11-05',start,record())).toBe('today');
    expect(getCellState('2026-11-06','2026-11-05',start)).toBe('upcoming');
  });
  it('handles year boundaries and leap days in local dates', () => {
    expect(getCellState('2025-12-31','2026-01-02','2026-01-01')).toBe('beforeStart');
    expect(getCellState('2026-01-01','2026-01-02','2025-12-31')).toBe('missed');
    expect(buildCheckInMonth(2024,1,1).filter(Boolean)).toHaveLength(29);
    expect(buildCheckInMonth(2100,1,1).filter(Boolean)).toHaveLength(28);
    expect(buildCheckInMonth(2024,1,1)).toContain('2024-02-29');
  });
  it.each([0,1] as const)('aligns all twelve months with week start %i', weekStart => {
    for(let month=0;month<12;month++) {
      const cells=buildCheckInMonth(2026,month,weekStart);
      expect(cells.findIndex(Boolean)).toBe((new Date(2026,month,1).getDay()-weekStart+7)%7);
      expect(cells.length%7).toBe(0);
      expect(new Set(cells.filter(Boolean)).size).toBe(new Date(2026,month+1,0).getDate());
    }
  });
});

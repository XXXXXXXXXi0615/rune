import { describe, expect, it } from 'vitest';
import { deriveCheckInDayPresentation } from './checkInDayPresentation';
import type { CheckInRecord } from './types';

const record = (patch: Partial<CheckInRecord> = {}): CheckInRecord => ({
  id: 'today',
  date: '2026-10-02',
  kind: 'clock_in',
  status: 'completed',
  clockInAt: '2026-10-02T02:16:00',
  clockOutAt: null,
  isLate: false,
  graceMinutesUsed: 0,
  report: null,
  makeupReason: null,
  moonDewAwarded: 0,
  ticketNumber: 'TC-1',
  createdAt: '2026-10-02T02:16:00',
  updatedAt: '2026-10-02T02:16:00',
  ...patch,
});

describe('deriveCheckInDayPresentation', () => {
  const now = new Date(2026, 9, 2, 14, 26);

  it('uses an open circle and current time before check-in', () => {
    expect(deriveCheckInDayPresentation([], now)).toMatchObject({
      reported: false,
      marker: '○',
      statusLabel: '今日未簽到',
      timeLabel: '14:26',
    });
  });

  it('uses the receipt and receipt time after check-in', () => {
    expect(deriveCheckInDayPresentation([record()], now)).toMatchObject({
      reported: true,
      marker: '✓',
      statusLabel: '今日已簽到',
      timeLabel: '02:16',
    });
  });

  it('does not treat a missed placeholder as a successful report', () => {
    expect(deriveCheckInDayPresentation([record({ status: 'makeup_required', clockInAt: null })], now)).toMatchObject({
      reported: false,
      marker: '○',
      statusLabel: '今日未簽到',
      timeLabel: '14:26',
    });
  });

  it('does not carry yesterday receipt into the next local day', () => {
    expect(deriveCheckInDayPresentation([record({ date: '2026-10-01' })], now)).toMatchObject({
      reported: false,
      marker: '○',
      statusLabel: '今日未簽到',
    });
  });
});

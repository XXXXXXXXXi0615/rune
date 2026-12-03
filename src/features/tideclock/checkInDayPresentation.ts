import { toLocalDateString } from '@/utils/date';
import type { CheckInRecord } from './types';

export interface CheckInDayPresentation {
  dateKey: string;
  record?: CheckInRecord;
  reported: boolean;
  statusLabel: '今日未簽到' | '今日已簽到';
  marker: '○' | '✓';
  timeLabel: string;
}

export function formatCheckInClock(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '--:--';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Single presentation contract for today's canonical clock-in record.
 * A missed placeholder is still unreported; completed and late receipts are
 * reported. Pending uses the current clock, while reported uses receipt time.
 */
export function deriveCheckInDayPresentation(
  records: CheckInRecord[],
  now = new Date(),
): CheckInDayPresentation {
  const dateKey = toLocalDateString(now);
  const record = records.find((item) => item.kind === 'clock_in' && item.date === dateKey);
  const reported = record?.status === 'completed' || record?.status === 'late';
  const receiptTime = record?.clockInAt || record?.createdAt;

  return {
    dateKey,
    record,
    reported,
    statusLabel: reported ? '今日已簽到' : '今日未簽到',
    marker: reported ? '✓' : '○',
    timeLabel: reported && receiptTime ? formatCheckInClock(receiptTime) : formatCheckInClock(now),
  };
}

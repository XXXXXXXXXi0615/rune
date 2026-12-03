import { t } from '@/i18n';
/** Presentation-only vocabulary; never used for storage or domain identifiers. */
export const RESPONSE_COPY = {
  title: 'DAILY CHECK-IN', shortDone: t('checkin.done', 'zh-TW'), shortPending: t('checkin.shortPending', 'zh-TW'), calendar: t('checkin.history', 'zh-TW'), done: t('checkin.todayDone', 'zh-TW'), pending: t('checkin.todayMissing', 'zh-TW'),
  action: t('checkin.action', 'zh-TW'), submitting: t('checkin.submitting', 'zh-TW'), time: t('checkin.time', 'zh-TW'), now: t('checkin.now', 'zh-TW'),
  month: t('checkin.monthly', 'zh-TW'), streak: t('checkin.streak', 'zh-TW'), missed: '漏簽', received: t('checkin.received', 'zh-TW'),
  discard: '心境有尚未儲存的修改。確定放棄修改並離開？',
  clear: '確定清除這一天的心境紀錄？簽到紀錄不會受到影響。',
} as const;
export const PROTOCOL_SPRING = { type: 'spring' as const, stiffness: 320, damping: 34, mass: .9 };
export const MOOD_TRAVEL = 160;
export function resistMoodPosition(position: number): number {
  const edge = Math.max(0, Math.min(MOOD_TRAVEL, position));
  const excess = position - edge;
  return edge + Math.sign(excess) * 48 * (1 - Math.exp(-Math.abs(excess) / 120));
}
export function moodSnap(position: number, velocity: number): number {
  return position + velocity * .18 >= MOOD_TRAVEL / 2 ? MOOD_TRAVEL : 0;
}

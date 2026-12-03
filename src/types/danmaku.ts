export interface DanmakuMessage {
  id: string;
  content: string;
  /** hex color, e.g. '#fffcf6' */
  color: string;
  size: 'sm' | 'md';
  /** ISO string */
  createdAt: string;
  /** system-assigned lane, 0-2 */
  row?: 0 | 1 | 2;
}

export const DANMAKU_ROWS = 3;

/** Picks the lane currently holding the fewest messages. */
export function assignDanmakuRow(messages: DanmakuMessage[]): 0 | 1 | 2 {
  const counts = [0, 1, 2].map((row) => messages.filter((message) => message.row === row).length);
  return counts.indexOf(Math.min(...counts)) as 0 | 1 | 2;
}

/** Round-robin seed lanes for a fresh list. */
export function withDanmakuRows(messages: DanmakuMessage[]): DanmakuMessage[] {
  return messages.reduce<DanmakuMessage[]>((acc, message) => [...acc, { ...message, row: message.row ?? assignDanmakuRow(acc) }], []);
}

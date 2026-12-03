import type { CalendarAuthor } from '@/types';

/** Legacy canvas archive schema. No production renderer or writer. */
export type LegacyCalendarCanvasElementType = 'photo' | 'sticker';
export interface LegacyCalendarCanvasElement {
  id: string;
  dateKey: string;
  type: LegacyCalendarCanvasElementType;
  assetId?: string;
  stickerId?: 'crescent' | 'tide-wave' | 'star' | 'pearl' | 'stamp' | 'tape' | 'doodle';
  frame?: 'plain' | 'polaroid';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  createdBy: Exclude<CalendarAuthor, 'auto'>;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface LegacyCalendarCanvasRevision { dateKey: string; contentRevision: number }
export interface LegacyCalendarCanvasSnapshot {
  dateKey: string;
  assetId: string;
  contentRevision: number;
  renderedRevision: number;
  renderedAt: number;
  width: number;
  height: number;
  mimeType: 'image/png' | 'image/webp';
  renderError?: string;
}


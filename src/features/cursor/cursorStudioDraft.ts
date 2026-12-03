export type CursorStudioTab = 'simulate' | 'cut' | 'motion';
export type CursorDraftState = 'default' | 'pointer' | 'wait';

export interface CursorDraftFrame {
  url: string;
  file: File;
  width: number;
  height: number;
  hotspotX: number;
  hotspotY: number;
}

/** Frames loaded from 裁切 into 模擬 as a preview. Not installed until the user confirms. */
export type CursorPendingFrames = Partial<Record<Exclude<CursorDraftState, 'default'>, CursorDraftFrame>> & {
  default: CursorDraftFrame;
};

export interface CursorMotionFrame {
  url: string;
  hotspotX: number;
  hotspotY: number;
  width: number;
  height: number;
}

export type CursorMotionFrames = Record<CursorDraftState, CursorMotionFrame>;

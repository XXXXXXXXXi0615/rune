export type JudgeResult = 'known' | 'unknown';
export type WordStatus = 'new' | JudgeResult;
export interface Word {
  readonly id: string;
  readonly lang: 'en' | 'ja';
  readonly word: string;
  readonly reading: string;
  readonly phonetic: string;
  readonly meaning: string;
  readonly example: string;
  readonly exampleZh: string;
  readonly starred: boolean;
  readonly status: WordStatus;
  readonly today: boolean;
}
export interface Folder { readonly id: string; readonly label: string; readonly words: readonly Word[] }
export interface FinishSummary { readonly total: number; readonly known: number; readonly unknown: number; readonly unknownIds: readonly string[] }
export interface StudyCallbacks {
  onJudge: (wordId: string, result: JudgeResult) => boolean | void;
  onStar: (wordId: string, starred: boolean) => boolean | void;
  onUndo?: (wordId: string, previousStatus: WordStatus) => boolean | void;
  onFinish?: (summary: FinishSummary) => boolean | void;
}

import { selectDueCount, selectFavorites, selectTodayVocabulary } from '@/store/useMoonLexStore';
import type { VocabularyEntry, VocabularyPracticeRecord } from '../types';
import type { Folder, JudgeResult, Word } from './types';
import { zhHant as t } from './i18n/zh-Hant';

export type PracticeInput = Pick<VocabularyPracticeRecord, 'vocabularyId' | 'result' | 'mode' | 'reviewedAt'>;
export interface PendingJudgment { readonly wordId: string; readonly result: JudgeResult; readonly reviewedAt: number }
export function toPracticeInput(judgment: PendingJudgment): PracticeInput {
  return { vocabularyId: judgment.wordId, result: judgment.result === 'known' ? 'good' : 'again', mode: 'flip', reviewedAt: judgment.reviewedAt };
}
export function toWord(entry: VocabularyEntry): Word {
  return { id: entry.id, lang: entry.language, word: entry.term, reading: entry.reading ?? '', phonetic: entry.phonetic ?? '', meaning: entry.meanings.join(' · '), example: entry.example ?? '', exampleZh: entry.exampleTranslation ?? '', starred: entry.favorite, status: entry.mastery === 'new' ? 'new' : entry.mastery === 'learning' ? 'unknown' : 'known', today: false };
}
/** Keep Phase 1A's actual due owner; the standalone SRS is not wired to this store. */
export function deriveStoreFolders(entries: VocabularyEntry[], practiceRecords: VocabularyPracticeRecord[], now: number): Folder[] {
  const state = { entries, practiceRecords };
  const due = entries.filter(entry => selectDueCount({ entries: [entry], practiceRecords }, now) === 1);
  return [
    { id: 'today', label: t.folders.today, words: selectTodayVocabulary(state, now).map(entry => ({ ...toWord(entry), today: true })) },
    { id: 'starred', label: t.folders.starred, words: selectFavorites(state).map(toWord) },
    { id: 'review', label: t.folders.review, words: due.map(toWord) },
    { id: 'all', label: t.folders.all, words: entries.map(toWord) },
    { id: 'en', label: t.folders.en, words: entries.filter(entry => entry.language === 'en').map(toWord) },
    { id: 'ja', label: t.folders.ja, words: entries.filter(entry => entry.language === 'ja').map(toWord) },
  ];
}
/** Only this uncommitted slot is undoable; never delete/rewrite append-only records. */
export function createJudgmentBuffer(options: {
  canWrite: () => boolean;
  commit: (input: PracticeInput) => boolean;
  changed: (pending: PendingJudgment | null) => void;
}) {
  let pending: PendingJudgment | null = null;
  const flush = (): boolean => {
    if (!pending) return true;
    if (!options.canWrite()) return false;
    const job = pending;
    pending = null; // take ownership before a re-entrant pagehide/unmount can repeat it
    try {
      if (!options.commit(toPracticeInput(job))) { pending = job; return false; }
    } catch (error) { pending = job; throw error; }
    options.changed(null); return true;
  };
  return {
    get pending() { return pending; },
    judge(wordId: string, result: JudgeResult, reviewedAt: number): boolean {
      if (!options.canWrite() || !flush()) return false;
      pending = { wordId, result, reviewedAt }; options.changed(pending); return true;
    },
    undo(wordId: string): boolean {
      if (!pending || pending.wordId !== wordId || !options.canWrite()) return false;
      pending = null; options.changed(null); return true;
    },
    flush,
  };
}

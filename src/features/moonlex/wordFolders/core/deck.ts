import type { Word, WordStatus, JudgeResult, FinishSummary } from '../types';
export interface Judgment { wordId: string; result: JudgeResult; previousStatus: WordStatus; back: boolean }
export type DeckEvent = { kind: 'judge'; wordId: string; result: JudgeResult } | { kind: 'star'; wordId: string; starred: boolean } | { kind: 'undo'; wordId: string; previousStatus: WordStatus };
interface Shared { words: readonly Word[]; index: number; history: readonly Judgment[]; stars: Readonly<Record<string, boolean>>; statuses: Readonly<Record<string, WordStatus>>; event: DeckEvent | null; serial: number; round: number }
export type DeckState = Shared & (
  { kind: 'ready' | 'dragging'; back: boolean } |
  { kind: 'settling'; back: boolean; dx: number } |
  { kind: 'flipping'; back: boolean; pending: JudgeResult | null } |
  { kind: 'flying'; back: boolean; result: JudgeResult; pending: JudgeResult | null } |
  { kind: 'done'; back: false }
);
export type DeckAction = { type: 'flip' | 'flip-end' | 'fly-end' | 'drag-start' | 'settle-end' | 'undo' | 'star' | 'retry' | 'retry-unknown' } | { type: 'judge'; result: JudgeResult } | { type: 'settle'; dx: number };
export function createDeck(words: readonly Word[], round = 0): DeckState {
  return { kind: words.length ? 'ready' : 'done', words: words.map(w => ({ ...w })), index: 0, history: [], back: false, stars: Object.fromEntries(words.map(w => [w.id, w.starred])), statuses: Object.fromEntries(words.map(w => [w.id, w.status])), event: null, serial: 0, round };
}
export const currentWord = (s: DeckState): Word | undefined => s.words[s.index];
export const summarize = (s: DeckState): FinishSummary => ({ total: s.words.length, known: s.history.filter(h => h.result === 'known').length, unknown: s.history.filter(h => h.result === 'unknown').length, unknownIds: s.history.filter(h => h.result === 'unknown').map(h => h.wordId) });
export function deckReducer(s: DeckState, action: DeckAction): DeckState {
  const word = currentWord(s);
  switch (action.type) {
    case 'flip': return s.kind === 'ready' && word ? { ...s, kind: 'flipping', back: !s.back, pending: null } : s;
    case 'flip-end': return s.kind === 'flipping' ? (s.pending ? { ...s, kind: 'flying', result: s.pending, pending: null } : { ...s, kind: 'ready' }) : s;
    case 'judge': {
      if (!word) return s;
      if (s.kind === 'flipping' || s.kind === 'flying') return s.pending ? s : { ...s, pending: action.result };
      return s.kind !== 'done' ? { ...s, kind: 'flying', result: action.result, pending: null } : s;
    }
    case 'fly-end': {
      if (s.kind !== 'flying' || !word) return s;
      const history = [...s.history, { wordId: word.id, result: s.result, previousStatus: s.statuses[word.id] ?? word.status, back: s.back }];
      const next = { ...s, history, index: s.index + 1, back: false, statuses: { ...s.statuses, [word.id]: s.result }, event: { kind: 'judge', wordId: word.id, result: s.result } satisfies DeckEvent, serial: s.serial + 1 };
      if (!s.words[next.index]) return { ...next, kind: 'done', back: false };
      return s.pending ? { ...next, kind: 'flying', result: s.pending, pending: null } : { ...next, kind: 'ready' };
    }
    case 'drag-start': return s.kind === 'ready' && word ? { ...s, kind: 'dragging' } : s;
    case 'settle': return s.kind === 'dragging' ? { ...s, kind: 'settling', dx: action.dx } : s;
    case 'settle-end': return s.kind === 'settling' ? { ...s, kind: 'ready' } : s;
    case 'undo': {
      if (s.kind === 'flying') return { ...s, kind: 'ready' };
      const previous = s.history[s.history.length - 1];
      if (!previous) return s;
      return { ...s, kind: 'ready', index: s.index - 1, back: previous.back, history: s.history.slice(0, -1), statuses: { ...s.statuses, [previous.wordId]: previous.previousStatus }, event: { kind: 'undo', wordId: previous.wordId, previousStatus: previous.previousStatus }, serial: s.serial + 1 };
    }
    case 'star': {
      if (!word || s.kind === 'flying') return s;
      const starred = !s.stars[word.id];
      return { ...s, stars: { ...s.stars, [word.id]: starred }, event: { kind: 'star', wordId: word.id, starred }, serial: s.serial + 1 };
    }
    case 'retry': case 'retry-unknown': {
      const ids = new Set(s.history.filter(h => h.result === 'unknown').map(h => h.wordId));
      const words = (action.type === 'retry' ? s.words : s.words.filter(w => ids.has(w.id))).map(w => ({ ...w, starred: s.stars[w.id] ?? w.starred, status: s.statuses[w.id] ?? w.status }));
      return { ...createDeck(words, s.round + 1), serial: s.serial };
    }
  }
}

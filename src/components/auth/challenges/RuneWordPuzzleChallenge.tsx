import { useState } from 'react';
import type { EntryChallengeAnswer, EntryChallengeDefinition } from '@/features/auth/entryChallenge';

type Definition = Extract<EntryChallengeDefinition, { type: 'rune-word-puzzle' }>;

export function RuneWordPuzzleChallenge({ definition, onAnswer }: { definition: Definition; onAnswer: (answer: EntryChallengeAnswer) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const choose = (id: string) => {
    if (selected.includes(id) || selected.length >= definition.answerLength) return;
    setSelected(current => [...current, id]);
  };
  const labelFor = (id: string) => definition.tokens.find(item => item.id === id)?.label ?? '';
  return <div className="rec-module" data-testid="rune-word-puzzle" data-puzzle-id={definition.puzzleId}>
    <p id="entry-instruction" className="rec-instruction">排列符文文字<strong>{definition.prompt}</strong></p>
    <div className="rec-word-answer" aria-label="目前排列" aria-live="polite" data-testid="entry-word-order">
      {Array.from({ length: definition.answerLength }, (_, index) => <span key={index} className={selected[index] ? 'is-filled' : ''}>{selected[index] ? labelFor(selected[index]) : index + 1}</span>)}
    </div>
    <div className="rec-word-tokens" role="group" aria-labelledby="entry-instruction">
      {definition.tokens.map(item => <button type="button" key={item.id} data-token-id={item.id} aria-label={`符文 ${item.label}`}
        aria-pressed={selected.includes(item.id)} disabled={selected.includes(item.id) || selected.length >= definition.answerLength}
        onClick={() => choose(item.id)}>{item.label}</button>)}
    </div>
    <div className="rec-word-controls">
      <button type="button" className="rlg-action" data-testid="entry-undo" disabled={!selected.length} onClick={() => setSelected(current => current.slice(0, -1))}>撤回</button>
      <button type="button" className="rlg-action" data-testid="entry-clear" disabled={!selected.length} onClick={() => setSelected([])}>清除</button>
    </div>
    <button type="button" className="rlg-cta" data-testid="entry-confirm" disabled={selected.length !== definition.answerLength}
      onClick={() => onAnswer({ type: 'rune-word-puzzle', puzzleId: definition.puzzleId, orderedTokenIds: selected })}>確認排列</button>
  </div>;
}

import { useEffect, useRef, useState } from 'react';
import type { EntryChallengeAnswer, EntryChallengeDefinition } from '@/features/auth/entryChallenge';
import { MoonAlignmentChallenge } from './challenges/MoonAlignmentChallenge';
import { RuneWordPuzzleChallenge } from './challenges/RuneWordPuzzleChallenge';
import { StarRhythmChallenge } from './challenges/StarRhythmChallenge';
import './EntryChallenge.css';

interface Props {
  definition: EntryChallengeDefinition;
  notice: string;
  alternativeRecommended: boolean;
  onAnswer: (generationId: string, answer: EntryChallengeAnswer) => void;
  onAlternative: () => void;
  onRestart: () => void;
  onCancel: () => void;
}

export function EntryChallenge({ definition, notice, alternativeRecommended, onAnswer, onAlternative, onRestart, onCancel }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hiddenDuringRhythm = useRef(false);
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((definition.expiresAt - Date.now()) / 1000)));
  useEffect(() => {
    headingRef.current?.focus();
    const tick = () => setRemaining(Math.max(0, Math.ceil((definition.expiresAt - Date.now()) / 1000)));
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [definition.expiresAt]);
  useEffect(() => {
    if (definition.type !== 'star-rhythm') return;
    const visibility = () => {
      if (document.hidden) hiddenDuringRhythm.current = true;
      else if (hiddenDuringRhythm.current) { hiddenDuringRhythm.current = false; onRestart(); }
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [definition.type, onRestart]);
  const answer = (value: EntryChallengeAnswer) => onAnswer(definition.generationId, value);
  return <section className="rune-entry-challenge" data-testid="rune-entry-challenge" data-challenge-type={definition.type}
    data-generation-id={definition.generationId} aria-labelledby="rune-entry-title"
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onCancel(); } }}>
    <header className="rec-header">
      <p>ENTRY RITUAL</p>
      <h2 id="rune-entry-title" tabIndex={-1} ref={headingRef}>入境挑戰</h2>
      <span className="rec-time" aria-live="off" aria-label={`本題剩餘 ${remaining} 秒`}>{remaining}s</span>
    </header>
    <p className="rec-status">{notice}</p>
    {definition.type === 'moon-alignment' ? <MoonAlignmentChallenge definition={definition} onAnswer={answer} /> : null}
    {definition.type === 'rune-word-puzzle' ? <RuneWordPuzzleChallenge definition={definition} onAnswer={answer} /> : null}
    {definition.type === 'star-rhythm' ? <StarRhythmChallenge definition={definition} onAnswer={answer} /> : null}
    <div className="rec-actions">
      <button type="button" className={`rlg-action rec-alternative${alternativeRecommended ? ' is-recommended' : ''}`}
        data-testid="entry-alternative" onClick={onAlternative}>換一種挑戰</button>
      <button type="button" className="rlg-action" data-testid="entry-cancel" onClick={onCancel}>返回登入</button>
    </div>
    <p className="rec-note">本機入境儀式，不提供額外的身份安全驗證。</p>
  </section>;
}

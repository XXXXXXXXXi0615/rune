import { useRef, useState, type PointerEvent } from 'react';
import type { EntryChallengeAnswer, EntryChallengeDefinition } from '@/features/auth/entryChallenge';

type Definition = Extract<EntryChallengeDefinition, { type: 'moon-alignment' }>;

export function MoonAlignmentChallenge({ definition, onAnswer }: { definition: Definition; onAnswer: (answer: EntryChallengeAnswer) => void }) {
  const [value, setValue] = useState(definition.initialStep);
  const pointer = useRef<{ id: number; angle: number; value: number } | null>(null);
  const constrain = (next: number) => ((next % 24) + 24) % 24;
  const angle = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return Math.atan2(event.clientY - rect.top - rect.height / 2, event.clientX - rect.left - rect.width / 2) * 180 / Math.PI;
  };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || pointer.current) return;
    event.preventDefault(); event.currentTarget.focus(); event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { id: event.pointerId, angle: angle(event), value };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const start = pointer.current; if (!start || event.pointerId !== start.id) return;
    const difference = (((angle(event) - start.angle + 540) % 360) - 180) / 15;
    setValue(constrain(start.value + Math.round(difference)));
  };
  const release = (event: PointerEvent<HTMLDivElement>) => {
    if (pointer.current?.id !== event.pointerId) return;
    pointer.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const valueText = `${value * 15} 度，目標 ${definition.targetStep * 15} 度`;
  return <div className="rec-module" data-testid="moon-alignment">
    <p id="entry-instruction" className="rec-instruction">將月印轉向指定方位<strong data-testid="entry-target">目標 {definition.targetStep * 15}°</strong></p>
    <div className="rec-manipulation rec-moon" data-testid="entry-manipulation" role="slider" tabIndex={0}
      aria-label="月印方位" aria-describedby="entry-instruction" aria-valuemin={0} aria-valuemax={23} aria-valuenow={value} aria-valuetext={valueText}
      onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={() => { pointer.current = null; }}
      onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        setValue(event.key === 'Home' ? 0 : event.key === 'End' ? 23 : constrain(value + (event.key === 'ArrowRight' ? 1 : -1)));
      }}>
      <span className="rec-orbit" aria-hidden="true" />
      <span className="rec-target-ray" aria-hidden="true" style={{ transform: `rotate(${definition.targetStep * 15}deg)` }} />
      <svg viewBox="0 0 100 100" aria-hidden="true" style={{ transform: `rotate(${value * 15}deg)` }}><path d="M65 12A38 38 0 1 0 65 88C40 76 40 24 65 12Z"/><path d="M50 5v12" className="rec-pointer"/></svg>
    </div>
    <label className="rec-range-label" htmlFor="entry-step">方位 <output data-testid="entry-current">{value * 15}°</output></label>
    <input id="entry-step" data-testid="entry-step" className="rec-range" type="range" min={0} max={23} step={1} value={value}
      aria-label="月印方位步進" aria-describedby="entry-instruction" aria-valuetext={valueText} onChange={event => setValue(Number(event.target.value))} />
    <div className="rec-step-buttons">
      <button type="button" className="rlg-action" data-testid="entry-decrement" aria-label="減少一步" onClick={() => setValue(constrain(value - 1))}>−</button>
      <span className="rec-step-hint">每步 15°</span>
      <button type="button" className="rlg-action" data-testid="entry-increment" aria-label="增加一步" onClick={() => setValue(constrain(value + 1))}>+</button>
    </div>
    <button type="button" className="rlg-cta" data-testid="entry-confirm" onClick={() => onAnswer({ type: 'moon-alignment', step: value })}>確認方位</button>
  </div>;
}

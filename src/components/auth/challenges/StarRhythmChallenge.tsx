import { useCallback, useEffect, useRef, useState } from 'react';
import type { EntryChallengeAnswer, EntryChallengeDefinition, StarPositionId } from '@/features/auth/entryChallenge';

type Definition = Extract<EntryChallengeDefinition, { type: 'star-rhythm' }>;
const labels: Record<StarPositionId, string> = { 'star-1': '星位一', 'star-2': '星位二', 'star-3': '星位三', 'star-4': '星位四' };

export function StarRhythmChallenge({ definition, onAnswer }: { definition: Definition; onAnswer: (answer: EntryChallengeAnswer) => void }) {
  const [active, setActive] = useState<StarPositionId | null>(null);
  const [lastCue, setLastCue] = useState<StarPositionId | null>(null);
  const [playing, setPlaying] = useState(true);
  const [beat, setBeat] = useState(0);
  const [selected, setSelected] = useState<StarPositionId[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const timers = useRef<number[]>([]);
  const audio = useRef<AudioContext | null>(null);
  const oscillators = useRef<Set<OscillatorNode>>(new Set());

  const clearPlayback = useCallback(() => {
    timers.current.forEach(window.clearTimeout); timers.current = [];
    oscillators.current.forEach(node => { try { node.stop(); } catch { /* already stopped */ } });
    oscillators.current.clear(); setActive(null); setPlaying(false);
  }, []);
  const tone = useCallback((id: StarPositionId) => {
    if (!soundEnabled || document.hidden) return;
    try {
      const context = audio.current ?? new AudioContext(); audio.current = context;
      void context.resume().catch(() => {});
      const oscillator = context.createOscillator(); const gain = context.createGain();
      oscillator.frequency.value = 360 + definition.positions.indexOf(id) * 90;
      gain.gain.setValueAtTime(.045, context.currentTime); gain.gain.exponentialRampToValueAtTime(.001, context.currentTime + .12);
      oscillator.connect(gain); gain.connect(context.destination); oscillators.current.add(oscillator);
      oscillator.addEventListener('ended', () => oscillators.current.delete(oscillator), { once: true });
      oscillator.start(); oscillator.stop(context.currentTime + .13);
    } catch { /* Audio is optional; visual operation stays complete. */ }
  }, [definition.positions, soundEnabled]);
  const play = useCallback(() => {
    clearPlayback(); setSelected([]); setBeat(0); setPlaying(true);
    definition.cueSequence.forEach((id, index) => {
      timers.current.push(window.setTimeout(() => { setActive(id); setLastCue(id); setBeat(index + 1); tone(id); }, index * definition.beatDurationMs));
      timers.current.push(window.setTimeout(() => setActive(null), index * definition.beatDurationMs + Math.floor(definition.beatDurationMs * .62)));
    });
    timers.current.push(window.setTimeout(() => { setActive(null); setPlaying(false); }, definition.cueSequence.length * definition.beatDurationMs));
  }, [clearPlayback, definition, tone]);
  useEffect(() => { play(); return clearPlayback; }, [play, clearPlayback]);
  useEffect(() => () => { const context = audio.current; audio.current = null; if (context) void context.close().catch(() => {}); }, []);
  useEffect(() => {
    const hidden = () => { if (document.hidden) clearPlayback(); };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, [clearPlayback]);
  const choose = (id: StarPositionId) => {
    if (playing || selected.length >= definition.sequenceLength) return;
    setSelected(current => [...current, id]); tone(id);
  };
  return <div className="rec-module rec-rhythm" data-testid="star-rhythm" data-beat={beat} data-cue-star={lastCue ?? ''} onKeyDown={event => {
    const index = Number(event.key) - 1;
    if (index >= 0 && index < definition.positions.length) { event.preventDefault(); choose(definition.positions[index]); }
  }}>
    <p id="entry-instruction" className="rec-instruction">記住四拍星序，再依序重現<strong>{playing ? `展示中 · ${Math.max(1, beat)} / ${definition.sequenceLength}` : '輪到你了'}</strong></p>
    <div className="rec-stars" role="group" aria-labelledby="entry-instruction">
      {definition.positions.map((id, index) => <button type="button" key={id} data-star-id={id} aria-label={`${labels[id]}，按鍵 ${index + 1}`}
        className={active === id ? 'is-cue' : ''} disabled={playing || selected.length >= definition.sequenceLength}
        onClick={() => choose(id)}><span aria-hidden="true">✦</span><small>{index + 1}</small></button>)}
    </div>
    <p className="rec-rhythm-progress" aria-live="polite" data-testid="entry-rhythm-order">{playing ? '請觀看節拍' : `已輸入 ${selected.length} / ${definition.sequenceLength}`}</p>
    <div className="rec-rhythm-controls">
      <button type="button" className="rlg-action" data-testid="entry-replay" onClick={play}>重播節拍</button>
      <button type="button" className="rlg-action" aria-pressed={soundEnabled} data-testid="entry-sound" onClick={() => setSoundEnabled(value => !value)}>{soundEnabled ? '關閉音效' : '開啟音效'}</button>
      <button type="button" className="rlg-action" data-testid="entry-clear" disabled={!selected.length || playing} onClick={() => setSelected([])}>清除</button>
    </div>
    <button type="button" className="rlg-cta" data-testid="entry-confirm" disabled={playing || selected.length !== definition.sequenceLength}
      onClick={() => onAnswer({ type: 'star-rhythm', sequence: selected })}>確認星序</button>
  </div>;
}

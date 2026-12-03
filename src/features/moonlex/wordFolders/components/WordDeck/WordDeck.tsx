import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { Word, FinishSummary, StudyCallbacks, JudgeResult } from '../../types';
import { createDeck, currentWord, deckReducer, summarize, type DeckAction } from '../../core/deck';
import { swipeDecision } from '../../core/swipe';
import { isEditable } from '../../core/flow';
import { MotionScope } from '../../core/motion';
import { useMotion } from '../../hooks/useMotion';
import { useEventHandler } from '../../hooks/useEventHandler';
import { useLatest } from '../../hooks/useLatest';
import { zhHant as t } from '../../i18n/zh-Hant';
export interface WordDeckProps extends StudyCallbacks { words: readonly Word[]; onExit: () => void; onFinish: (summary: FinishSummary) => void; active?: boolean; readOnly?: boolean; undoable?: boolean }
interface Drag { id: number; x: number; y: number; lastX: number; lastT: number; dx: number; velocity: number; distance: number; axis: 'x' | 'y' | null }
export function WordDeck(props: WordDeckProps) {
  const [state, setState] = useState(() => createDeck(props.words));
  const presentedIndex=useRef(0);
  const machine = useRef(state), latest = useLatest(props), root = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), flipper = useRef<HTMLDivElement>(null), done = useRef<HTMLDivElement>(null);
  const knownHint = useRef<HTMLDivElement>(null), unknownHint = useRef<HTMLDivElement>(null), drag = useRef<Drag | null>(null), suppressClick = useRef(0);
  const { reduce, slow } = useMotion(), active = props.active !== false;
  const send = useEventHandler((action: DeckAction) => {
    const before = machine.current;
    if (latest.current.readOnly && ['judge','star','drag-start','undo'].includes(action.type)) return;
    if (action.type === 'undo' && before.kind !== 'flying' && latest.current.undoable === false) return;
    const next = deckReducer(before, action); if (next === before) return;
    let accepted: boolean | void = undefined;
    if (next.serial !== before.serial && next.event) { const event = next.event; switch (event.kind) {
      case 'judge': accepted = latest.current.onJudge(event.wordId, event.result); break;
      case 'star': accepted = latest.current.onStar(event.wordId, event.starred); break;
      case 'undo': accepted = latest.current.onUndo?.(event.wordId, event.previousStatus); break;
    } }
    if (accepted === false) {
      const restored = before.kind === 'flying' ? { ...before, kind: 'ready' as const } : before;
      machine.current = restored; setState(restored); return;
    }
    machine.current = next; setState(next);
    if (next.kind === 'done' && before.kind !== 'done' && next.words.length) latest.current.onFinish(summarize(next));
  });
  const hints = useCallback((dx: number) => { const width = card.current?.clientWidth || 340; if (knownHint.current) knownHint.current.style.opacity = String(dx > 0 ? Math.min(1, dx / (width * .4)) : 0); if (unknownHint.current) unknownHint.current.style.opacity = String(dx < 0 ? Math.min(1, -dx / (width * .4)) : 0); }, []);
  useLayoutEffect(()=>{if(root.current)root.current.inert=!active;},[active]);
  const back = state.back, settlingX = state.kind === 'settling' ? state.dx : 0, flyingResult = state.kind === 'flying' ? state.result : null;
  useLayoutEffect(() => {
    const previousIndex=presentedIndex.current;presentedIndex.current=state.index;
    const scope = new MotionScope(reduce, slow), el = card.current, face = flipper.current;
    if (!active) { drag.current = null; return () => scope.dispose(); }
    if (state.kind === 'flipping' && face && el) {
      if (reduce) void scope.animate(el, [{ opacity: 1 }, { opacity: .55 }, { opacity: 1 }], 100).then(() => { if (scope.active) send({ type: 'flip-end' }); });
      else void scope.animate(face, [{ transform: back ? 'rotateY(0deg)' : 'rotateY(180deg)' }, { transform: back ? 'rotateY(180deg)' : 'rotateY(0deg)' }], 420).then(() => { if (scope.active) send({ type: 'flip-end' }); });
    } else if (state.kind === 'flying' && el) {
      drag.current = null; const dir = flyingResult === 'known' ? 1 : -1, target = dir * ((typeof window === 'undefined' ? 400 : window.innerWidth) + el.clientWidth); hints(dir * (el.clientWidth || 340));
      const first = getComputedStyle(el);
      void scope.animate(el, reduce ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: first.transform, opacity: 1 }, { transform: `translate3d(${target}px,-30px,0) rotate(${dir*18}deg)`, opacity: 0 }], 310).then(() => { if (scope.active) { el.style.transform='none';el.style.opacity='1';hints(0);send({ type: 'fly-end' }); } });
    } else if (state.kind === 'settling' && el) {
      hints(0); const dx = settlingX;
      void scope.animate(el, reduce ? [{ opacity: .8 }, { opacity: 1 }] : [{ transform: `translateX(${dx}px) rotate(${dx*.035}deg)` }, { transform: `translateX(${-dx*.04}px) rotate(0deg)`, offset: .78 }, { transform: 'none' }], 360).then(() => { if (scope.active) send({ type: 'settle-end' }); });
    } else if (state.kind === 'ready' && el) {
      el.style.transform = 'none'; el.style.opacity = '1'; hints(0);
      if(state.index>previousIndex)void scope.animate(el,reduce?[{opacity:0},{opacity:1}]:[{transform:'translateY(16px) scale(.96)',opacity:.6},{transform:'none',opacity:1}],360);
    }
    return () => scope.dispose(true);
  }, [state.kind, state.index, back, settlingX, flyingResult, active, reduce, slow, send, hints]);
  const completed = state.kind === 'done';
  useEffect(() => { if (active) (completed ? done.current : card.current)?.focus({ preventScroll: true }); }, [active, completed]);
  const judge = useEventHandler((result: JudgeResult) => { if (latest.current.active !== false && !latest.current.readOnly) send({ type: 'judge', result }); });
  useEffect(() => {
    if (!active) return;
    const keydown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isEditable(e.target) || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      if (e.key === 'Escape') { e.preventDefault(); latest.current.onExit(); return; }
      if (!root.current?.contains(document.activeElement)) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); judge(e.key === 'ArrowRight' ? 'known' : 'unknown'); }
      if ((e.key === 'Enter' || e.key === ' ') && e.target === card.current) { e.preventDefault(); send({ type: 'flip' }); }
    };
    document.addEventListener('keydown', keydown, true); return () => document.removeEventListener('keydown', keydown, true);
  }, [active, latest, judge, send]);
  const pointerDown = (e: PointerEvent<HTMLDivElement>) => { if (!active || props.readOnly || e.button !== 0 || machine.current.kind !== 'ready' || (e.target instanceof Element && e.target.closest('button'))) return; drag.current = { id: e.pointerId, x:e.clientX,y:e.clientY,lastX:e.clientX,lastT:e.timeStamp,dx:0,velocity:0,distance:0,axis:null }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const pointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return; const dx=e.clientX-d.x,dy=e.clientY-d.y;d.distance=Math.max(d.distance,Math.hypot(dx,dy));
    if (!d.axis && Math.max(Math.abs(dx),Math.abs(dy))>7) { d.axis=Math.abs(dx)>Math.abs(dy)?'x':'y'; if(d.axis==='x')send({type:'drag-start'}); }
    if(d.axis!=='x')return;const dt=e.timeStamp-d.lastT;if(dt>0)d.velocity=(e.clientX-d.lastX)/dt;d.lastX=e.clientX;d.lastT=e.timeStamp;d.dx=dx;
    e.currentTarget.style.transform=`translateX(${reduce?dx*.15:dx}px) rotate(${reduce?0:dx*.035}deg)`;hints(dx);
  };
  const release = (e: PointerEvent<HTMLDivElement>, cancel=false) => {
    const d=drag.current;if(!d||d.id!==e.pointerId)return;drag.current=null;d.distance=Math.max(d.distance,Math.hypot(e.clientX-d.x,e.clientY-d.y));
    if(e.currentTarget.hasPointerCapture?.(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
    if(d.distance>3||cancel)suppressClick.current=performance.now()+300;
    if(d.axis!=='x')return;const velocity=e.timeStamp-d.lastT<100?d.velocity:0,result=cancel?null:swipeDecision(d.dx,velocity,e.currentTarget.clientWidth||340);
    if(result)judge(result);else send({type:'settle',dx:reduce?d.dx*.15:d.dx});
  };
  const word=currentWord(state), counts=summarize(state), busy=!active || state.kind==='flying';
  return <div className={`mlx-deck ${reduce?'mlx-reduce':''}`} ref={root} aria-label={t.deckGroup} data-state={state.kind}>
    <div className="mlx-card-area">
      {word ? <><div className="mlx-ghost mlx-ghost-two" hidden={state.words.length-state.index<3}/><div className="mlx-ghost mlx-ghost-one" hidden={state.words.length-state.index<2}/>
      <div ref={card} className="mlx-card" tabIndex={0} role="group" aria-roledescription={t.deckGroup} aria-label={`${word.word}，${state.back?word.meaning:word.reading}。${t.cardLabel}`} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={e=>release(e)} onPointerCancel={e=>release(e,true)} onLostPointerCapture={e=>{if(drag.current)release(e,true);}} onClick={e=>{if(e.target instanceof Element&&e.target.closest('button'))return;if(performance.now()>suppressClick.current&&active)send({type:'flip'});}}>
        <div ref={flipper} className="mlx-flipper" style={{transform:!reduce&&state.back?'rotateY(180deg)':'none'}}>
          <div className="mlx-face mlx-front" aria-hidden={state.back} hidden={reduce&&state.back}><div className="mlx-card-top">{word.lang==='en'?t.english:t.japanese} · {state.index+1}/{state.words.length}</div><div className="mlx-word-block"><h2>{word.word}</h2><div className="mlx-phonetic">{word.phonetic||word.reading}</div></div><div className="mlx-card-foot">{t.reveal}</div></div>
          <div className="mlx-face mlx-back-face" style={{transform:reduce?'none':'rotateY(180deg)'}} aria-hidden={!state.back} hidden={reduce&&!state.back}><div className="mlx-card-top">{word.word} · {t.definition}</div><h2>{word.meaning}</h2><p className="mlx-example">{word.example}</p><p className="mlx-translation">{word.exampleZh}</p><div className="mlx-card-foot">{t.flipBack}</div></div>
        </div>
        <button type="button" className="mlx-star" disabled={busy || props.readOnly} aria-pressed={!!state.stars[word.id]} aria-label={`${state.stars[word.id]?t.unstar:t.star} ${word.word}`} onClick={e=>{e.stopPropagation();send({type:'star'});}}>{state.stars[word.id]?'★':'☆'}</button>
        <div ref={unknownHint} className="mlx-hint mlx-hint-unknown" aria-hidden="true">{t.unknown}</div><div ref={knownHint} className="mlx-hint mlx-hint-known" aria-hidden="true">{t.known}</div>
      </div></> : <div className="mlx-done" ref={done} tabIndex={-1}><h2>{state.words.length?t.done:t.empty}</h2><p>{state.words.length?`${t.known} ${counts.known} / ${t.unknown} ${counts.unknown}`:t.emptyHint}</p><div className="mlx-done-buttons"><button type="button" disabled={!state.words.length||!active} onClick={()=>send({type:'retry'})}>{t.retry}</button><button type="button" disabled={!counts.unknown||!active} onClick={()=>send({type:'retry-unknown'})}>{t.retryUnknown}</button><button type="button" disabled={!active} onClick={props.onExit}>{t.close}</button></div></div>}
    </div>
    <div className="mlx-deck-controls"><p className="mlx-instruction">{word?`${t.remaining} ${state.words.length-state.index} · ${t.instructions}`:t.finishNote}</p><div className="mlx-actions"><button type="button" className="mlx-action" disabled={!word||busy||props.readOnly} onClick={()=>judge('unknown')}>← {t.unknown}</button><button type="button" className="mlx-undo" aria-label={t.undo} disabled={!active||props.readOnly||(state.kind!=='flying'&&(props.undoable===false||!state.history.length))} onClick={()=>send({type:'undo'})}>↶</button><button type="button" className="mlx-action mlx-positive" disabled={!word||busy||props.readOnly} onClick={()=>judge('known')}>{t.known} →</button></div></div>
    <div className="mlx-sr" aria-live="polite" aria-atomic="true">{word?`${word.word}，${state.back?word.meaning:t.front}`:`${t.done} ${counts.known}/${counts.total}`}</div>
  </div>;
}

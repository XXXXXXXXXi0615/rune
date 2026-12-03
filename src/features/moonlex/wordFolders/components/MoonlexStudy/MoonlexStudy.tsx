import { useEffect, useId, useLayoutEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Folder, Word, StudyCallbacks } from '../../types';
import { inlineFlowReducer, initialInlineFlow } from '../../core/inlineFlow';
import { flowReducer, initialFlow, debugSlow, type ActivePhase } from '../../core/flow';
import { MotionScope } from '../../core/motion';
import { useMotion } from '../../hooks/useMotion';
import { MotionContext } from '../../hooks/motionContext';
import { useEventHandler } from '../../hooks/useEventHandler';
import { useLatest } from '../../hooks/useLatest';
import { WordFolders } from '../WordFolders/WordFolders';
import { WordDeck } from '../WordDeck/WordDeck';
import { zhHant as t } from '../../i18n/zh-Hant';
export interface MoonlexStudyProps extends StudyCallbacks { presentation?: 'shell' | 'inline'; scopeKey?: string; readOnly?: boolean; undoable?: boolean; onBeforeClose?: () => void; folders: readonly Folder[]; tint?: string; showLabels?: boolean; tools?: ReactNode; onOpen?: (folderId: string) => void; onClose?: () => void }
export function MoonlexStudy(props: MoonlexStudyProps) {
  const [manualReduce, setManualReduce] = useState(false);
  const slow = typeof location === 'undefined' ? 1 : debugSlow(location.search);
  return <MotionContext.Provider value={{manualReduce,slow}}><StudyView {...props} manualReduce={manualReduce} onReduce={setManualReduce}/></MotionContext.Provider>;
}
function StudyView(props: MoonlexStudyProps & { manualReduce: boolean; onReduce: (value: boolean) => void }) {
  const inline = props.presentation === 'inline';
  const [flow, dispatch] = useReducer(inline ? inlineFlowReducer : flowReducer, inline ? initialInlineFlow(props.folders[0]?.id ?? null) : initialFlow(props.folders[0]?.id ?? null));
  const [presented, setPresented] = useState(false);
  const [snapshot, setSnapshot] = useState<readonly Word[]>([]);
  const latest = useLatest(props), current = useLatest(flow), { reduce, slow } = useMotion();
  const reduceId = useId();
  const backdrop = useRef<boolean | null>(null);
  const fan = useRef<HTMLDivElement>(null), deck = useRef<HTMLDivElement>(null), stage = useRef<HTMLElement>(null);
  const activeFolder = flow.kind === 'fan' ? null : props.folders.find(f => f.id === flow.folderId);
  const focused = ['focus-enter','deck','focus-exit'].includes(flow.kind);
  const showCards = flow.kind === 'focus-enter' || flow.kind === 'deck' || (flow.kind === 'focus-exit' && presented);
  const finish = (phase: ActivePhase, epoch: number) => dispatch({ type: 'advance', phase, epoch });
  const beginFocus = (id: string) => { if (flow.kind !== 'peeking') return; const folder = props.folders.find(f => f.id === id); if (!folder || (inline && !folder.words.length)) return; setSnapshot(folder.words.map(w => ({ ...w }))); setPresented(false); dispatch({ type: 'focus' }); };
  const close = useEventHandler(() => { if (current.current.kind !== 'fan') { latest.current.onBeforeClose?.(); dispatch({ type: 'close' }); } });
  const previousScope = useRef(props.scopeKey);
  useEffect(() => { if (previousScope.current !== props.scopeKey) { previousScope.current = props.scopeKey; close(); } }, [props.scopeKey, close]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.defaultPrevented || current.current.kind === 'fan') return; e.preventDefault(); close(); };
    document.addEventListener('keydown', escape, true); return () => document.removeEventListener('keydown', escape, true);
  }, [current, close]);
  useLayoutEffect(() => { if(fan.current)fan.current.inert=focused||flow.kind==='folder-exit'; },[focused,flow.kind]);
  useLayoutEffect(() => {
    const scope = new MotionScope(reduce, slow), kind = flow.kind, epoch = flow.epoch;
    const advance = () => { if (scope.active && kind !== 'fan') { if (kind === 'folder-exit') setPresented(true); dispatch({ type: 'advance', phase: kind, epoch }); } };
    const run = async () => {
      switch (kind) {
        case 'fan': if (fan.current) { fan.current.style.transform = 'none'; fan.current.style.opacity = '1'; } return;
        case 'folder-exit': {
          const el = fan.current; if (el) { el.style.opacity='0';el.style.transform=reduce?'none':'translateY(24px) scale(.93)'; }
          await scope.animate(el, reduce?[{opacity:1},{opacity:0}]:[{transform:'none',opacity:1},{transform:'translateY(24px) scale(.93)',opacity:0}],280); advance(); return;
        }
        case 'focus-enter': {
          const el=deck.current;if(el){el.style.transform='none';el.style.opacity='1';}
          await scope.animate(el,reduce?[{opacity:0},{opacity:1}]:[{transform:'translateY(135px) scale(.88)',opacity:0},{transform:'translateY(-5px) scale(1.01)',opacity:1,offset:.83},{transform:'none',opacity:1}],480);advance();return;
        }
        case 'focus-exit': {
          const el=fan.current, card=deck.current, first=el?{transform:getComputedStyle(el).transform,opacity:getComputedStyle(el).opacity}:null;
          if(el){el.style.transform='none';el.style.opacity='1';}
          const jobs=[scope.animate(el,reduce?[{opacity:0},{opacity:1}]:[{transform:first?.transform??'none',opacity:first?.opacity??0},{transform:'none',opacity:1}],320)];
          if(presented&&card){const style=getComputedStyle(card);jobs.push(scope.animate(card,reduce?[{opacity:1},{opacity:0}]:[{transform:style.transform,opacity:style.opacity},{transform:'translateY(145px) scale(.66)',opacity:0}],380));}
          await Promise.all(jobs);advance();return;
        }
        case 'folder-restore': await scope.wait(220);advance();return;
        case 'drawing': case 'opening': case 'peeking': case 'deck': case 'returning': return;
      }
    };
    void run();return()=>scope.dispose(true);
  }, [flow.kind, flow.epoch, reduce, slow, presented]);
  useEffect(() => { if(flow.kind==='fan'&&flow.epoch>0)latest.current.onClose?.(); },[flow.kind,flow.epoch,latest]);
  useEffect(() => { const id = current.current.kind==='fan'?null:current.current.folderId; if(id&&!props.folders.some(f=>f.id===id))dispatch({type:'close'}); },[props.folders,current]);
  useEffect(() => {
    const outside = (target: EventTarget | null, x: number, y: number) => {
      if (!(target instanceof Element) || target.closest('.mlx-folder,.mlx-deck,.mlx-paper-trigger,.mlx-tools,.mlx-nav,button,input,textarea,label,select,a,[contenteditable]:not([contenteditable="false"])')) return false;
      const owner = stage.current?.querySelector<HTMLButtonElement>('.mlx-folder[data-drawn="true"]');
      if (owner && stage.current) {
        const a = owner.getBoundingClientRect(), b = stage.current.getBoundingClientRect();
        const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right), top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
        if (right > left && bottom > top && x >= left && x <= right && y >= top && y <= bottom) return false;
      }
      return true;
    };
    const pointerDown = (e: PointerEvent) => { backdrop.current = e.button === 0 && outside(e.target, e.clientX, e.clientY); };
    const pointerCancel = () => { backdrop.current = false; };
    const click = (e: MouseEvent) => {
      const armed = backdrop.current; backdrop.current = null;
      // null permits click-only activation; false prevents an inside-origin drag from closing.
      if (armed !== false && e.button === 0 && outside(e.target, e.clientX, e.clientY) && ['drawing','opening','peeking'].includes(current.current.kind)) close();
    };
    // Document capture includes page gutters/body outside the React main and survives bubbling stops.
    document.addEventListener('pointerdown', pointerDown, true);
    document.addEventListener('pointercancel', pointerCancel, true);
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('pointerdown', pointerDown, true);
      document.removeEventListener('pointercancel', pointerCancel, true);
      document.removeEventListener('click', click, true);
      backdrop.current = null;
    };
  }, [current, close]);
  const style: CSSProperties & {'--motion-scale':number} = {'--motion-scale':reduce?0:slow};
  return <main className={`moonlex ${reduce?'mlx-reduce':''} ${inline?'mlx-inline':''}`} style={style} data-view={focused?'focus':'folders'} data-phase={flow.kind}>
    {!inline && <header className="mlx-header"><div className="mlx-brand">{t.brand}</div><h1>{t.title}</h1><p>{t.subtitle}</p></header>}
    {!focused&&props.tools&&<div className="mlx-tools" onChange={close} onClick={e=>{if(e.target instanceof Element&&e.target.closest('button:not([data-keep-folder-open])'))close();}}>{props.tools}</div>}
    {!inline && <div className="mlx-section"><strong>{activeFolder?.label??t.choose}</strong><span>{activeFolder?.words.length??new Set(props.folders.flatMap(f=>f.words.map(w=>w.id))).size} {t.count}</span></div>}
    <section className="mlx-study-stage" ref={stage} aria-label={focused?t.deckGroup:t.folderGroup}>
      <div className="mlx-folder-layer" ref={fan} hidden={flow.kind==='focus-enter'||flow.kind==='deck'}>
        <WordFolders variant={inline ? 'single' : 'fan'} folders={props.folders} showLabels={props.showLabels ?? false} tint={props.tint??'#6fb8f0'} state={flow} onOpen={id=>{props.onOpen?.(id);dispatch({type:'open',folderId:id});}} onEnterFocus={beginFocus} onClose={close} onSelect={id=>dispatch({type:'select',folderId:id})} onTransitionComplete={finish}/>
      </div>
      {['folder-exit','focus-enter','deck','focus-exit'].includes(flow.kind)&&<div className="mlx-deck-layer" ref={deck} hidden={!showCards}><WordDeck key={`${flow.kind==='fan'?'':flow.folderId}`} words={snapshot} readOnly={props.readOnly ?? false} undoable={props.undoable ?? true} active={flow.kind==='deck'} onJudge={props.onJudge} onStar={props.onStar} {...(props.onUndo?{onUndo:props.onUndo}:{})} onFinish={summary=>props.onFinish?.(summary)} onExit={close}/></div>}
      {flow.kind!=='fan'&&(!inline||flow.kind!=='peeking')&&<button type="button" className="mlx-back" onClick={close} aria-label={t.close}>{inline ? '←' : focused?t.back:'×'}</button>}
      {!inline&&!focused&&<p className="mlx-stage-hint">{flow.kind==='fan'?t.fan:flow.kind==='peeking'?t.paperHint:t.draw}</p>}
    </section>
    {!inline && <><label className="mlx-motion" htmlFor={reduceId}><input id={reduceId} name="reduced-motion" type="checkbox" checked={props.manualReduce} onChange={e=>props.onReduce(e.target.checked)}/>{t.reduced}</label>
    <p className="mlx-material">{t.material}{slow>1?` · DEBUG ×${slow}`:''}</p><p className="mlx-note">{t.note}</p>
    <nav className="mlx-nav" aria-label={t.book}><span aria-current="page">{t.book}</span><span className="mlx-orb" aria-hidden="true">☾</span><span>{t.practice}</span></nav></>}
  </main>;
}

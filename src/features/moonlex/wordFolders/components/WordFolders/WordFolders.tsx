import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { Rect } from '../../stage1/flow';
import type { Folder } from '../../types';
import { inlineFlowReducer, initialInlineFlow } from '../../core/inlineFlow';
import { flowReducer, initialFlow, type FolderFlowState, type ActivePhase } from '../../core/flow';
import { MotionScope } from '../../core/motion';
import { useEventHandler } from '../../hooks/useEventHandler';
import { useLatest } from '../../hooks/useLatest';
import { useMotion } from '../../hooks/useMotion';
import { zhHant as t } from '../../i18n/zh-Hant';
import { FolderArtwork } from './FolderArtwork';
import { folderSwipeTarget, rubberBandFolder, singleFolderTargets } from '../../core/folderCarousel';
import { collageTargets, fanTargets } from './geometry';
interface CollageOffset { x: number; y: number }
/** Pointer capture rejects when the pointer is already gone (cancelled, released, or synthetic in tests). A drag must never abort because of it. */
const capturePointer=(element:Element|null,pointerId:number)=>{try{(element as HTMLElement|null)?.setPointerCapture?.(pointerId);}catch{/* capture is an optimisation, not a requirement */}};
interface CollageDrag { id: number; folderId: string; pointerType: string; x: number; y: number; element: HTMLButtonElement; startRect: DOMRect; start: CollageOffset; startCoverage: number; active: boolean; timer: number | null; dx: number; dy: number }
export interface WordFoldersProps {
  folders: readonly Folder[]; tint?: string; showLabels?: boolean; variant?: 'fan' | 'single' | 'collage'; fraction?: number; stageOne?: boolean; onPull?: (id: string, phase: 'start' | 'move' | 'end' | 'cancel', dy: number, velocity: number, source: Rect) => void;
  onOpen: (folderId: string) => void; onEnterFocus: (folderId: string) => void; onClose: () => void;
  state?: FolderFlowState;
  onTransitionComplete?: (phase: ActivePhase, epoch: number) => void;
  onSelect?: (folderId: string) => void;
}
export function WordFolders(props: WordFoldersProps) {
  const single = props.variant === 'single';
  const collage = props.variant === 'collage';
  const gesture = useRef<{ id: number; x: number; y: number; dx: number; lastX: number; lastY: number; lastT: number; velocity: number; axis: 'x' | 'y' | 'pull' | null; capture: HTMLElement; origins: Map<string, string> } | null>(null), skipClick = useRef(0), snap = useRef<MotionScope | null>(null), flights = useRef<MotionScope | null>(null);
  const collageDrag = useRef<CollageDrag | null>(null);
  const [collageOffsets, setCollageOffsets] = useState<Record<string, CollageOffset>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [internal, dispatch] = useReducer(single ? inlineFlowReducer : flowReducer, single ? initialInlineFlow(props.folders[0]?.id ?? null) : initialFlow(props.folders[0]?.id ?? null));
  const flow = props.state ?? internal, latest = useLatest(props), { reduce, slow } = useMotion();
  const root = useRef<HTMLDivElement>(null), buttons = useRef(new Map<string, HTMLButtonElement>()), paper = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState({ width: 390, height: 440, viewportWidth: Math.min(window.innerWidth||390,430) }), [hover, setHover] = useState(-1);
  const activeId = flow.kind === 'fan' || (collage && flow.kind === 'peeking') ? null : flow.folderId;
  const selected = flow.kind === 'fan' ? flow.selectedId : flow.folderId;
  const folderOrder=JSON.stringify(props.folders.map(f=>f.id));
  const selectedIndex = Math.max(0, props.folders.findIndex(f => f.id === selected));
  const expandedIndex = flow.kind === 'returning' ? -1 : props.folders.findIndex(f => f.id === activeId);
  const layout = useMemo(() => single ? singleFolderTargets(size.width, size.height, props.folders.length, selectedIndex, props.fraction, props.stageOne, size.viewportWidth) : collage ? collageTargets(size.width, size.height, props.folders.length, expandedIndex, hover >= 0 ? hover : selectedIndex) : fanTargets(size.width, size.height, props.folders.length, expandedIndex, hover), [single, collage, props.fraction, props.stageOne, size.width, size.height, size.viewportWidth, props.folders.length, selectedIndex, expandedIndex, hover]);
  const finish = useLatest((phase: ActivePhase, epoch: number) => { if (latest.current.state) latest.current.onTransitionComplete?.(phase, epoch); else dispatch({ type: 'advance', phase, epoch }); });
  useLayoutEffect(() => { const el = root.current; if (!el) return; const resize = () => setSize({ width: el.clientWidth || 390, height: el.clientHeight || 440, viewportWidth: Math.min(window.innerWidth||390,430) }); resize(); if (typeof ResizeObserver !== 'function') return; const observer = new ResizeObserver(resize); observer.observe(el); return () => observer.disconnect(); }, []);
  useLayoutEffect(() => {
    if (!collage) return;
    buttons.current.forEach((el, id) => {
      const offset = collageOffsets[id] ?? { x: 0, y: 0 };
      el.style.setProperty('--mlx-drag-x', `${offset.x * size.width}px`);
      el.style.setProperty('--mlx-drag-y', `${offset.y * size.height}px`);
    });
  }, [collage, collageOffsets, size.width, size.height]);
  useLayoutEffect(() => {
    snap.current?.dispose(true);
    const scope = new MotionScope(reduce, slow), promises: Promise<void>[] = [];
    flights.current = scope;
    latest.current.folders.forEach((folder, index) => {
      const el = buttons.current.get(folder.id), target = layout.items[index]; if (!el || !target) return;
      const style = getComputedStyle(el), first = style.transform, opacity = style.opacity;
      el.style.width = `${layout.width}px`; el.style.transform = target.transform; el.style.opacity = String(target.opacity); el.style.zIndex = String(target.z);
      if (first && first !== 'none') {
        const frames: Keyframe[] = reduce ? [{ opacity: .5 }, { opacity: target.opacity }] : [{ transform: first, opacity }];
        if (!reduce && flow.kind === 'drawing' && folder.id === activeId && typeof DOMMatrix === 'function') { const lift = new DOMMatrix(first); lift.f -= layout.width * .16; frames.push({ transform: lift.toString(), opacity: 1, offset: .28 }); }
        if (!reduce) frames.push({ transform: target.transform, opacity: target.opacity });
        promises.push(scope.animate(el, frames, flow.kind === 'drawing' && folder.id === activeId ? 760 : flow.kind === 'fan' ? 300 : 620));
      }
    });
    if (flow.kind === 'drawing' || flow.kind === 'returning') { const phase = flow.kind, epoch = flow.epoch; void Promise.all(promises).then(() => { if (scope.active) finish.current(phase, epoch); }); }
    if (!latest.current.state && flow.kind === 'folder-restore') void scope.wait(220).then(()=>{if(scope.active)finish.current('folder-restore',flow.epoch);});
    if (flow.kind === 'opening') void scope.wait(300).then(() => { if (scope.active) finish.current('opening', flow.epoch); });
    return () => scope.dispose(true);
    // Folder membership/count updates must not restart draw flights.
  }, [flow.kind, flow.epoch, reduce, slow, activeId, folderOrder, layout, finish, latest]);
  useLayoutEffect(() => { if (!single && !collage && flow.kind === 'peeking') paper.current?.focus({ preventScroll: true }); if ((single || collage) && flow.kind === 'peeking' && flow.epoch > 0 && selected) buttons.current.get(selected)?.focus({ preventScroll: true }); if (flow.kind === 'fan' && flow.epoch > 0 && selected) buttons.current.get(selected)?.focus({ preventScroll: true }); }, [flow.kind, flow.epoch, selected, single, collage]);
  useEffect(()=>{if(props.state||flow.kind==='fan')return;const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();latest.current.onClose();dispatch({type:'close'});}};document.addEventListener('keydown',escape,true);return()=>document.removeEventListener('keydown',escape,true);},[props.state,flow.kind,latest]);
  const activate = (folder: Folder) => { if (flow.kind === 'peeking' && (activeId === folder.id || collage)) { if (single && !folder.words.length) return; if (collage) props.onSelect?.(folder.id); props.onEnterFocus(folder.id); return; } if (flow.kind !== 'fan') return; props.onOpen(folder.id); if (!props.state) dispatch({ type: 'open', folderId: folder.id }); };
  const select = (id: string) => { props.onSelect?.(id); if (!props.state) dispatch({ type: 'select', folderId: id }); buttons.current.get(id)?.focus({ preventScroll: true }); };
  const restore = useEventHandler(() => {
    snap.current?.dispose(true); const scope = new MotionScope(reduce, slow); snap.current = scope;
    props.folders.forEach((folder, i) => { const el = buttons.current.get(folder.id), target = layout.items[i]; if (!el || !target) return; const first = getComputedStyle(el).transform; el.style.transform = target.transform; void scope.animate(el, reduce ? [{ opacity: .8 }, { opacity: 1 }] : [{ transform: first }, { transform: target.transform }], 360); });
  });
  useEffect(() => () => { snap.current?.dispose(); }, []);
  useEffect(() => () => { const current=collageDrag.current;if (current?.timer !== null&&current?.timer!==undefined) window.clearTimeout(current.timer); }, []);
  useEffect(() => { if (!single) return; const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && gesture.current) { gesture.current = null; skipClick.current = performance.now() + 400; restore(); } }; document.addEventListener('keydown', escape); return () => document.removeEventListener('keydown', escape); }, [single, restore]);
  const coverageOf = (rect:{left:number;right:number;top:number;bottom:number},folderId:string) => [...buttons.current.entries()].reduce((maximum,[id,other]) => {
    if(id===folderId)return maximum;const box=other.getBoundingClientRect();const area=Math.max(0,Math.min(rect.right,box.right)-Math.max(rect.left,box.left))*Math.max(0,Math.min(rect.bottom,box.bottom)-Math.max(rect.top,box.top));
    return Math.max(maximum,area/Math.min((rect.right-rect.left)*(rect.bottom-rect.top),box.width*box.height));
  },0);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!(e.target instanceof Element && e.target.closest('.mlx-folder'))) return;
    if (collage && flow.kind === 'peeking' && e.button === 0) {
      // WebKit can retarget pointerdown to the folder underneath while a
      // hovered folder is being promoted between stacking contexts. The
      // visible hovered folder remains the user's intended mouse target.
      const hoveredFolder = e.pointerType !== 'touch' && hover >= 0 ? props.folders[hover] : undefined;
      const element = hoveredFolder ? buttons.current.get(hoveredFolder.id) : e.target.closest<HTMLButtonElement>('.mlx-folder');
      const folderId = hoveredFolder?.id ?? element?.dataset.folderId;
      if (!element || !folderId || collageDrag.current) return;
      const startRect=element.getBoundingClientRect();
      const drag: CollageDrag = { id: e.pointerId, folderId, pointerType: e.pointerType, x: e.clientX, y: e.clientY, element, startRect, start: collageOffsets[folderId] ?? { x: 0, y: 0 }, startCoverage:coverageOf(startRect,folderId), active: false, timer: null, dx: 0, dy: 0 };
      const begin = () => {
        if (collageDrag.current !== drag) return;
        drag.active = true; drag.timer = null; capturePointer(element, drag.id); element.dataset.dragging = 'true'; setDraggingId(folderId);
      };
      if (e.pointerType === 'touch') drag.timer = window.setTimeout(begin, 360);
      collageDrag.current = drag;
      return;
    }
    if (!single || flow.kind !== 'peeking' || e.button !== 0 || (e.target instanceof Element && e.target.closest('.mlx-position-dots'))) return;
    if (gesture.current) return;
    const capture=e.target instanceof Element?e.target.closest<HTMLButtonElement>('.mlx-folder')??e.currentTarget:e.currentTarget;capturePointer(capture, e.pointerId);
    snap.current?.dispose(true); flights.current?.dispose(true); const origins = new Map<string, string>(); buttons.current.forEach((el, id) => origins.set(id, getComputedStyle(el).transform)); gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, lastX: e.clientX, lastY: e.clientY, lastT: e.timeStamp, velocity: 0, axis: null, capture, origins };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const collageGesture = collageDrag.current;
    if (collageGesture && e.pointerId === collageGesture.id) {
      const rawX = e.clientX - collageGesture.x, rawY = e.clientY - collageGesture.y;
      if (!collageGesture.active) {
        if (Math.hypot(rawX, rawY) <= 7) return;
        if (collageGesture.timer !== null) { window.clearTimeout(collageGesture.timer); collageGesture.timer = null; }
        if (collageGesture.pointerType === 'touch') { collageDrag.current = null; return; }
        collageGesture.active = true; capturePointer(collageGesture.element, collageGesture.id); collageGesture.element.dataset.dragging = 'true'; setDraggingId(collageGesture.folderId);
      }
      e.preventDefault();
      const bounds = root.current?.getBoundingClientRect();
      if (!bounds) return;
      let dx = Math.max(bounds.left + 4 - collageGesture.startRect.left, Math.min(bounds.right - 4 - collageGesture.startRect.right, rawX));
      let dy = Math.max(bounds.top + 4 - collageGesture.startRect.top, Math.min(bounds.bottom - 4 - collageGesture.startRect.bottom, rawY));
      const candidate = { left: collageGesture.startRect.left + dx, right: collageGesture.startRect.right + dx, top: collageGesture.startRect.top + dy, bottom: collageGesture.startRect.bottom + dy };
      const candidateCoverage=coverageOf(candidate,collageGesture.folderId);
      const covered = candidateCoverage > .78 && candidateCoverage > collageGesture.startCoverage + .02;
      if (covered) { dx = collageGesture.dx; dy = collageGesture.dy; }
      collageGesture.dx = dx; collageGesture.dy = dy;
      collageGesture.element.style.setProperty('--mlx-drag-x', `${collageGesture.start.x * size.width + dx}px`);
      collageGesture.element.style.setProperty('--mlx-drag-y', `${collageGesture.start.y * size.height + dy}px`);
      return;
    }
    const d = gesture.current; if (!d || e.pointerId !== d.id) return; const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.axis && Math.max(Math.abs(dx), Math.abs(dy)) > 7) { d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : props.onPull && dy < 0 ? 'pull' : 'y'; if (d.axis === 'pull') { d.dx = Math.max(0, d.y - e.clientY); const folder = props.folders[selectedIndex], el = folder && buttons.current.get(folder.id); if (folder?.words.length && el) props.onPull?.(folder.id, 'start', -dy, 0, el.querySelector('.word-peeks rect')?.getBoundingClientRect() ?? el.getBoundingClientRect()); else d.axis = 'y'; } }
    if (d.axis === 'pull') { const dt = e.timeStamp - d.lastT; if (dt > 0) d.velocity = (d.lastY - e.clientY) / dt * 1000; d.lastY = e.clientY; d.lastT = e.timeStamp; d.dx = -dy; const folder = props.folders[selectedIndex], el = folder && buttons.current.get(folder.id); if (folder && el) props.onPull?.(folder.id, 'move', -dy, d.velocity, el.querySelector('.word-peeks rect')?.getBoundingClientRect() ?? el.getBoundingClientRect());  return; }
    if (d.axis !== 'x') return; e.preventDefault(); if (d.lastT === 0) d.lastX = e.clientX;  const dt = e.timeStamp - d.lastT; if (dt > 0) d.velocity = (e.clientX - d.lastX) / dt; d.lastX = e.clientX; d.lastT = e.timeStamp; d.dx = dx;
    const offset = rubberBandFolder(dx, selectedIndex, props.folders.length, size.width);
    props.folders.forEach((folder, i) => { const el = buttons.current.get(folder.id), target = layout.items[i]; if (el && target) el.style.transform = `${d.origins.get(folder.id) || target.transform} translateX(${reduce ? offset * .15 : offset}px)`; });
  };
  const release = useEventHandler((e: PointerEvent<HTMLDivElement>, cancel = false) => {
    const collageGesture = collageDrag.current;
    if (collageGesture && e.pointerId === collageGesture.id) {
      if (collageGesture.timer !== null) window.clearTimeout(collageGesture.timer);
      collageDrag.current = null;
      if (collageGesture.element.hasPointerCapture?.(e.pointerId)) collageGesture.element.releasePointerCapture(e.pointerId);
      if (collageGesture.active) {
        skipClick.current = performance.now() + 500;
        if (cancel) {
          collageGesture.element.style.setProperty('--mlx-drag-x', `${collageGesture.start.x * size.width}px`);
          collageGesture.element.style.setProperty('--mlx-drag-y', `${collageGesture.start.y * size.height}px`);
        } else {
          setCollageOffsets(offsets => ({ ...offsets, [collageGesture.folderId]: { x: collageGesture.start.x + collageGesture.dx / size.width, y: collageGesture.start.y + collageGesture.dy / size.height } }));
        }
        delete collageGesture.element.dataset.dragging; setDraggingId(null);
      }
      return;
    }
    const d = gesture.current; if (!d || e.pointerId !== d.id) return; gesture.current = null;
    if (d.capture.hasPointerCapture?.(e.pointerId)) d.capture.releasePointerCapture(e.pointerId);
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3 || cancel) skipClick.current = performance.now() + 400;
    if (d.axis === 'pull') { d.dx = Math.max(0, d.y - e.clientY); const folder = props.folders[selectedIndex], el = folder && buttons.current.get(folder.id); if (folder && el) props.onPull?.(folder.id, cancel ? 'cancel' : 'end', d.dx, e.timeStamp - d.lastT < 100 ? d.velocity : 0, el.querySelector('.word-peeks rect')?.getBoundingClientRect() ?? el.getBoundingClientRect()); return; }
    if (d.axis !== 'x') { restore(); return; } const next = cancel ? selectedIndex : folderSwipeTarget(selectedIndex, props.folders.length, d.dx, e.timeStamp - d.lastT < 100 ? d.velocity : 0, size.width);
    const folder = props.folders[next]; if (next !== selectedIndex && folder) select(folder.id); else restore();
  });
  const resetCollage = () => {
    const current=collageDrag.current;if (current?.timer !== null&&current?.timer!==undefined) window.clearTimeout(current.timer);
    collageDrag.current = null; setDraggingId(null); setCollageOffsets({});
    buttons.current.forEach(el => { delete el.dataset.dragging; el.style.setProperty('--mlx-drag-x','0px'); el.style.setProperty('--mlx-drag-y','0px'); });
  };
  const tint: CSSProperties & { '--folder-tint': string; '--motion-scale': number } = { '--folder-tint': props.tint ?? '#6fb8f0', '--motion-scale': reduce ? 0 : slow };
  return <div className={`mlx-folders ${reduce ? 'mlx-reduce' : ''} ${single ? 'mlx-single' : ''} ${collage ? 'mlx-collage' : ''}`}  ref={root} style={tint} aria-label={t.folderGroup} data-phase={flow.kind} data-dragging={draggingId ?? undefined} onDragStart={e=>e.preventDefault()} onPointerDown={down} onPointerMove={move} onPointerUp={e => release(e)} onPointerCancel={e => release(e, true)} onLostPointerCapture={e => { if (gesture.current || collageDrag.current) release(e, true); }} onClickCapture={e => { if ((single || collage) && performance.now() < skipClick.current && e.target instanceof Element && e.target.closest('.mlx-folder')) { e.preventDefault(); e.stopPropagation(); } }} onClick={e=>{if(!props.state&&e.target===e.currentTarget&&flow.kind!=='fan'){props.onClose();dispatch({type:'close'});}}}>
    {props.folders.map((folder, index) => <button type="button" key={folder.id} data-folder-id={folder.id} ref={el => { if (el) buttons.current.set(folder.id, el); else buttons.current.delete(folder.id); }} className="mlx-folder" aria-hidden={single && index !== selectedIndex ? true : undefined} aria-disabled={single && !folder.words.length ? true : undefined} inert={single ? index !== selectedIndex : activeId !== null && folder.id !== activeId} data-drawn={String(single || folder.id === activeId && !['drawing','folder-restore','returning'].includes(flow.kind))} aria-expanded={single || folder.id === activeId && !['drawing','folder-restore','returning'].includes(flow.kind)} aria-label={`${folder.label}，${folder.words.length} ${t.count}${single ? `，${index + 1}/${props.folders.length}` : ''}`} tabIndex={index === selectedIndex ? 0 : -1} onClick={() => activate(folder)} onFocus={() => { if (collage && flow.kind === 'peeking') setHover(index); }} onPointerEnter={e => { if ((flow.kind === 'fan' || collage && flow.kind === 'peeking') && e.pointerType !== 'touch') setHover(index); }} onPointerLeave={() => { if (hover === index) setHover(-1); }} onKeyDown={e => {
      if (e.repeat && ['Enter',' '].includes(e.key)) { e.preventDefault(); return; }
      if (props.stageOne && ['Enter',' '].includes(e.key)) { e.preventDefault(); activate(folder); return; }
      if ((!single && !collage && flow.kind !== 'fan') || ((single || collage) && flow.kind !== 'peeking') || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      e.preventDefault(); const next = e.key === 'Home' ? 0 : e.key === 'End' ? props.folders.length - 1 : single ? Math.max(0, Math.min(props.folders.length - 1, index + (e.key === 'ArrowRight' ? 1 : -1))) : (index + (e.key === 'ArrowRight' ? 1 : -1) + props.folders.length) % props.folders.length; const nextFolder = props.folders[next]; if (nextFolder) select(nextFolder.id);
    }}><FolderArtwork compact={props.stageOne??false} words={folder.words} showLabels={props.showLabels ?? false} /><span className="mlx-folder-hit" aria-hidden="true" />{props.stageOne && <span className="s1-pocket-glass" aria-hidden="true" />}{props.showLabels && <span className="mlx-folder-label" aria-hidden="true"><span>{folder.label}</span><span>{folder.words.length}</span></span>}</button>)}
    {collage && flow.kind === 'peeking' && <button type="button" className="mlx-collage-reset" onClick={resetCollage} disabled={!Object.keys(collageOffsets).length}>恢復預設排列</button>}
    {!single && !collage && flow.kind === 'peeking' && <button ref={paper} type="button" className="mlx-paper-trigger" onClick={() => props.onEnterFocus(flow.folderId)}>{props.folders.find(f => f.id === flow.folderId)?.words.length ? t.paper : t.emptyPaper}</button>}
    {single && props.stageOne && <div className="s1-folder-caption" style={{top:'captionTop' in layout&&typeof layout.captionTop==='number'?layout.captionTop:0,bottom:'auto'}} aria-live="polite" key={`${props.folders[selectedIndex]?.id}-${props.folders[selectedIndex]?.words.length}`}><strong>{props.folders[selectedIndex]?.label}</strong><span aria-hidden="true"> · </span><span className="s1-rolling-count">{props.folders[selectedIndex]?.words.length??0}</span></div>}
    {single && props.stageOne && <div style={{top:'dotsTop' in layout&&typeof layout.dotsTop==='number'?layout.dotsTop:0,bottom:'auto'}} className="mlx-position-dots" role="group" aria-label={`${t.folderPosition} ${selectedIndex + 1}/${props.folders.length}`}>{props.folders.map((folder, i) => <button key={folder.id} type="button" aria-label={`${folder.label}，${i + 1}/${props.folders.length}`} aria-pressed={i === selectedIndex} onClick={() => select(folder.id)}><span /></button>)}</div>}
    {single && !props.stageOne && <div className="mlx-position-dots" role="group" aria-label={t.folderPosition}>{props.folders.map((folder, i) => <button key={folder.id} type="button" aria-label={`${folder.label}，${i + 1}/${props.folders.length}`} aria-pressed={i === selectedIndex} tabIndex={-1} onClick={() => select(folder.id)}><span /></button>)}</div>}
    {!props.state && flow.kind !== 'fan' && <button type="button" className="mlx-back" onClick={() => { props.onClose(); dispatch({ type: 'close' }); }}>{t.close}</button>}
  </div>;
}

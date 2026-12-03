import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { MomentMediaAspect } from '@/features/moments/domain';
import {
  clampTransform,
  createImageEditorDocument,
  renderImageEditorBlob,
  renderImageEditorCanvas,
  outputSize,
  stickerPreviewSize,
  textFontSize,
  textStrokeWidth,
  type EditorPoint,
  type EditorTool,
  type ImageEditorDocument,
  type ImageEditorLayer,
  type StickerLayer,
  type TextLayer,
} from '@/features/moments/imageEditorModel';
import './MomentImageEditor.css';

/** Pointer capture throws when the pointer is already gone; editing must not abort for that. */
const capturePointer = (element: Element | null, pointerId: number) => {
  try { (element as HTMLElement | null)?.setPointerCapture?.(pointerId); } catch { /* capture is an optimisation */ }
};

type History = { past: ImageEditorDocument[]; current: ImageEditorDocument; future: ImageEditorDocument[] };
const clone = <T,>(value: T): T => structuredClone(value);
const colors = ['#ffffff', '#17191f', '#f06b72', '#f2a052', '#f4cf45', '#7fd17c', '#63c7de', '#8d83d5'];

function ToolIcon({ tool }: { tool: EditorTool }) {
  const paths: Record<EditorTool, ReactNode> = {
    brush: <><path d="m4 20 4-1 11-11-3-3L5 16Z"/><path d="m14 6 3 3"/></>,
    sticker: <><path d="M12 3 14.7 8.4 21 9.3l-4.5 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.3l6.3-.9Z"/></>,
    text: <><path d="M5 5h14M12 5v14M8 19h8"/></>,
    crop: <><path d="M7 3v14a2 2 0 0 0 2 2h12M3 7h14a2 2 0 0 1 2 2v12"/></>,
    mosaic: <><rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><rect x="14" y="14" width="6" height="6"/></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[tool]}</svg>;
}

function StickerGlyph({ sticker }: { sticker: StickerLayer['sticker'] }) {
  if (sticker === 'moon') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 15.5A8 8 0 0 1 8.5 5 8.5 8.5 0 1 0 19 15.5Z"/></svg>;
  if (sticker === 'heart') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20S4 15.5 4 9.5A4.5 4.5 0 0 1 12 6.7a4.5 4.5 0 0 1 8 2.8C20 15.5 12 20 12 20Z"/></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={sticker === 'sparkle' ? 'M12 2c.7 6.2 3.8 9.3 10 10-6.2.7-9.3 3.8-10 10-.7-6.2-3.8-9.3-10-10 6.2-.7 9.3-3.8 10-10Z' : 'm12 3 2.7 5.4 6.3.9-4.5 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3L3 9.3l6.3-.9Z'}/></svg>;
}

export function MomentImageEditor({ url, initialDocument, onCancel, onComplete }: {
  url: string;
  initialDocument?: ImageEditorDocument;
  onCancel: () => void;
  onComplete: (result: { blob: Blob; document: ImageEditorDocument; width: number; height: number }) => Promise<void> | void;
}) {
  const initial = useRef(clone(initialDocument ?? createImageEditorDocument()));
  const [history, setHistory] = useState<History>(() => ({ past: [], current: clone(initial.current), future: [] }));
  const [tool, setTool] = useState<EditorTool>('crop');
  const [selectedId, setSelectedId] = useState<string>();
  const [brushColor, setBrushColor] = useState('#ffffff'); const [brushSize, setBrushSize] = useState(2.4);
  const [mosaicSize, setMosaicSize] = useState(8); const [mosaicStrength, setMosaicStrength] = useState(18);
  const [textDraft, setTextDraft] = useState(''); const [textColor, setTextColor] = useState('#ffffff');
  const [saving, setSaving] = useState(false); const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [recentStickers, setRecentStickers] = useState<Array<StickerLayer['sticker']>>([]);
  const [stageSide, setStageSide] = useState(0);
  const imageRef = useRef<HTMLImageElement>(null); const canvasRef = useRef<HTMLCanvasElement>(null); const stageRef = useRef<HTMLDivElement>(null);
  const gestureStart = useRef<ImageEditorDocument | undefined>(undefined); const activeStroke = useRef<string | undefined>(undefined);
  const pointers = useRef(new Map<number, { x: number; y: number }>()); const pinch = useRef<{ distance: number; angle: number; scale: number; rotation: number } | undefined>(undefined);
  const cropPinch = useRef<{ distance: number; zoom: number } | undefined>(undefined);
  const objectDrag = useRef<{ id: string; pointerId: number; x: number; y: number } | undefined>(undefined);

  const current = history.current;
  const dirty = JSON.stringify(current) !== JSON.stringify(initial.current);
  const requestCancel = useCallback(() => dirty ? setConfirmDiscard(true) : onCancel(), [dirty, onCancel]);
  const commit = useCallback((update: (document: ImageEditorDocument) => ImageEditorDocument) => setHistory(value => ({ past: [...value.past, clone(value.current)].slice(-60), current: update(clone(value.current)), future: [] })), []);
  const live = useCallback((update: (document: ImageEditorDocument) => ImageEditorDocument) => setHistory(value => ({ ...value, current: update(clone(value.current)) })), []);
  const begin = () => { if (!gestureStart.current) gestureStart.current = clone(current); };
  const finish = () => { const start = gestureStart.current; gestureStart.current = undefined; if (!start) return; setHistory(value => JSON.stringify(start) === JSON.stringify(value.current) ? value : ({ past: [...value.past, start].slice(-60), current: value.current, future: [] })); };
  const undo = () => setHistory(value => value.past.length ? { past: value.past.slice(0, -1), current: clone(value.past.at(-1)!), future: [clone(value.current), ...value.future] } : value);
  const redo = () => setHistory(value => value.future.length ? { past: [...value.past, clone(value.current)], current: clone(value.future[0]), future: value.future.slice(1) } : value);
  const selected = current.layers.find(layer => layer.id === selectedId);

  const redraw = useCallback(() => {
    if (!canvasRef.current || !imageRef.current?.complete || !imageRef.current.naturalWidth) return;
    renderImageEditorCanvas(canvasRef.current, imageRef.current, current, false, 900);
  }, [current]);
  useLayoutEffect(redraw, [redraw]);
  useLayoutEffect(() => {
    const element = stageRef.current; if (!element) return;
    const measure = () => { const box = element.getBoundingClientRect(); setStageSide(Math.min(box.width, box.height)); };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure); observer.observe(element); return () => observer.disconnect();
  }, []);
  useEffect(() => {
    // iOS keeps position:fixed anchored to the layout viewport; following the
    // visual viewport keeps the text field above the on-screen keyboard.
    const viewport = window.visualViewport; if (!viewport) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty('--mie-vvh', `${Math.round(viewport.height)}px`);
    update();
    viewport.addEventListener('resize', update); viewport.addEventListener('scroll', update);
    return () => { viewport.removeEventListener('resize', update); viewport.removeEventListener('scroll', update); root.style.removeProperty('--mie-vvh'); };
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); confirmDiscard ? setConfirmDiscard(false) : requestCancel(); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) commit(document => ({ ...document, layers: document.layers.filter(layer => layer.id !== selectedId) }));
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [commit, confirmDiscard, redo, requestCancel, selectedId, undo]);

  const point = (event: React.PointerEvent): EditorPoint => { const rect = stageRef.current!.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) }; };
  const updateLayerTransform = (id: string, transform: (value: StickerLayer['transform']) => StickerLayer['transform']) => live(document => ({ ...document, layers: document.layers.map(layer => layer.id === id && (layer.kind === 'sticker' || layer.kind === 'text') ? { ...layer, transform: clampTransform(transform(layer.transform)) } : layer) }));
  const handlePointerDown = (event: React.PointerEvent) => {
    if (!stageRef.current) return; pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY }); capturePointer(event.currentTarget, event.pointerId);
    if ((tool === 'brush' || tool === 'mosaic') && event.isPrimary) {
      begin(); const id = crypto.randomUUID(); activeStroke.current = id; const p = point(event);
      live(document => ({ ...document, layers: [...document.layers, tool === 'brush' ? { id, kind: 'brush', color: brushColor, size: brushSize, points: [p] } : { id, kind: 'mosaic', size: mosaicSize, strength: mosaicStrength, points: [p] }] }));
    } else if (tool === 'crop') begin();
  };
  const handlePointerMove = (event: React.PointerEvent) => {
    const previous = pointers.current.get(event.pointerId); if (!previous) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activeStroke.current) { const p = point(event); live(document => ({ ...document, layers: document.layers.map(layer => layer.id === activeStroke.current && (layer.kind === 'brush' || layer.kind === 'mosaic') ? { ...layer, points: [...layer.points, p] } : layer) })); return; }
    const list = [...pointers.current.values()];
    if (list.length >= 2 && selected && (selected.kind === 'sticker' || selected.kind === 'text')) {
      begin(); const distance = Math.hypot(list[1].x - list[0].x, list[1].y - list[0].y); const angle = Math.atan2(list[1].y - list[0].y, list[1].x - list[0].x) * 180 / Math.PI;
      if (!pinch.current) pinch.current = { distance, angle, scale: selected.transform.scale, rotation: selected.transform.rotation };
      const start = pinch.current; updateLayerTransform(selected.id, value => ({ ...value, scale: start.scale * distance / Math.max(1, start.distance), rotation: start.rotation + angle - start.angle })); return;
    }
    if (list.length >= 2 && tool === 'crop') {
      begin();
      const distance = Math.hypot(list[1].x - list[0].x, list[1].y - list[0].y);
      if (!cropPinch.current) cropPinch.current = { distance, zoom: current.crop.zoom };
      const start = cropPinch.current;
      live(document => ({ ...document, crop: { ...document.crop, zoom: Math.max(1, Math.min(3, start.zoom * distance / Math.max(1, start.distance))) } }));
      return;
    }
    if (objectDrag.current?.pointerId === event.pointerId) {
      begin();
      const rect = stageRef.current!.getBoundingClientRect();
      const dx = (event.clientX - objectDrag.current.x) / rect.width;
      const dy = (event.clientY - objectDrag.current.y) / rect.height;
      objectDrag.current.x = event.clientX;
      objectDrag.current.y = event.clientY;
      updateLayerTransform(objectDrag.current.id, value => ({ ...value, x: value.x + dx, y: value.y + dy }));
      return;
    }
    if (tool === 'crop') {
      const rect = stageRef.current!.getBoundingClientRect(); const dx = (event.clientX - previous.x) / rect.width * 100; const dy = (event.clientY - previous.y) / rect.height * 100;
      live(document => ({ ...document, crop: { ...document.crop, x: Math.max(0, Math.min(100, document.crop.x - dx)), y: Math.max(0, Math.min(100, document.crop.y - dy)) } }));
    }
  };
  const handlePointerUp = (event: React.PointerEvent) => { pointers.current.delete(event.pointerId); if (objectDrag.current?.pointerId === event.pointerId) objectDrag.current = undefined; if (pointers.current.size < 2) { pinch.current = undefined; cropPinch.current = undefined; } if (!pointers.current.size) { activeStroke.current = undefined; finish(); } };

  const addSticker = (sticker: StickerLayer['sticker']) => { const id = crypto.randomUUID(); commit(document => ({ ...document, layers: [...document.layers, { id, kind: 'sticker', sticker, transform: { x: .5, y: .5, scale: 1, rotation: 0 } }] })); setRecentStickers(value => [sticker, ...value.filter(entry => entry !== sticker)].slice(0, 4)); setSelectedId(id); };
  const addText = () => { const value = textDraft.trim(); if (!value) return; const id = crypto.randomUUID(); commit(document => ({ ...document, layers: [...document.layers, { id, kind: 'text', text: value, color: textColor, size: 8, align: 'center', strokeColor: '#17191f', strokeWidth: 1.5, background: '#ffffff', backgroundAlpha: .75, transform: { x: .5, y: .35, scale: 1, rotation: 0 } }] })); setSelectedId(id); setTextDraft(''); };
  const patchSelected = (patch: Partial<TextLayer>) => commit(document => ({ ...document, layers: document.layers.map(layer => layer.id === selectedId && layer.kind === 'text' ? { ...layer, ...patch } : layer) }));
  const removeSelected = () => { if (!selectedId) return; commit(document => ({ ...document, layers: document.layers.filter(layer => layer.id !== selectedId) })); setSelectedId(undefined); };
  const moveSelected = (delta: number) => commit(document => { const index = document.layers.findIndex(layer => layer.id === selectedId); if (index < 0) return document; const layers = [...document.layers]; const [layer] = layers.splice(index, 1); layers.splice(Math.max(0, Math.min(layers.length, index + delta)), 0, layer); return { ...document, layers }; });
  const done = async () => {
    if (!imageRef.current || saving) return; setSaving(true); setError('');
    try { const blob = await renderImageEditorBlob(imageRef.current, current); const { width, height } = outputSize(imageRef.current, current.crop.aspect); await onComplete({ blob, document: current, width, height }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : '圖片輸出失敗'); setSaving(false); }
  };
  const app = document.getElementById('app'); if (!app) return null;
  return createPortal(<section className="moment-image-editor" role="dialog" aria-modal="true" aria-label="圖片編輯器" data-pet-safe-region="interactive">
    <header className="mie-header"><button type="button" onClick={requestCancel}>取消</button><div><button type="button" onClick={undo} disabled={!history.past.length} aria-label="復原"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 5 11l4 4"/><path d="M5 11h8a6 6 0 0 1 6 6"/></svg></button><button type="button" onClick={redo} disabled={!history.future.length} aria-label="重做"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 7 4 4-4 4"/><path d="M19 11h-8a6 6 0 0 0-6 6"/></svg></button></div><button type="button" className="is-primary" onClick={() => void done()} disabled={saving}>{saving ? '輸出中' : '完成'}</button></header>
    <div className={`mie-workspace is-${current.crop.aspect.replace(':', '-')} is-tool-${tool}`} ref={stageRef} style={{ '--mie-stage-min': `${stageSide || 1}px`, '--mie-sticker-size': `${stickerPreviewSize(stageSide || 1)}px` } as CSSProperties} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp}>
      <img ref={imageRef} src={url} alt="原始圖片" onLoad={redraw} hidden />
      <canvas ref={canvasRef} aria-label="圖片編輯預覽" />
      {current.layers.filter((layer): layer is StickerLayer | TextLayer => layer.kind === 'sticker' || layer.kind === 'text').map(layer => <button key={layer.id} type="button" className={`mie-object is-${layer.kind}${selectedId === layer.id ? ' is-selected' : ''}`} style={{ left: `${layer.transform.x * 100}%`, top: `${layer.transform.y * 100}%`, transform: `translate(${layer.kind === 'text' ? (layer.align === 'left' ? '-0.28em' : layer.align === 'right' ? 'calc(-100% + 0.28em)' : '-50%') : '-50%'}, -50%) rotate(${layer.transform.rotation}deg) scale(${layer.transform.scale})`, color: layer.kind === 'text' ? layer.color : undefined, fontSize: layer.kind === 'text' ? `${textFontSize(layer.size, stageSide || 1)}px` : undefined, WebkitTextStroke: layer.kind === 'text' ? `${textStrokeWidth(layer.strokeWidth, stageSide || 1)}px ${layer.strokeColor}` : undefined, background: layer.kind === 'text' && layer.backgroundAlpha ? `color-mix(in srgb, ${layer.background} ${layer.backgroundAlpha * 100}%, transparent)` : undefined }} aria-label={`選取${layer.kind === 'text' ? '文字' : '貼圖'}`} onPointerDown={event => { setSelectedId(layer.id); objectDrag.current = { id: layer.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY }; begin(); }}>{layer.kind === 'text' ? layer.text : <StickerGlyph sticker={layer.sticker}/>}</button>)}
    </div>
    {error && <p className="mie-error" role="alert">{error}</p>}
    <div className="mie-panel">
      {tool === 'sticker' && <div className="mie-stickers" aria-label="貼圖">{recentStickers.length > 0 && <><p>最近使用</p><div>{recentStickers.map(sticker => <button type="button" key={`recent-${sticker}`} onClick={() => addSticker(sticker)} aria-label={`再次加入${sticker}貼圖`}><StickerGlyph sticker={sticker}/></button>)}</div></>}<p>月光圖形</p><div>{(['star','moon','heart','sparkle'] as const).map(sticker => <button type="button" key={sticker} onClick={() => addSticker(sticker)} aria-label={`加入${sticker}貼圖`}><StickerGlyph sticker={sticker}/></button>)}</div></div>}
      {tool === 'text' && <div className="mie-text-tools"><div><input value={textDraft} onChange={event => setTextDraft(event.target.value)} onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest' })} placeholder="輸入文字" aria-label="新增文字內容"/><button type="button" onClick={addText} disabled={!textDraft.trim()}>加入</button></div>{selected?.kind === 'text' && <><label>內容<input value={selected.text} onChange={event => patchSelected({ text: event.target.value })} onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest' })} aria-label="編輯文字內容"/></label><label>大小<input type="range" min="4" max="18" value={selected.size} onChange={event => patchSelected({ size: Number(event.target.value) })}/></label><label>描邊<input type="range" min="0" max="5" step=".5" value={selected.strokeWidth} onChange={event => patchSelected({ strokeWidth: Number(event.target.value) })}/></label><label>描邊色<input type="color" value={selected.strokeColor} onChange={event => patchSelected({ strokeColor: event.target.value })}/></label><label>背景<input type="range" min="0" max="1" step=".1" value={selected.backgroundAlpha} onChange={event => patchSelected({ backgroundAlpha: Number(event.target.value) })}/></label><label>背景色<input type="color" value={selected.background} onChange={event => patchSelected({ background: event.target.value })}/></label><div className="mie-aspects" role="group" aria-label="文字對齊">{(['left','center','right'] as const).map(align => <button type="button" key={align} aria-pressed={selected.align === align} onClick={() => patchSelected({ align })}>{align === 'left' ? '靠左' : align === 'right' ? '靠右' : '置中'}</button>)}</div></>}</div>}
      {(tool === 'brush' || tool === 'text') && <div className="mie-colors">{colors.map(color => <button key={color} type="button" aria-label={`選擇顏色 ${color}`} aria-pressed={(tool === 'brush' ? brushColor : textColor) === color} style={{ background: color }} onClick={() => tool === 'brush' ? setBrushColor(color) : (setTextColor(color), selected?.kind === 'text' && patchSelected({ color }))}/>)}</div>}
      {tool === 'brush' && <label className="mie-range">畫筆粗細<input type="range" min=".8" max="10" step=".2" value={brushSize} onChange={event => setBrushSize(Number(event.target.value))}/></label>}
      {tool === 'mosaic' && <div className="mie-ranges"><label>筆刷尺寸<input type="range" min="3" max="20" value={mosaicSize} onChange={event => setMosaicSize(Number(event.target.value))}/></label><label>像素強度<input type="range" min="8" max="32" value={mosaicStrength} onChange={event => setMosaicStrength(Number(event.target.value))}/></label></div>}
      {tool === 'crop' && <><div className="mie-aspects" role="group" aria-label="裁切比例">{(['original','1:1','4:5'] as MomentMediaAspect[]).map(aspect => <button type="button" key={aspect} aria-pressed={current.crop.aspect === aspect} onClick={() => commit(document => ({ ...document, crop: { ...document.crop, aspect } }))}>{aspect === 'original' ? 'Original' : aspect}</button>)}</div><label className="mie-range">圖片縮放<input type="range" min="1" max="3" step=".05" value={current.crop.zoom} onPointerDown={begin} onPointerUp={finish} onChange={event => live(document => ({ ...document, crop: { ...document.crop, zoom: Number(event.target.value) } }))}/></label></>}
      {selected && (selected.kind === 'sticker' || selected.kind === 'text') && <div className="mie-layer-controls"><label>圖層縮放<input type="range" min=".35" max="4" step=".05" value={selected.transform.scale} onChange={event => updateLayerTransform(selected.id, value => ({ ...value, scale: Number(event.target.value) }))}/></label><label>旋轉<input type="range" min="-180" max="180" value={selected.transform.rotation} onChange={event => updateLayerTransform(selected.id, value => ({ ...value, rotation: Number(event.target.value) }))}/></label><div className="mie-layer-actions"><button type="button" onClick={() => moveSelected(-1)}>下移</button><button type="button" onClick={() => moveSelected(1)}>上移</button><button type="button" className="is-danger" onClick={removeSelected}>删除</button></div></div>}
    </div>
    <nav className="mie-tools" aria-label="圖片工具">{(['brush','sticker','text','crop','mosaic'] as EditorTool[]).map(item => <button type="button" key={item} aria-pressed={tool === item} onClick={() => setTool(item)}><ToolIcon tool={item}/><span>{{brush:'畫筆',sticker:'貼圖',text:'文字',crop:'裁切',mosaic:'馬賽克'}[item]}</span></button>)}</nav>
    {confirmDiscard && <div className="mie-confirm" onPointerDown={event => { if (event.target === event.currentTarget) setConfirmDiscard(false); }}><div role="alertdialog" aria-modal="true" aria-labelledby="mie-discard-title"><h2 id="mie-discard-title">放棄圖片編輯？</h2><p>尚未完成的圖層與筆畫不會套用。</p><div><button type="button" onClick={() => setConfirmDiscard(false)}>繼續編輯</button><button type="button" className="is-danger" onClick={onCancel}>放棄</button></div></div></div>}
  </section>, app);
}

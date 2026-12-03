import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import JSZip from 'jszip';
import type { CursorPendingFrames } from '@/features/cursor/cursorStudioDraft';
import {
  ALPHA_THRESHOLDS,
  applyHeroPresets,
  buildManifest,
  buildProject,
  createDefaultSlots,
  createSlot,
  CURSOR_SLOT_IDS,
  expandRect,
  getOutputDimensions,
  hotspotFromNormalized,
  measureAlphaBounds,
  normalizedFromHotspot,
  parseProject,
  safeRect,
  sanitizeFilename,
  splitGridRects,
  type SizeMode,
  type SpriteSlot,
} from '@/features/cursor/spriteCutterMath';
import { canvasToPngBlob, downloadBlob, drawSlotToCanvas } from '@/features/cursor/spriteCutterRender';

interface Props {
  onApplyToSimulator: (frames: CursorPendingFrames) => void;
  isActive?: boolean;
}

const SIZE_OPTIONS: { id: SizeMode; label: string }[] = [
  { id: '32', label: '32' },
  { id: '40', label: '40' },
  { id: '48', label: '48' },
  { id: '64', label: '64' },
  { id: 'source', label: '原尺寸' },
  { id: 'custom', label: '自訂' },
];

type DragKind = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se' | 'pan';

function cursorFor(kind: DragKind | null): string {
  if (kind === 'move') return 'move';
  if (kind === 'pan') return 'grab';
  if (kind === 'n' || kind === 's') return 'ns-resize';
  if (kind === 'e' || kind === 'w') return 'ew-resize';
  if (kind === 'nw' || kind === 'se') return 'nwse-resize';
  if (kind === 'ne' || kind === 'sw') return 'nesw-resize';
  return 'crosshair';
}

export function CursorSpriteCutterPane({ onApplyToSimulator, isActive = true }: Props) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [sourceBytes, setSourceBytes] = useState(0);
  const [mime, setMime] = useState('');
  const [slots, setSlots] = useState<SpriteSlot[]>(() => createDefaultSlots());
  const [active, setActive] = useState(0);
  const [threshold, setThreshold] = useState(8);
  const [relativeImport, setRelativeImport] = useState(true);
  const [status, setStatus] = useState('匯入 Sprite Sheet 後即可裁切。進度只留在這次開啟，請自行匯出。');
  const [busy, setBusy] = useState(false);
  const [hotspotPick, setHotspotPick] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const stageRef = useRef<HTMLCanvasElement>(null);
  const sourceCanvas = useRef<HTMLCanvasElement | null>(null);
  const alphaData = useRef<Uint8ClampedArray | null>(null);
  const [view, setView] = useState({ zoom: 1, ox: 0, oy: 0 });
  const drag = useRef<{ kind: DragKind; x: number; y: number; cx: number; cy: number; rect: SpriteSlot['rect']; ox: number; oy: number } | null>(null);
  const owned = useRef(new Set<string>());
  const fileRef = useRef<HTMLInputElement>(null);
  const projectRef = useRef<HTMLInputElement>(null);
  const slot = slots[active] ?? slots[0];
  const sourceW = image?.naturalWidth ?? 0;
  const sourceH = image?.naturalHeight ?? 0;

  useEffect(() => () => { owned.current.forEach((url) => URL.revokeObjectURL(url)); owned.current.clear(); }, []);

  const remember = (url: string) => { owned.current.add(url); return url; };

  const fitView = useCallback((img: HTMLImageElement) => {
    const canvas = stageRef.current;
    if (!canvas) return;
    const pad = 16;
    const zoom = Math.min((canvas.clientWidth - pad) / img.naturalWidth, (canvas.clientHeight - pad) / img.naturalHeight, 8);
    setView({
      zoom: Math.max(0.05, zoom),
      ox: (canvas.clientWidth - img.naturalWidth * zoom) / 2,
      oy: (canvas.clientHeight - img.naturalHeight * zoom) / 2,
    });
  }, []);

  const [stageTick, setStageTick] = useState(0);
  useEffect(() => {
    const canvas = stageRef.current;
    if (!canvas || !isActive) return undefined;
    const frame = requestAnimationFrame(() => {
      if (image) fitView(image);
      setStageTick((value) => value + 1);
    });
    const observer = new ResizeObserver(() => setStageTick((value) => value + 1));
    observer.observe(canvas);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [isActive, image, fitView]);

  const loadFile = async (file?: File | null) => {
    if (!file) return;
    if (!/^image\/(png|webp)$/.test(file.type)) { setStatus('請選擇 PNG 或 WebP 圖片。'); return; }
    if (file.size > 16 * 1024 * 1024) { setStatus('圖片需小於 16 MB。'); return; }
    const url = remember(URL.createObjectURL(file));
    setBusy(true);
    try {
      const next = new Image();
      next.src = url;
      await next.decode();
      if (next.naturalWidth > 8192 || next.naturalHeight > 8192) throw new Error('too large');
      const canvas = document.createElement('canvas');
      canvas.width = next.naturalWidth;
      canvas.height = next.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas');
      ctx.drawImage(next, 0, 0);
      sourceCanvas.current = canvas;
      alphaData.current = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      setImage(next);
      setSourceName(file.name);
      setSourceBytes(file.size);
      setMime(file.type);
      setSlots((current) => current.map((item, index) => {
        const rect = relativeImport
          ? { x: item.relative[0] * next.naturalWidth, y: item.relative[1] * next.naturalHeight, w: item.relative[2] * next.naturalWidth, h: item.relative[3] * next.naturalHeight }
          : item.rect;
        return createSlot({ ...item, rect }, index, next.naturalWidth, next.naturalHeight);
      }));
      requestAnimationFrame(() => fitView(next));
      setStatus(`已載入 ${file.name}（${next.naturalWidth}×${next.naturalHeight}）。原始圖只留在這次工作階段。`);
    } catch {
      URL.revokeObjectURL(url);
      owned.current.delete(url);
      setStatus('圖片無法讀取或超過 8192 px。');
    } finally { setBusy(false); }
  };

  const patchSlot = (index: number, update: Partial<SpriteSlot> | ((current: SpriteSlot) => SpriteSlot)) => {
    setSlots((current) => current.map((item, i) => {
      if (i !== index) return item;
      const next = typeof update === 'function' ? update(item) : { ...item, ...update };
      if (sourceW && sourceH && next.rect) {
        const rect = safeRect(next.rect, sourceW, sourceH);
        return { ...next, rect, relative: [rect.x / sourceW, rect.y / sourceH, rect.w / sourceW, rect.h / sourceH] };
      }
      return next;
    }));
  };

  const alpha = useMemo(() => {
    if (!alphaData.current || !slot || !sourceW) return null;
    return measureAlphaBounds(alphaData.current, sourceW, sourceH, slot.rect, threshold);
  }, [slot, sourceW, sourceH, threshold, slots, active]);

  useEffect(() => {
    if (!image || !slot || !sourceCanvas.current) { setPreviewUrl(''); return; }
    try {
      const rendered = drawSlotToCanvas(sourceCanvas.current, sourceW, sourceH, slot);
      const url = remember(rendered.canvas.toDataURL('image/png'));
      setPreviewUrl(url);
    } catch { setPreviewUrl(''); }
  }, [image, slot, sourceW, sourceH, slots, active]);

  const toImage = (cx: number, cy: number) => ({ x: (cx - view.ox) / view.zoom, y: (cy - view.oy) / view.zoom });

  const hitHandle = (ix: number, iy: number, rect: SpriteSlot['rect']): DragKind | null => {
    const pad = 8 / view.zoom;
    const x1 = rect.x + rect.w;
    const y1 = rect.y + rect.h;
    const near = (x: number, y: number) => Math.abs(ix - x) <= pad && Math.abs(iy - y) <= pad;
    if (near(rect.x, rect.y)) return 'nw';
    if (near(x1, rect.y)) return 'ne';
    if (near(rect.x, y1)) return 'sw';
    if (near(x1, y1)) return 'se';
    if (Math.abs(iy - rect.y) <= pad && ix >= rect.x && ix <= x1) return 'n';
    if (Math.abs(iy - y1) <= pad && ix >= rect.x && ix <= x1) return 's';
    if (Math.abs(ix - rect.x) <= pad && iy >= rect.y && iy <= y1) return 'w';
    if (Math.abs(ix - x1) <= pad && iy >= rect.y && iy <= y1) return 'e';
    if (ix >= rect.x && iy >= rect.y && ix <= x1 && iy <= y1) return 'move';
    return null;
  };

  useEffect(() => {
    const canvas = stageRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#1a232a';
    ctx.fillRect(0, 0, width, height);
    if (!image) {
      ctx.fillStyle = '#8a969e';
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('拖入或選擇 Sprite Sheet', width / 2, height / 2);
      return;
    }
    ctx.imageSmoothingEnabled = view.zoom < 1;
    ctx.drawImage(image, view.ox, view.oy, image.naturalWidth * view.zoom, image.naturalHeight * view.zoom);
    const r = slot.rect;
    const x = view.ox + r.x * view.zoom;
    const y = view.oy + r.y * view.zoom;
    const w = r.w * view.zoom;
    const h = r.h * view.zoom;
    ctx.fillStyle = 'rgba(8,12,16,.45)';
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.rect(x, y, w, h);
    ctx.fill('evenodd');
    ctx.strokeStyle = '#7ad4c0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    const handles = [[x, y], [x + w, y], [x, y + h], [x + w, y + h], [x + w / 2, y], [x + w / 2, y + h], [x, y + h / 2], [x + w, y + h / 2]];
    ctx.fillStyle = '#f1f0ec';
    for (const [hx, hy] of handles) { ctx.fillRect(hx - 4, hy - 4, 8, 8); ctx.strokeRect(hx - 4, hy - 4, 8, 8); }
    if (alpha?.box) {
      ctx.strokeStyle = 'rgba(255,196,120,.9)';
      ctx.strokeRect(view.ox + alpha.box.x * view.zoom, view.oy + alpha.box.y * view.zoom, alpha.box.w * view.zoom, alpha.box.h * view.zoom);
    }
  }, [image, slot, view, alpha, slots, isActive, stageTick]);

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!image || !slot) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const { x, y } = toImage(event.clientX - bounds.left, event.clientY - bounds.top);
    const kind = event.shiftKey || event.button === 1 ? 'pan' : hitHandle(x, y, slot.rect) ?? 'pan';
    drag.current = { kind, x, y, cx: event.clientX, cy: event.clientY, rect: { ...slot.rect }, ox: view.ox, oy: view.oy };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    const { x, y } = toImage(event.clientX - bounds.left, event.clientY - bounds.top);
    if (!drag.current) {
      canvas.style.cursor = cursorFor(slot && image ? hitHandle(x, y, slot.rect) : null);
      return;
    }
    const { kind, x: sx, y: sy, cx, cy, rect, ox, oy } = drag.current;
    if (kind === 'pan') {
      setView((current) => ({ ...current, ox: ox + (event.clientX - cx), oy: oy + (event.clientY - cy) }));
      return;
    }
    let next = { ...rect };
    const dx = x - sx;
    const dy = y - sy;
    if (kind.includes('w')) { next.x = rect.x + dx; next.w = rect.w - dx; }
    if (kind.includes('e')) next.w = rect.w + dx;
    if (kind.includes('n')) { next.y = rect.y + dy; next.h = rect.h - dy; }
    if (kind.includes('s')) next.h = rect.h + dy;
    if (kind === 'move') { next.x = rect.x + dx; next.y = rect.y + dy; }
    if (next.w < 1) { next.x = next.x + next.w - 1; next.w = 1; }
    if (next.h < 1) { next.y = next.y + next.h - 1; next.h = 1; }
    patchSlot(active, { rect: next });
  };

  const onPointerUp = () => { drag.current = null; };

  const zoomBy = (factor: number) => {
    const canvas = stageRef.current;
    if (!canvas || !image) return;
    const cx = canvas.clientWidth / 2;
    const cy = canvas.clientHeight / 2;
    setView((current) => {
      const zoom = Math.max(0.05, Math.min(16, current.zoom * factor));
      const ix = (cx - current.ox) / current.zoom;
      const iy = (cy - current.oy) / current.zoom;
      return { zoom, ox: cx - ix * zoom, oy: cy - iy * zoom };
    });
  };

  const sourceMeta = image ? { name: sourceName, width: sourceW, height: sourceH, mime, sizeBytes: sourceBytes } : null;

  const exportCurrent = async () => {
    if (!sourceCanvas.current || !slot) { setStatus('請先匯入圖片。'); return; }
    const rendered = drawSlotToCanvas(sourceCanvas.current, sourceW, sourceH, slot);
    downloadBlob(await canvasToPngBlob(rendered.canvas), slot.filename);
    setStatus(`已下載 ${slot.filename}。`);
  };

  const exportJson = (kind: 'project' | 'manifest') => {
    if (kind === 'project') {
      downloadBlob(new Blob([JSON.stringify(buildProject(slots, sourceMeta, { alphaThreshold: threshold, relativeImport }), null, 2) + '\n'], { type: 'application/json' }), 'cursor-sprite-cut-project.json');
      setStatus('Project JSON 已匯出；原始圖片不會寫進 JSON。');
      return;
    }
    if (!sourceCanvas.current || !image) { setStatus('請先匯入圖片。'); return; }
    const outputs = slots.map((item) => {
      const rendered = drawSlotToCanvas(sourceCanvas.current!, sourceW, sourceH, item);
      return { width: rendered.width, height: rendered.height, hotspot: item.use === 'cursor' ? rendered.hotspot : null };
    });
    downloadBlob(new Blob([JSON.stringify(buildManifest(slots, sourceMeta, threshold, outputs), null, 2) + '\n'], { type: 'application/json' }), 'cursor-sprite-manifest.json');
    setStatus('Manifest 已匯出。');
  };

  const exportZip = async () => {
    if (!sourceCanvas.current || !image) { setStatus('請先匯入圖片。'); return; }
    const names = slots.map((item) => item.filename.toLowerCase());
    if (new Set(names).size !== names.length) { setStatus('ZIP 匯出失敗：有 Sprite 使用重複的輸出檔名。'); return; }
    setBusy(true);
    try {
      const zip = new JSZip();
      const outputs = [];
      for (const item of slots) {
        const rendered = drawSlotToCanvas(sourceCanvas.current, sourceW, sourceH, item);
        zip.file(item.filename, await canvasToPngBlob(rendered.canvas));
        outputs.push({ width: rendered.width, height: rendered.height, hotspot: item.use === 'cursor' ? rendered.hotspot : null });
      }
      zip.file('cursor-sprite-manifest.json', JSON.stringify(buildManifest(slots, sourceMeta, threshold, outputs), null, 2) + '\n');
      zip.file('cursor-sprite-cut-project.json', JSON.stringify(buildProject(slots, sourceMeta, { alphaThreshold: threshold, relativeImport }), null, 2) + '\n');
      downloadBlob(await zip.generateAsync({ type: 'blob' }), 'cursor-sprite-assets-v2.zip');
      setStatus(`已建立離線 ZIP：${slots.length} 張 PNG + Manifest / Project。`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'ZIP 匯出失敗。');
    } finally { setBusy(false); }
  };

  const applyToStudio = async () => {
    if (!sourceCanvas.current || !image) { setStatus('請先匯入圖片。'); return; }
    setBusy(true);
    try {
      const frames: Partial<CursorPendingFrames> = {};
      for (const id of CURSOR_SLOT_IDS) {
        const item = slots.find((entry) => entry.id === id && entry.use === 'cursor');
        if (!item) continue;
        const rendered = drawSlotToCanvas(sourceCanvas.current, sourceW, sourceH, item);
        const blob = await canvasToPngBlob(rendered.canvas);
        const file = new File([blob], item.filename, { type: 'image/png' });
        const url = remember(URL.createObjectURL(file));
        frames[id] = { url, file, width: rendered.width, height: rendered.height, hotspotX: rendered.hotspot.x, hotspotY: rendered.hotspot.y };
      }
      if (!frames.default) throw new Error('請至少保留一個 Default Cursor 欄位。');
      onApplyToSimulator(frames as CursorPendingFrames);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '無法套用到模擬器。');
    } finally { setBusy(false); }
  };

  const loadProject = async (file?: File | null) => {
    if (!file) return;
    try {
      const parsed = parseProject(JSON.parse(await file.text()), sourceW, sourceH);
      setSlots(parsed.slots);
      setActive(0);
      setThreshold(parsed.settings.alphaThreshold);
      setRelativeImport(parsed.settings.relativeImport);
      setStatus(image ? '已載入 Project，裁切框已套用到目前圖片。' : '已載入 Project。匯入圖片後會依相對位置套用裁切框。');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '專案無法讀取。');
    }
  };

  const out = slot ? getOutputDimensions(slot) : { w: 48, h: 48 };
  const hot = slot ? hotspotFromNormalized(slot.hotU, slot.hotV, out.w, out.h) : { x: 0, y: 0 };

  return (
    <div className="cursor-cutter">
      <div className="cursor-cutter-toolbar">
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>匯入 Sheet</button>
        <button type="button" disabled={busy} onClick={() => projectRef.current?.click()}>載入專案</button>
        <button type="button" disabled={busy} onClick={() => exportJson('project')}>儲存專案</button>
        <button type="button" disabled={busy || !image} onClick={() => void exportZip()}>匯出 ZIP</button>
        <input ref={fileRef} type="file" accept="image/png,image/webp" hidden onChange={(event) => { void loadFile(event.target.files?.[0]); event.target.value = ''; }} />
        <input ref={projectRef} type="file" accept="application/json,.json" hidden onChange={(event) => { void loadProject(event.target.files?.[0]); event.target.value = ''; }} />
      </div>
      <div
        className="cursor-cutter-stage-wrap"
        onDragOver={(event) => { event.preventDefault(); }}
        onDrop={(event) => { event.preventDefault(); void loadFile(event.dataTransfer.files?.[0]); }}
      >
        <canvas
          ref={stageRef}
          className="cursor-cutter-stage"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-label="裁切畫布"
        />
        <div className="cursor-cutter-zoom">
          <button type="button" disabled={!image} onClick={() => image && fitView(image)}>適應</button>
          <button type="button" disabled={!image} onClick={() => zoomBy(1 / 1.25)}>−</button>
          <button type="button" disabled={!image} onClick={() => zoomBy(1.25)}>＋</button>
        </div>
      </div>
      <div className="cursor-cutter-slots" role="tablist" aria-label="Sprite 欄位">
        {slots.map((item, index) => (
          <button type="button" key={item.id + index} role="tab" aria-selected={index === active} disabled={busy} onClick={() => setActive(index)}>
            {item.name}
          </button>
        ))}
        <button type="button" disabled={busy || slots.length >= 200} onClick={() => { setSlots((current) => [...current, createSlot({}, current.length, sourceW, sourceH)]); setActive(slots.length); }}>+ 新增</button>
      </div>
      <div className="cursor-cutter-slot-actions">
        <button type="button" disabled={!image || busy} onClick={() => {
          const rects = splitGridRects(sourceW, sourceH, Math.min(4, slots.length));
          setSlots((current) => current.map((item, index) => (rects[index] ? { ...item, rect: rects[index], relative: [rects[index].x / sourceW, rects[index].y / sourceH, rects[index].w / sourceW, rects[index].h / sourceH] } : item)));
          setStatus('已設定前四格為四等分起始框，請手動覆核。');
        }}>建議四等分</button>
        <button type="button" disabled={!image || busy} onClick={() => { setSlots((current) => applyHeroPresets(current, sourceW, sourceH)); setStatus('已套用角色 Sheet 起始框（依相對位置映射）。Hotspot 仍請人工核對。'); }}>角色起始框</button>
        {slots.length > 1 && <button type="button" disabled={busy} onClick={() => { setSlots((current) => current.filter((_, index) => index !== active)); setActive((value) => Math.max(0, value - 1)); }}>刪除欄位</button>}
      </div>
      {slot && (
        <div className="cursor-cutter-fields">
          <label>名稱<input value={slot.name} disabled={busy} onChange={(event) => patchSlot(active, { name: event.target.value })} /></label>
          <label>檔名<input value={slot.filename} disabled={busy} onChange={(event) => patchSlot(active, { filename: sanitizeFilename(event.target.value) })} /></label>
          <label>用途<select value={slot.use} disabled={busy} onChange={(event) => patchSlot(active, { use: event.target.value === 'particle' ? 'particle' : 'cursor' })}><option value="cursor">指針</option><option value="particle">粒子</option></select></label>
          <label>X<input type="number" value={slot.rect.x} disabled={busy || !image} onChange={(event) => patchSlot(active, { rect: { ...slot.rect, x: Number(event.target.value) } })} /></label>
          <label>Y<input type="number" value={slot.rect.y} disabled={busy || !image} onChange={(event) => patchSlot(active, { rect: { ...slot.rect, y: Number(event.target.value) } })} /></label>
          <label>寬<input type="number" value={slot.rect.w} disabled={busy || !image} onChange={(event) => patchSlot(active, { rect: { ...slot.rect, w: Number(event.target.value) } })} /></label>
          <label>高<input type="number" value={slot.rect.h} disabled={busy || !image} onChange={(event) => patchSlot(active, { rect: { ...slot.rect, h: Number(event.target.value) } })} /></label>
          <label>輸出<select value={slot.mode} disabled={busy} onChange={(event) => patchSlot(active, { mode: event.target.value as SizeMode })}>{SIZE_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
          {slot.mode === 'custom' && <>
            <label>自訂寬<input type="number" value={slot.customW} disabled={busy} onChange={(event) => patchSlot(active, { customW: Number(event.target.value) })} /></label>
            <label>自訂高<input type="number" value={slot.customH} disabled={busy} onChange={(event) => patchSlot(active, { customH: Number(event.target.value) })} /></label>
          </>}
          <label>邊距<input type="number" min={0} max={256} value={slot.padding} disabled={busy} onChange={(event) => patchSlot(active, { padding: Number(event.target.value) })} /></label>
          <label>取樣<select value={slot.sampling} disabled={busy} onChange={(event) => patchSlot(active, { sampling: event.target.value === 'smooth' ? 'smooth' : 'nearest' })}><option value="nearest">最近鄰</option><option value="smooth">平滑</option></select></label>
          <label>Hotspot X<input type="number" min={0} max={Math.max(out.w - 1, 0)} value={hot.x} disabled={busy} onChange={(event) => patchSlot(active, normalizedFromHotspot(Number(event.target.value), hot.y, out.w, out.h))} /></label>
          <label>Hotspot Y<input type="number" min={0} max={Math.max(out.h - 1, 0)} value={hot.y} disabled={busy} onChange={(event) => patchSlot(active, normalizedFromHotspot(hot.x, Number(event.target.value), out.w, out.h))} /></label>
        </div>
      )}
      <div className="cursor-cutter-preview-row">
        <div className="cursor-cutter-preview">
          {previewUrl ? <img src={previewUrl} alt="" style={{ width: out.w, height: out.h, imageRendering: slot?.sampling === 'smooth' ? 'auto' : 'pixelated' }} onClick={(event) => {
            if (!hotspotPick || !slot) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            const x = Math.round((event.clientX - bounds.left) / bounds.width * (out.w - 1));
            const y = Math.round((event.clientY - bounds.top) / bounds.height * (out.h - 1));
            patchSlot(active, normalizedFromHotspot(x, y, out.w, out.h));
            setHotspotPick(false);
            setStatus('已在預覽上設定 Hotspot。');
          }} /> : <span>尚未裁切</span>}
          {previewUrl && <i style={{ left: `${((hot.x + 0.5) / out.w) * 100}%`, top: `${((hot.y + 0.5) / out.h) * 100}%` }} aria-hidden="true" />}
        </div>
        <div className="cursor-cutter-preview-actions">
          <button type="button" disabled={!image || busy} aria-pressed={hotspotPick} onClick={() => setHotspotPick((value) => !value)}>{hotspotPick ? '點預覽以設定' : '在預覽設 Hotspot'}</button>
          <button type="button" disabled={busy} onClick={() => patchSlot(active, { hotU: 0.5, hotV: 0.5 })}>Hotspot 置中</button>
          <button type="button" disabled={!image || busy} onClick={() => void exportCurrent()}>下載 PNG</button>
          <button type="button" disabled={busy || !image} onClick={() => exportJson('manifest')}>匯出 Manifest</button>
        </div>
      </div>
      <div className="cursor-cutter-alpha">
        <label>Alpha 門檻<select value={threshold} disabled={busy} onChange={(event) => setThreshold(Number(event.target.value))}>{ALPHA_THRESHOLDS.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <label className="cursor-cutter-check"><input type="checkbox" checked={relativeImport} onChange={(event) => setRelativeImport(event.target.checked)} />不同尺寸按比例對應裁切框</label>
        <button type="button" disabled={!image || !alpha?.box || busy} onClick={() => { if (!alpha?.box) return; patchSlot(active, { rect: expandRect(alpha.box, 8, sourceW, sourceH) }); setStatus('已將 Alpha 範圍外擴 8px 套用，請再檢查邊緣。'); }}>依 Alpha 收緊（+8px）</button>
        <p>{alpha ? (alpha.box ? `有效像素 ${alpha.count}，範圍 ${alpha.box.w}×${alpha.box.h}。${alpha.border ? `邊界碰到 ${alpha.border} 個像素。` : ''}` : '目前框內沒有超過門檻的像素。') : '載入圖片後可檢查透明度。'}</p>
      </div>
      <div className="cursor-cutter-footer">
        <button type="button" className="cursor-cutter-apply" disabled={!image || busy} onClick={() => void applyToStudio()}>套用到模擬器</button>
        <span role="status">{busy ? '處理中…' : status}</span>
      </div>
    </div>
  );
}

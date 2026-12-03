import { useEffect, useMemo, useRef, useState } from 'react';
import { RuneSheet } from '@/components/ui/rune';
import defaultCursor from '@/assets/rune-cursor/rune-cursor-default.png';
import pointerCursor from '@/assets/rune-cursor/rune-cursor-pointer.png';
import waitCursor from '@/assets/rune-cursor/rune-cursor-wait.png';
import { validateCursorImport, saveCursorImport, revokeCursorDraft, type CursorImportDraft } from '@/features/cursor/cursorImport';
import { resolveCursorPack, revokeResolvedCursorPack, type ResolvedCursorPack } from '@/features/cursor/cursorAssetResolver';
import { useRuneCursorStore, RUNE_CURSOR_STORAGE_KEY, type CursorPack } from '@/features/cursor/useRuneCursorStore';
import { useRuneCursorCompanionStore } from '@/features/cursor/useRuneCursorCompanionStore';
import { supportsRuneCursorCompanion } from '@/features/cursor/runeCursorCompanionGeometry';
import type { CursorMotionFrames, CursorPendingFrames, CursorStudioTab } from '@/features/cursor/cursorStudioDraft';
import { CursorPromptActions } from './CursorPromptActions';
import { CursorSpriteCutterPane } from './CursorSpriteCutterPane';
import { CursorMotionLabPane } from './CursorMotionLabPane';
import './CursorStudio.css';

const presets = [{ label: '箭頭', url: defaultCursor }, { label: '點選', url: pointerCursor }, { label: '等待', url: waitCursor }];
const bundledMotion: CursorMotionFrames = {
  default: { url: defaultCursor, hotspotX: 4, hotspotY: 4, width: 48, height: 48 },
  pointer: { url: pointerCursor, hotspotX: 6, hotspotY: 25, width: 48, height: 48 },
  wait: { url: waitCursor, hotspotX: 24, hotspotY: 24, width: 48, height: 48 },
};
const TABS: { id: CursorStudioTab; label: string }[] = [
  { id: 'simulate', label: '模擬' },
  { id: 'cut', label: '裁切' },
  { id: 'motion', label: '動效' },
];

function isOpaqueCursorImage(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = Math.min(image.naturalHeight, 64);
  const context = canvas.getContext('2d', { willReadFrequently:true });
  if (!context) return false;
  try {
    for (let y = 0; y < image.naturalHeight; y += canvas.height) {
      const height = Math.min(canvas.height, image.naturalHeight - y);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, -y);
      const { data } = context.getImageData(0, 0, canvas.width, height);
      for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Editing remains transient; explicit Use saves through the existing Cursor importer. */
export function CursorStudio({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<CursorStudioTab>('simulate');
  const [pendingFrames, setPendingFrames] = useState<CursorPendingFrames | null>(null);
  const [appliedFrames, setAppliedFrames] = useState<Pick<CursorPendingFrames, 'pointer' | 'wait'> | null>(null);
  const [source, setSource] = useState(defaultCursor);
  const [reference, setReference] = useState('');
  const [promptStyle, setPromptStyle] = useState('');
  const [promptColor, setPromptColor] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewState, setPreviewState] = useState<'default' | 'pointer' | 'wait'>('default');
  const [uploadedAlias, setUploadedAlias] = useState<string>();
  const pulse = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pulse.current), []);
  const choosePreview = (state: typeof previewState) => {
    window.clearTimeout(pulse.current);
    setPreviewState(state);
  };
  const pulseClick = () => {
    choosePreview('pointer');
    pulse.current = window.setTimeout(() => setPreviewState('default'), 500);
  };
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [size, setSize] = useState(48);
  const [scale, setScale] = useState(1);
  const [x, setX] = useState(0);
  const [y, setY] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [hotspot, setHotspot] = useState({ x: 4, y: 4 });
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const owned = useRef(new Set<string>());
  const applying = useRef(false);
  const lastSaved = useRef<{ key: string; pack: CursorPack } | null>(null);
  const generation = useRef(0);
  const alive = useRef(true);
  const drawVersion = useRef(0);
  const [readySource, setReadySource] = useState('');
  useEffect(() => { alive.current = true; return () => { alive.current = false; generation.current++; owned.current.forEach(url => URL.revokeObjectURL(url)); owned.current.clear(); }; }, []);
  useEffect(() => {
    let disposed = false;
    const next = new Image();
    next.onload = () => { if (!disposed) { setImage(next); setReadySource(source); } };
    next.onerror = () => { if (!disposed) setStatus('圖片無法讀取，請重新選擇素材。'); };
    next.src = source;
    return () => { disposed = true; };
  }, [source]);
  useEffect(() => {
    const target = canvas.current;
    const context = target?.getContext('2d');
    if (!target || !context) return;
    context.clearRect(0, 0, size, size);
    if (!image || readySource !== source) return;
    context.save(); context.translate(size / 2 + x, size / 2 + y); context.rotate(rotation * Math.PI / 180);
    const fit = Math.min(size / image.naturalWidth, size / image.naturalHeight) * scale;
    context.imageSmoothingEnabled = false;
    context.drawImage(image, -image.naturalWidth * fit / 2, -image.naturalHeight * fit / 2, image.naturalWidth * fit, image.naturalHeight * fit);
    context.restore(); drawVersion.current++;
    setPreviewUrl(target.toDataURL('image/png'));
  }, [image, source, readySource, size, scale, x, y, rotation]);
  const reset = () => { setScale(1); setX(0); setY(0); setRotation(0); setHotspot({ x: 4, y: 4 }); setStatus('已重設調整，素材仍保留。'); };
  const clearPending = () => { setPendingFrames(null); setAppliedFrames(null); };
  const upload = async (file?: File) => {
    if (!file) return;
    const token = ++generation.current;
    if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type) || file.size > 4 * 1024 * 1024) { setStatus('請選擇 4 MB 以內的 PNG、WebP 或 JPEG 圖片。'); return; }
    const url = URL.createObjectURL(file); owned.current.add(url); setBusy(true);
    try {
      const probe = new Image(); probe.src = url; await probe.decode();
      if (!alive.current || token !== generation.current) { URL.revokeObjectURL(url); owned.current.delete(url); return; }
      if (probe.naturalWidth > 4096 || probe.naturalHeight > 4096) throw new Error('dimensions');
      const opaque = isOpaqueCursorImage(probe);
      for (const old of owned.current) if (old !== url) { URL.revokeObjectURL(old); owned.current.delete(old); }
      clearPending();
      setSource(url);
      setUploadedAlias(`cursor-default-${token}.${file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]}`);
      reset();
      choosePreview('default');
      setStatus(opaque ? '這張圖片尚未去背，建議先轉成透明 PNG。' : '素材已載入，僅保留於這次編輯。');
    } catch {
      URL.revokeObjectURL(url); owned.current.delete(url);
      if (alive.current && token === generation.current) setStatus('圖片無法讀取或超過 4096 px，原素材不變。');
    } finally { if (alive.current && token === generation.current) setBusy(false); }
  };
  const applyCutterDraft = (frames: CursorPendingFrames) => {
    if (frames.default.url.startsWith('blob:')) owned.current.add(frames.default.url);
    if (frames.pointer?.url.startsWith('blob:')) owned.current.add(frames.pointer.url);
    if (frames.wait?.url.startsWith('blob:')) owned.current.add(frames.wait.url);
    setPendingFrames(frames);
    const dim = Math.max(frames.default.width, frames.default.height);
    setSize(([32, 48, 64, 128].includes(dim) ? dim : 48) as 32 | 48 | 64 | 128);
    setSource(frames.default.url);
    setUploadedAlias(undefined);
    setScale(1); setX(0); setY(0); setRotation(0);
    setHotspot({
      x: Math.max(0, Math.min(frames.default.hotspotX, Math.max(frames.default.width - 1, 0))),
      y: Math.max(0, Math.min(frames.default.hotspotY, Math.max(frames.default.height - 1, 0))),
    });
    choosePreview('default');
    setStatus('裁切結果已載入預覽，尚未生效。確認後請按套用指針。');
    setTab('simulate');
  };
  const ready = Boolean(image && readySource === source && !busy);
  const saveAndApplyCursor = async () => {
    if (!ready || applying.current || !canvas.current) return;
    applying.current = true; setBusy(true); setStatus('正在保存指針方案…');
    const version = drawVersion.current;
    const token = ++generation.current;
    const cancelled = () => !alive.current || token !== generation.current || version !== drawVersion.current;
    let draft: CursorImportDraft | undefined;
    let resolved: ResolvedCursorPack | undefined;
    try {
      const key = `${canvas.current.toDataURL('image/png')}:${hotspot.x}:${hotspot.y}:${pendingFrames?.pointer?.url ?? ''}:${pendingFrames?.wait?.url ?? ''}`;
      const blob = await new Promise<Blob>((resolve, reject) => canvas.current!.toBlob(value => value ? resolve(value) : reject(new Error('圖片輸出失敗。')), 'image/png'));
      if (cancelled()) return;
      let pack = lastSaved.current?.key === key ? useRuneCursorStore.getState().installedPacks[lastSaved.current.pack.id] : undefined;
      if (!pack) {
        const files = { default: new File([blob], 'custom-cursor.png', { type: 'image/png' }), ...(pendingFrames?.pointer ? { pointer: pendingFrames.pointer.file } : {}), ...(pendingFrames?.wait ? { wait: pendingFrames.wait.file } : {}) };
        const hotspots = { default: { hotspotX: hotspot.x, hotspotY: hotspot.y }, ...(pendingFrames?.pointer ? { pointer: { hotspotX: pendingFrames.pointer.hotspotX, hotspotY: pendingFrames.pointer.hotspotY } } : {}), ...(pendingFrames?.wait ? { wait: { hotspotX: pendingFrames.wait.hotspotX, hotspotY: pendingFrames.wait.hotspotY } } : {}) };
        draft = await validateCursorImport(files, hotspots);
        if (cancelled()) return;
        pack = await saveCursorImport(`自訂指針 ${new Date().toLocaleString('zh-TW')}`, draft, cancelled) ?? undefined;
        if (!pack) return;
        lastSaved.current = { key, pack };
      }
      if (cancelled()) return;
      const stored = JSON.parse(localStorage.getItem(RUNE_CURSOR_STORAGE_KEY) || 'null');
      if (!stored?.state?.installedPacks?.[pack.id]) throw new Error('未能確認方案已保存；尚未套用。');
      resolved = await resolveCursorPack(pack);
      if (cancelled()) return;
      if (!useRuneCursorStore.getState().setActivePack(pack.id)) throw new Error('方案未能選取。');
      const selected = JSON.parse(localStorage.getItem(RUNE_CURSOR_STORAGE_KEY) || 'null');
      if (selected?.state?.activePackId !== pack.id) throw new Error('未能確認選取已保存，請到素材庫檢查。');
      useRuneCursorCompanionStore.getState().setEnabled(false);
      setAppliedFrames(pendingFrames?.pointer || pendingFrames?.wait
        ? { pointer: pendingFrames.pointer, wait: pendingFrames.wait }
        : null);
      setPendingFrames(null);
      if (supportsRuneCursorCompanion()) onClose();
      else setStatus('已保存並選取方案；目前觸控環境不顯示滑鼠指針。');
    } catch (error) {
      if (alive.current) setStatus(error instanceof Error ? error.message : '保存或套用失敗，原編輯仍保留。');
    } finally {
      if (draft) revokeCursorDraft(draft);
      revokeResolvedCursorPack(resolved);
      applying.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const exportPng = () => {
    if (!ready) return;
    const version = drawVersion.current;
    canvas.current?.toBlob(blob => {
      if (!blob || !alive.current || version !== drawVersion.current) return;
      const url = URL.createObjectURL(blob); owned.current.add(url);
      const link = document.createElement('a'); link.href = url; link.download = `rune-cursor-${size}.png`; link.click();
      setStatus('已匯出 PNG；尚未安裝或套用為指針方案。');
      window.setTimeout(() => { URL.revokeObjectURL(url); owned.current.delete(url); }, 1000);
    }, 'image/png');
  };
  const slider = (label: string, value: number, min: number, max: number, update: (v: number) => void, suffix = '') => <label className="cursor-studio-slider">{label}<output>{value}{suffix}</output><input aria-label={label} disabled={busy} type="range" min={min} max={max} step={label === '縮放' ? 0.05 : 1} value={value} onChange={e => update(Number(e.target.value))} /></label>;
  const prompts = <CursorPromptActions uploadedAlias={uploadedAlias} reference={reference} onReference={setReference}
    style={promptStyle} onStyle={setPromptStyle} color={promptColor} onColor={setPromptColor} />;
  const composedDefault = { url: image && readySource === source ? previewUrl : '', x: hotspot.x, y: hotspot.y };
  const frame = previewState === 'default'
    ? composedDefault
    : previewState === 'pointer'
      ? (pendingFrames?.pointer ?? appliedFrames?.pointer)
        ? { url: (pendingFrames?.pointer ?? appliedFrames?.pointer)!.url, x: (pendingFrames?.pointer ?? appliedFrames?.pointer)!.hotspotX, y: (pendingFrames?.pointer ?? appliedFrames?.pointer)!.hotspotY }
        : { url: pointerCursor, x: 6, y: 25 }
      : (pendingFrames?.wait ?? appliedFrames?.wait)
        ? { url: (pendingFrames?.wait ?? appliedFrames?.wait)!.url, x: (pendingFrames?.wait ?? appliedFrames?.wait)!.hotspotX, y: (pendingFrames?.wait ?? appliedFrames?.wait)!.hotspotY }
        : { url: waitCursor, x: 24, y: 24 };
  const motionFrames: CursorMotionFrames = useMemo(() => ({
    default: previewUrl
      ? { url: previewUrl, hotspotX: hotspot.x, hotspotY: hotspot.y, width: size, height: size }
      : pendingFrames?.default
        ? { url: pendingFrames.default.url, hotspotX: pendingFrames.default.hotspotX, hotspotY: pendingFrames.default.hotspotY, width: pendingFrames.default.width, height: pendingFrames.default.height }
        : bundledMotion.default,
    pointer: (pendingFrames?.pointer ?? appliedFrames?.pointer)
      ? { url: (pendingFrames?.pointer ?? appliedFrames?.pointer)!.url, hotspotX: (pendingFrames?.pointer ?? appliedFrames?.pointer)!.hotspotX, hotspotY: (pendingFrames?.pointer ?? appliedFrames?.pointer)!.hotspotY, width: (pendingFrames?.pointer ?? appliedFrames?.pointer)!.width, height: (pendingFrames?.pointer ?? appliedFrames?.pointer)!.height }
      : bundledMotion.pointer,
    wait: (pendingFrames?.wait ?? appliedFrames?.wait)
      ? { url: (pendingFrames?.wait ?? appliedFrames?.wait)!.url, hotspotX: (pendingFrames?.wait ?? appliedFrames?.wait)!.hotspotX, hotspotY: (pendingFrames?.wait ?? appliedFrames?.wait)!.hotspotY, width: (pendingFrames?.wait ?? appliedFrames?.wait)!.width, height: (pendingFrames?.wait ?? appliedFrames?.wait)!.height }
      : bundledMotion.wait,
  }), [previewUrl, hotspot, size, pendingFrames, appliedFrames]);
  const applyLabel = pendingFrames?.pointer || pendingFrames?.wait ? '套用指針' : '套用一般指針';
  return <RuneSheet open onClose={onClose} title="指針模擬器">
    <div className={`cursor-studio${tab === 'simulate' ? '' : ' is-pane'}`}>
      <div className="cursor-studio-heading">
        <button type="button" onClick={onClose} aria-label="關閉指針模擬器">×</button>
      </div>
      <div className="cursor-studio-tabs" role="tablist" aria-label="指針工作台">
        {TABS.map((item) => <button type="button" role="tab" key={item.id} id={`cursor-studio-tab-${item.id}`} aria-selected={tab === item.id} aria-controls={`cursor-studio-panel-${item.id}`} onClick={() => setTab(item.id)}>{item.label}</button>)}
      </div>
      <div className="cursor-studio-simulate" id="cursor-studio-panel-simulate" role="tabpanel" aria-labelledby="cursor-studio-tab-simulate" hidden={tab !== 'simulate'}>
      <div className="cursor-studio-preview">
        <button type="button" className="cursor-studio-try" data-rune-cursor="native" aria-label="試用指針，按下可預覽點擊" data-state={previewState}
          style={{ cursor: frame.url ? `url("${frame.url}") ${frame.x} ${frame.y}, ${previewState}` : previewState }}
          onClick={pulseClick}>
          <span className="cursor-studio-canvas"><canvas ref={canvas} width={size} height={size} aria-label="指針合成預覽" /><span className="cursor-studio-cross" style={{ left: `${(hotspot.x + 0.5) / size * 100}%`, top: `${(hotspot.y + 0.5) / size * 100}%` }} aria-hidden="true" /></span>
          {previewState !== 'default' && <img src={frame.url} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
        </button>
        <p className="cursor-studio-preview-label">透明背景合成預覽{pendingFrames ? ' · 裁切結果尚未生效' : ''}</p>
        <div className="cursor-studio-states" role="group" aria-label="指針預覽狀態">
          {(['default','pointer','wait'] as const).map((state,index) => <button type="button" key={state}
            aria-pressed={previewState === state} onClick={() => choosePreview(state)}>{['一般預覽','點擊預覽','等待預覽'][index]}</button>)}
        </div>
      </div>
      <section className="cursor-studio-tools" aria-label="素材與調整" tabIndex={0}>
        <h3>素材區</h3><label className="cursor-studio-upload">＋ 上傳指針圖片<input aria-label="上傳指針圖片" type="file" accept="image/png,image/webp,image/jpeg" disabled={busy} onChange={event => { void upload(event.target.files?.[0]); event.target.value = ''; }} /></label><small>PNG / WebP / JPEG · 最大 4 MB</small>
        <div className="cursor-studio-presets" aria-label="內建素材">{presets.map(preset => <button type="button" key={preset.label} disabled={busy} aria-pressed={source === preset.url} onClick={() => { generation.current++; clearPending(); setSource(preset.url); setUploadedAlias(undefined); reset(); choosePreview('default'); }}><img src={preset.url} alt="" />{preset.label}</button>)}</div>
        <h3>調整區</h3>{slider('縮放', scale, 0.2, 3, setScale, '×')}{slider('水平位置', x, -size, size, setX)}{slider('垂直位置', y, -size, size, setY)}{slider('旋轉', rotation, -180, 180, setRotation, '°')}
        <button type="button" disabled={busy} onClick={reset}>置中並重設調整</button>
        <fieldset><legend>點擊位置</legend><label>X<input aria-label="點擊位置 X" disabled={busy} type="number" min={0} max={size - 1} value={hotspot.x} onChange={e => setHotspot(old => ({ ...old, x: Math.max(0, Math.min(size - 1, Number(e.target.value) || 0)) }))} /></label><label>Y<input aria-label="點擊位置 Y" disabled={busy} type="number" min={0} max={size - 1} value={hotspot.y} onChange={e => setHotspot(old => ({ ...old, y: Math.max(0, Math.min(size - 1, Number(e.target.value) || 0)) }))} /></label></fieldset>
        <p className="cursor-studio-disclaimer">AI 生成結果可能有所差異；請確認素材使用權、透明背景與實際顯示效果。</p>
        {prompts}
      </section>
      <footer className="cursor-studio-footer"><label>輸出尺寸<select aria-label="輸出尺寸" disabled={busy} value={size} onChange={e => { setSize(Number(e.target.value)); setHotspot({ x: 4, y: 4 }); setX(0); setY(0); }}>{[32,48,64,128].map(value => <option value={value} key={value}>{value} × {value} px</option>)}</select></label><div className="cursor-studio-footer-actions"><button type="button" disabled={!ready} onClick={() => void saveAndApplyCursor()}>{applyLabel}</button><button type="button" onClick={onClose}>取消</button></div><button type="button" className="cursor-studio-export" disabled={!ready} onClick={exportPng}>匯出 PNG</button><p>{pendingFrames?.pointer || pendingFrames?.wait ? '「套用指針」會保存並套用裁切得到的一般、點擊與等待指針，確認後才會生效。匯出 PNG 僅下載目前的一般預覽。' : '「套用一般指針」會保存並套用目前的一般指針。點擊與等待仍使用內建素材。匯出 PNG 僅下載圖片。'}</p><span role="status" aria-label="編輯器狀態">{busy ? status === '正在保存指針方案…' ? status : '讀取素材中…' : status}</span></footer>
      </div>
      <div className="cursor-studio-pane" id="cursor-studio-panel-cut" role="tabpanel" aria-labelledby="cursor-studio-tab-cut" hidden={tab !== 'cut'}>
        <CursorSpriteCutterPane isActive={tab === 'cut'} onApplyToSimulator={applyCutterDraft} />
      </div>
      <div className="cursor-studio-pane" id="cursor-studio-panel-motion" role="tabpanel" aria-labelledby="cursor-studio-tab-motion" hidden={tab !== 'motion'}>
        <CursorMotionLabPane frames={motionFrames} active={tab === 'motion'} />
      </div>
    </div>
  </RuneSheet>;
}

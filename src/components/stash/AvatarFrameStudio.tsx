import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { RuneSheet } from '@/components/ui/rune';
import builtinLightningFrame from '@/assets/avatar-frame/builtin-lightning-frame.png';
import { useAppStore } from '@/store/useAppStore';
import { getPetImage } from '@/store/petImages';
import {
  AVATAR_FRAME_RANGES,
  AVATAR_SHAPES,
  AVATAR_SHAPE_LABELS,
  BUILTIN_FRAME_LABEL,
  INITIAL_AVATAR_FRAME_SETTINGS,
  OUTPUT_SIZES,
  buildProject,
  compatibleShapes,
  detectOpeningFromAlpha,
  parseProject,
  sanitizeSettings,
  type AvatarFrameBackground,
  type AvatarFrameOutputSize,
  type AvatarFrameSettings,
  type AvatarShape,
} from '@/features/stash/avatarFrameMath';
import {
  loadAvatarFrameDraft,
  saveAvatarFrameDraft,
  type DraftSaveResult,
} from '@/features/stash/avatarFrameDraft';
import {
  BUILTIN_LIGHTNING_FRAME_ID,
  assignedFrameId,
  loadAvatarFrameApply,
} from '@/features/stash/avatarFrameApply';
import { composeAvatarFramePng, renderAvatarFrame } from '@/features/stash/avatarFrameRender';
import { AvatarFramePromptActions } from './AvatarFramePromptActions';
import { AvatarFrameApplyPanel } from './AvatarFrameApplyPanel';
import './AvatarFrameStudio.css';

const PREVIEW_SIZE = 720;
const INSET_SIZES = [48, 96, 256] as const;
const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const FRAME_TYPES = ['image/png', 'image/webp'];
const MAX_BYTES = 22 * 1024 * 1024;
const MAX_EDGE = 9000;
const MAX_PIXELS = 45e6;

type LoadedImage = { image: HTMLImageElement; name: string; url: string; owned: boolean };

function formatSize(image: HTMLImageElement, extra = '') {
  return `${image.naturalWidth}×${image.naturalHeight}${extra}`;
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function decodeUrl(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  await image.decode();
  return image;
}

function slider(
  key: keyof typeof AVATAR_FRAME_RANGES,
  label: string,
  value: number,
  suffix: string,
  onChange: (value: number) => void,
  disabled: boolean,
) {
  const range = AVATAR_FRAME_RANGES[key];
  const shown = suffix === '×' ? value.toFixed(2) : suffix === '°' ? String(Math.round(value)) : value.toFixed(1);
  return <label className="avatar-frame-slider">{label}<output>{shown}{suffix}</output>
    <input aria-label={label} disabled={disabled} type="range" min={range.min} max={range.max} step={range.step} value={value}
      onInput={event => onChange(Number((event.target as HTMLInputElement).value))} />
  </label>;
}

export function AvatarFrameStudio({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<AvatarFrameSettings>(INITIAL_AVATAR_FRAME_SETTINGS);
  const [avatar, setAvatar] = useState<LoadedImage | null>(null);
  const [frame, setFrame] = useState<LoadedImage | null>(null);
  const [frameKind, setFrameKind] = useState<'builtin' | 'custom' | 'none'>('builtin');
  const [status, setStatus] = useState('正在載入內建頭像框…');
  const [busy, setBusy] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const dirtyRef = useRef(false);
  const [reference, setReference] = useState('');
  const [promptStyle, setPromptStyle] = useState('');
  const [promptColor, setPromptColor] = useState('');
  const [historyCount, setHistoryCount] = useState({ undo: 0, redo: 0 });
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const insets = useRef<Array<HTMLCanvasElement | null>>([]);
  const settingsRef = useRef(settings);
  const avatarRef = useRef(avatar);
  const frameRef = useRef(frame);
  const frameKindRef = useRef(frameKind);
  const drag = useRef<{ id: number; x: number; y: number; ox: number; oy: number; w: number; h: number } | null>(null);
  const raf = useRef(0);
  const saveTimer = useRef(0);
  const wheelTimer = useRef(0);
  const owned = useRef(new Set<string>());
  const alive = useRef(true);
  const undo = useRef<AvatarFrameSettings[]>([]);
  const redo = useRef<AvatarFrameSettings[]>([]);
  const cacheReady = useRef(false);

  settingsRef.current = settings;
  avatarRef.current = avatar;
  frameRef.current = frame;
  frameKindRef.current = frameKind;

  const effectiveFrameImage = () => (frameKindRef.current === 'none' ? null : frameRef.current?.image ?? null);

  const ensureSize = (canvas: HTMLCanvasElement | null, size: number) => {
    if (!canvas) return null;
    if (canvas.width !== size) canvas.width = size;
    if (canvas.height !== size) canvas.height = size;
    return canvas;
  };

  const draw = () => {
    const main = ensureSize(preview.current, PREVIEW_SIZE);
    const ctx = main?.getContext('2d');
    if (main && ctx) {
      renderAvatarFrame(ctx, PREVIEW_SIZE, {
        settings: settingsRef.current,
        avatar: avatarRef.current?.image ?? null,
        frame: effectiveFrameImage(),
        showGuides: true,
      });
    }
    INSET_SIZES.forEach((size, index) => {
      const canvas = ensureSize(insets.current[index], size);
      const insetCtx = canvas?.getContext('2d');
      if (!canvas || !insetCtx) return;
      renderAvatarFrame(insetCtx, size, {
        settings: settingsRef.current,
        avatar: avatarRef.current?.image ?? null,
        frame: effectiveFrameImage(),
        showGuides: false,
      });
    });
  };

  const schedule = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      draw();
    });
  };

  const syncHistory = () => setHistoryCount({ undo: undo.current.length, redo: redo.current.length });
  const pushUndo = () => {
    if (!cacheReady.current) return;
    undo.current = [...undo.current.slice(-69), { ...settingsRef.current }];
    redo.current = [];
    syncHistory();
  };

  const patch = (partial: Partial<AvatarFrameSettings>, history = true) => {
    if (history) pushUndo();
    dirtyRef.current = true;
    setSettings(current => sanitizeSettings({ ...current, ...partial }));
  };

  const say = (text: string) => setStatus(text);

  const queueSave = (immediate = false) => {
    if (!hydrated || !alive.current) return;
    window.clearTimeout(saveTimer.current);
    const run = () => {
      void saveAvatarFrameDraft({
        settings: settingsRef.current,
        avatar: avatarRef.current ? { image: avatarRef.current.image, name: avatarRef.current.name } : null,
        frame: frameKind === 'custom' && frameRef.current
          ? { kind: 'custom', image: frameRef.current.image, name: frameRef.current.name }
          : frameKind === 'none'
            ? { kind: 'none' }
            : { kind: 'builtin' },
      }).then((result: DraftSaveResult) => {
        if (!alive.current) return;
        if (result === 'settings-only') say('儲存空間不足，僅保存了設定。自訂圖片請改用匯出專案。');
        else if (result === 'failed') say('草稿無法保存，請改用匯出專案。');
      });
    };
    if (immediate) run();
    else saveTimer.current = window.setTimeout(run, 600);
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      window.clearTimeout(saveTimer.current);
      window.clearTimeout(wheelTimer.current);
      if (raf.current) cancelAnimationFrame(raf.current);
      owned.current.forEach(url => URL.revokeObjectURL(url));
      owned.current.clear();
    };
  }, []);

  useLayoutEffect(() => { draw(); }, [settings, avatar, frame, frameKind]);

  const onNativeWheel = useCallback((event: WheelEvent) => {
    event.preventDefault();
    if (!wheelTimer.current) pushUndo();
    const next = sanitizeSettings({
      ...settingsRef.current,
      zoom: settingsRef.current.zoom * Math.exp(-Number(event.deltaY) * 0.001),
    });
    settingsRef.current = next;
    setSettings(next);
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => { wheelTimer.current = 0; }, 80);
  }, []);

  useLayoutEffect(() => {
    const node = preview.current;
    if (!node) return;
    node.addEventListener('wheel', onNativeWheel, { passive: false, capture: true });
    return () => node.removeEventListener('wheel', onNativeWheel, { capture: true } as EventListenerOptions);
  }, [onNativeWheel, hydrated]);

  const setPreviewNode = useCallback((node: HTMLCanvasElement | null) => {
    const current = preview.current;
    if (current) current.removeEventListener('wheel', onNativeWheel);
    preview.current = node;
    if (node) {
      if (node.width !== PREVIEW_SIZE) node.width = PREVIEW_SIZE;
      if (node.height !== PREVIEW_SIZE) node.height = PREVIEW_SIZE;
      node.addEventListener('wheel', onNativeWheel, { passive: false });
      draw();
    }
  }, [onNativeWheel]);

  useEffect(() => {
    if (!hydrated) return;
    queueSave(false);
  }, [settings, avatar, frame, frameKind, hydrated]);

  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      try {
        const builtin = await decodeUrl(builtinLightningFrame);
        if (cancelled || !alive.current) return;
        const draft = loadAvatarFrameDraft();
        let nextFrame: LoadedImage = { image: builtin, name: BUILTIN_FRAME_LABEL, url: builtinLightningFrame, owned: false };
        let nextKind: 'builtin' | 'custom' | 'none' = 'builtin';
        let nextAvatar: LoadedImage | null = null;
        let nextSettings = INITIAL_AVATAR_FRAME_SETTINGS;
        let seeded = false;
        if (draft) {
          nextSettings = draft.settings;
          if (draft.frame.kind === 'none') {
            nextKind = 'none';
          } else if (draft.frame.kind === 'custom') {
            try {
              const image = await decodeUrl(draft.frame.image.dataUrl);
              if (cancelled || !alive.current) return;
              nextFrame = { image, name: draft.frame.image.name, url: draft.frame.image.dataUrl, owned: false };
              nextKind = 'custom';
            } catch {
              nextFrame = { image: builtin, name: BUILTIN_FRAME_LABEL, url: builtinLightningFrame, owned: false };
            }
          }
          if (draft.avatar) {
            try {
              const image = await decodeUrl(draft.avatar.dataUrl);
              if (cancelled || !alive.current) return;
              nextAvatar = { image, name: draft.avatar.name, url: draft.avatar.dataUrl, owned: false };
            } catch { /* keep empty avatar */ }
          }
        } else {
          // No draft: open on the currently applied official appearance.
          const profile = useAppStore.getState().profile;
          const applyState = loadAvatarFrameApply();
          const assigned = assignedFrameId(applyState, 'user');
          nextSettings = sanitizeSettings({
            ...INITIAL_AVATAR_FRAME_SETTINGS,
            shape: profile.avatarShape ?? 'circle',
            ...(profile.avatarCrop ?? null),
          });
          if (assigned) {
            const stored = applyState.frames[assigned];
            if (stored) {
              nextSettings = sanitizeSettings({ ...nextSettings, ...stored.opening });
              if (stored.kind === 'custom' && assigned !== BUILTIN_LIGHTNING_FRAME_ID) {
                try {
                  const image = await decodeUrl(stored.image.dataUrl);
                  if (cancelled || !alive.current) return;
                  nextFrame = { image, name: stored.name, url: stored.image.dataUrl, owned: false };
                  nextKind = 'custom';
                } catch { /* keep builtin */ }
              }
            }
          }
          if (profile.avatarImage?.key && profile.avatarImage.storage === 'indexeddb') {
            try {
              const blob = await getPetImage(profile.avatarImage.key);
              if (cancelled || !alive.current) return;
              if (blob) {
                const url = URL.createObjectURL(blob);
                owned.current.add(url);
                const image = await decodeUrl(url);
                if (cancelled || !alive.current) return;
                nextAvatar = { image, name: '我的頭像', url, owned: true };
              }
            } catch { /* keep empty avatar */ }
          }
          seeded = true;
        }
        if (cancelled || !alive.current) return;
        setFrame(nextFrame);
        setFrameKind(nextKind);
        setAvatar(nextAvatar);
        setSettings(nextSettings);
        dirtyRef.current = false;
        setStatus(draft
          ? '已恢復上次的頭像框草稿。'
          : seeded
            ? '已載入目前套用的頭像外觀。'
            : `已載入${BUILTIN_FRAME_LABEL} · ${formatSize(builtin)}`);
      } catch {
        if (!cancelled && alive.current) setStatus('內建頭像框無法讀取。');
      } finally {
        if (!cancelled && alive.current) {
          cacheReady.current = true;
          setBusy(false);
          setHydrated(true);
          requestAnimationFrame(() => { if (alive.current) draw(); });
        }
      }
    };
    void start();
    return () => { cancelled = true; };
  }, []);

  const revokeIfOwned = (item: LoadedImage | null) => {
    if (item?.owned && item.url.startsWith('blob:')) {
      URL.revokeObjectURL(item.url);
      owned.current.delete(item.url);
    }
  };

  const loadFile = async (file: File | undefined, which: 'avatar' | 'frame') => {
    if (!file) return;
    const allowed = which === 'avatar' ? AVATAR_TYPES : FRAME_TYPES;
    if (!allowed.includes(file.type)) { say(`不支援此檔案格式：${file.type || file.name}`); return; }
    if (file.size > MAX_BYTES) { say('檔案超過 22 MB，請先在本機壓縮源圖。'); return; }
    const url = URL.createObjectURL(file);
    owned.current.add(url);
    setBusy(true);
    try {
      const image = await decodeUrl(url);
      if (!alive.current) { URL.revokeObjectURL(url); owned.current.delete(url); return; }
      if (image.naturalWidth > MAX_EDGE || image.naturalHeight > MAX_EDGE || image.naturalWidth * image.naturalHeight > MAX_PIXELS) {
        URL.revokeObjectURL(url);
        owned.current.delete(url);
        say('解碼尺寸過大，為避免瀏覽器記憶體溢出已拒絕。');
        return;
      }
      const loaded: LoadedImage = { image, name: file.name, url, owned: true };
      dirtyRef.current = true;
      if (which === 'avatar') {
        revokeIfOwned(avatarRef.current);
        setAvatar(loaded);
        patch({ zoom: 1, offsetX: 0, offsetY: 0, rotate: 0 });
        say(`已載入頭像：${file.name} · ${formatSize(image)}`);
      } else {
        revokeIfOwned(frameRef.current);
        setFrame(loaded);
        setFrameKind('custom');
        say(`已載入頭像框：${file.name} · ${formatSize(image)} · 請檢查中央透明區域`);
        try {
          const probe = document.createElement('canvas');
          probe.width = probe.height = 128;
          const ctx = probe.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(image, 0, 0, 128, 128);
            if (ctx.getImageData(0, 0, 128, 128).data[(64 * 128 + 64) * 4 + 3] > 30) {
              say('注意：頭像框中心並不透明，請檢查是否選錯素材。');
            }
          }
        } catch {
          say('無法讀取透明度，請手動檢查。');
        }
      }
    } catch {
      URL.revokeObjectURL(url);
      owned.current.delete(url);
      if (alive.current) say('圖片解碼失敗');
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const restoreBuiltin = async () => {
    setBusy(true);
    try {
      const image = await decodeUrl(builtinLightningFrame);
      if (!alive.current) return;
      revokeIfOwned(frameRef.current);
      setFrame({ image, name: BUILTIN_FRAME_LABEL, url: builtinLightningFrame, owned: false });
      setFrameKind('builtin');
      dirtyRef.current = true;
      say(`已恢復${BUILTIN_FRAME_LABEL} · ${formatSize(image)}`);
    } catch {
      if (alive.current) say('內建頭像框無法讀取。');
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const detectOpening = () => {
    const current = frameRef.current?.image;
    if (!current) { say('請先匯入頭像框。'); return; }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) { say('無法讀取透明度，請手動檢查。'); return; }
    ctx.drawImage(current, 0, 0, 512, 512);
    const result = detectOpeningFromAlpha(ctx.getImageData(0, 0, 512, 512).data, 512);
    if (!result.ok) { say('中央像素不透明，無法可靠判斷開口。請手動調整蒙版。'); return; }
    patch({ maskX: result.maskX, maskY: result.maskY, maskRX: result.maskRX, maskRY: result.maskRY });
    say('已根據中央 Alpha 截面估算開口。複雜邊緣仍需人工驗證。');
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    pushUndo();
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      ox: settingsRef.current.offsetX,
      oy: settingsRef.current.offsetY,
      w: rect.width,
      h: rect.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    settingsRef.current = sanitizeSettings({
      ...settingsRef.current,
      offsetX: current.ox + (event.clientX - current.x) / current.w * 100,
      offsetY: current.oy + (event.clientY - current.y) / current.h * 100,
    });
    schedule();
  };

  const endDrag = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drag.current || drag.current.id !== event.pointerId) return;
    drag.current = null;
    setSettings(settingsRef.current);
    queueSave(true);
  };

  const onCanvasKey = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    const step = event.shiftKey ? 2 : 0.5;
    const map: Record<string, Partial<AvatarFrameSettings>> = {
      ArrowLeft: { offsetX: settings.offsetX - step },
      ArrowRight: { offsetX: settings.offsetX + step },
      ArrowUp: { offsetY: settings.offsetY - step },
      ArrowDown: { offsetY: settings.offsetY + step },
    };
    const next = map[event.key];
    if (!next) return;
    event.preventDefault();
    patch(next);
  };

  const applyHistory = (from: AvatarFrameSettings[], into: AvatarFrameSettings[]) => {
    const next = from.pop();
    if (!next) return;
    into.push({ ...settingsRef.current });
    cacheReady.current = false;
    setSettings(sanitizeSettings(next));
    syncHistory();
    requestAnimationFrame(() => { cacheReady.current = true; });
  };

  const exportPng = async () => {
    try {
      const blob = await composeAvatarFramePng({
        settings,
        avatar: avatar?.image ?? null,
        frame: frameKind === 'none' ? null : frame?.image ?? null,
      });
      downloadBlob(blob, `avatar-frame-${settings.outputSize}.png`);
      say(`已匯出 ${settings.outputSize}×${settings.outputSize} RGBA PNG。`);
    } catch (error) {
      say(error instanceof Error ? error.message : 'PNG 編碼失敗，請檢查瀏覽器記憶體。');
    }
  };

  const exportProject = () => {
    const project = buildProject(settings, {
      avatar: avatar?.name ?? null,
      frame: frameKind === 'none' ? null : frame?.name ?? (frameKind === 'builtin' ? BUILTIN_FRAME_LABEL : null),
    });
    downloadBlob(new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }), 'avatar-frame-project.json');
    say('已匯出專案 JSON。圖片本身未包含於檔案中。');
  };

  const importProject = async (file?: File) => {
    if (!file) return;
    try {
      const project = parseProject(JSON.parse(await file.text()));
      pushUndo();
      dirtyRef.current = true;
      setSettings(project.settings);
      say('編輯參數已恢復。專案不含頭像位元組，請重新匯入對應素材。');
    } catch (error) {
      say(`讀取專案失敗：${error instanceof Error ? error.message : '未知錯誤'}`);
    }
  };

  const prevFrameKindRef = useRef<'builtin' | 'custom'>('builtin');
  const setFrameless = (none: boolean) => {
    if (none) {
      if (frameKind !== 'none') prevFrameKindRef.current = frameKind;
      setFrameKind('none');
      say('無框模式：形狀與裁切直接套用在整張頭像上。');
    } else {
      setFrameKind(prevFrameKindRef.current);
      say('已恢復頭像框預覽。');
    }
    dirtyRef.current = true;
  };

  const requestClose = () => {
    if (dirtyRef.current) setConfirmClose(true);
    else onClose();
  };

  const markApplied = () => { dirtyRef.current = false; };

  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (event: PointerEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [moreOpen]);

  const toggleMore = () => {
    const next = !moreOpen;
    setMoreOpen(next);
    if (!next) moreBtnRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (moreOpen) moreRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [moreOpen]);

  const onMenuKey = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    setMoreOpen(false);
    moreBtnRef.current?.focus();
  };

  // WebKit's native Tab order skips plain buttons, so the shared overlay trap's
  // node list and the engine's tab sequence disagree; own the cycle here.
  const onTrapTab = (event: React.KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const root = event.currentTarget.closest('.rune-sheet') ?? event.currentTarget;
    const scope = root.querySelector('dialog[open]') ?? root;
    const nodes = [...scope.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )].filter(el => el.getClientRects().length > 0);
    if (!nodes.length) return;
    event.preventDefault();
    event.stopPropagation();
    const index = nodes.indexOf(document.activeElement as HTMLElement);
    const next = index === -1 ? 0 : (index + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length;
    nodes[next].focus();
  };

  const live = settingsRef.current;
  const avatarInfo = avatar ? `${avatar.name} · ${formatSize(avatar.image)}` : '尚未匯入頭像，預覽會顯示剪影。';
  const frameInfo = frameKind === 'none'
    ? '無框模式：輸出只含頭像照片與形狀遮罩。'
    : frame
      ? `${frame.name} · ${formatSize(frame.image)}${frameKind === 'builtin' ? ' · 內建原始紅黑金頭像框' : ''}`
      : '尚未載入頭像框。';
  const shapeCompatible = frameKind === 'none' || compatibleShapes({ maskRX: live.maskRX, maskRY: live.maskRY }).includes(live.shape);

  const onShapeKey = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const index = AVATAR_SHAPES.indexOf(live.shape);
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const next = AVATAR_SHAPES[(index + delta + AVATAR_SHAPES.length) % AVATAR_SHAPES.length];
    patch({ shape: next });
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-avatar-shape-option="${next}"]`)?.focus();
    });
  };

  useLayoutEffect(() => {
    if (confirmClose) document.querySelector<HTMLElement>('[data-avatar-frame-close-cancel]')?.focus();
  }, [confirmClose]);

  return <RuneSheet open onClose={requestClose} title="頭像框工作台">
    <div className="avatar-frame-studio" data-avatar-frame-studio data-bg={live.background} data-avatar-shape-current={live.shape} onKeyDownCapture={onTrapTab}>
      <button type="button" className="avatar-frame-close" aria-label="關閉頭像框工作台" onClick={requestClose}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" /></svg>
      </button>
      <div className="avatar-frame-body">
        <div className="avatar-frame-stage">
          <div className="avatar-frame-shapes" role="radiogroup" aria-label="頭像形狀" data-avatar-shape-control onKeyDown={onShapeKey}>
            {AVATAR_SHAPES.map(shape => (
              <button
                key={shape}
                type="button"
                role="radio"
                aria-checked={live.shape === shape}
                data-avatar-shape-option={shape}
                className={live.shape === shape ? 'is-active' : ''}
                disabled={busy}
                onClick={() => patch({ shape })}
              >
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  {shape === 'circle'
                    ? <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
                    : shape === 'square'
                      ? <rect x="1.8" y="1.8" width="12.4" height="12.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
                      : <rect x="1.8" y="1.8" width="12.4" height="12.4" rx="3.4" fill="none" stroke="currentColor" strokeWidth="1.6" />}
                </svg>
                {AVATAR_SHAPE_LABELS[shape]}
              </button>
            ))}
          </div>
          {!shapeCompatible && (
            <p className="avatar-frame-compat" role="note" data-avatar-shape-compat>
              此頭像框為圓形開口：{AVATAR_SHAPE_LABELS[live.shape]}的照片會受開口約束。框本身保持原樣，不會被裁切或拉伸。
            </p>
          )}
          <canvas
            ref={setPreviewNode}
            className="avatar-frame-canvas"
            data-avatar-frame-canvas
            tabIndex={0}
            aria-label="頭像框預覽，可拖曳與縮放頭像"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onCanvasKey}
          />
          <div className="avatar-frame-insets" aria-label="輸出尺寸預覽">
            {INSET_SIZES.map((size, index) => (
              <figure key={size}>
                <canvas ref={node => { insets.current[index] = node; if (node) { if (node.width !== size) node.width = size; if (node.height !== size) node.height = size; } }} aria-hidden="true" />
                <figcaption>{size}</figcaption>
              </figure>
            ))}
          </div>
          <div className="avatar-frame-stage-tools">
            <label>預覽背景
              <select aria-label="預覽背景" value={live.background} disabled={busy}
                onChange={event => patch({ background: event.target.value as AvatarFrameBackground }, false)}>
                <option value="checker">棋盤格</option>
                <option value="white">白</option>
                <option value="black">黑</option>
                <option value="grey">灰</option>
              </select>
            </label>
            <button type="button" data-avatar-frame-reset disabled={busy} onClick={() => patch({ zoom: 1, offsetX: 0, offsetY: 0, rotate: 0 })}>重設頭像位置</button>
          </div>
          <p className="avatar-frame-hint">在畫布上拖曳可移動頭像，滾輪或縮放滑桿可調整大小。輔助線只顯示在預覽中。</p>
        </div>

        <section aria-labelledby="avatar-frame-section-assets">
          <h3 id="avatar-frame-section-assets">素材</h3>
          <label className="avatar-frame-upload">＋ 上傳頭像
            <input aria-label="上傳頭像" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
              onChange={event => { void loadFile(event.target.files?.[0], 'avatar'); event.target.value = ''; }} />
          </label>
          <small>{avatarInfo}<br />PNG / JPEG / WebP · 最大 22 MB</small>
          <label className="avatar-frame-upload">＋ 上傳頭像框
            <input aria-label="上傳頭像框" type="file" accept="image/png,image/webp" disabled={busy}
              onChange={event => { void loadFile(event.target.files?.[0], 'frame'); event.target.value = ''; }} />
          </label>
          <small>{frameInfo}<br />PNG / WebP · 需有透明開口</small>
          <div className="avatar-frame-frame-mode">
            <button type="button" data-avatar-frame-restore disabled={busy} onClick={() => void restoreBuiltin()}>恢復內建閃電頭像框</button>
            <button
              type="button"
              data-avatar-frame-none
              aria-pressed={frameKind === 'none'}
              disabled={busy}
              onClick={() => setFrameless(frameKind !== 'none')}
            >
              {frameKind === 'none' ? '恢復頭像框' : '無框模式'}
            </button>
          </div>
        </section>

        <section aria-labelledby="avatar-frame-section-opening">
          <h3 id="avatar-frame-section-opening">開口</h3>
          {frameKind === 'none' && <p className="avatar-frame-disclaimer">無框模式下不需要開口；形狀遮罩直接作用於整張頭像。</p>}
          <button type="button" data-avatar-frame-detect disabled={busy || !frame || frameKind === 'none'} onClick={detectOpening}>偵測開口</button>
          {slider('maskX', '開口水平', live.maskX, '%', value => patch({ maskX: value }), busy || frameKind === 'none')}
          {slider('maskY', '開口垂直', live.maskY, '%', value => patch({ maskY: value }), busy || frameKind === 'none')}
          {slider('maskRX', '開口寬度', live.maskRX, '%', value => patch({ maskRX: value }), busy || frameKind === 'none')}
          {slider('maskRY', '開口高度', live.maskRY, '%', value => patch({ maskRY: value }), busy || frameKind === 'none')}
          <label className="avatar-frame-check">
            <input type="checkbox" checked={live.guide} disabled={busy} onChange={event => patch({ guide: event.target.checked }, false)} />
            顯示輔助線（不會匯出）
          </label>
        </section>

        <section aria-labelledby="avatar-frame-section-adjust">
          <h3 id="avatar-frame-section-adjust">調整</h3>
          {slider('zoom', '縮放', live.zoom, '×', value => patch({ zoom: value }), busy)}
          {slider('offsetX', '水平位置', live.offsetX, '%', value => patch({ offsetX: value }), busy)}
          {slider('offsetY', '垂直位置', live.offsetY, '%', value => patch({ offsetY: value }), busy)}
          {slider('rotate', '旋轉', live.rotate, '°', value => patch({ rotate: value }), busy)}
          <div className="avatar-frame-history">
            <button type="button" disabled={busy || historyCount.undo === 0} onClick={() => applyHistory(undo.current, redo.current)}>復原</button>
            <button type="button" disabled={busy || historyCount.redo === 0} onClick={() => applyHistory(redo.current, undo.current)}>重做</button>
          </div>
        </section>

        <AvatarFrameApplyPanel
          busy={busy}
          frameKind={frameKind}
          frameName={frameKind === 'none' ? '' : frame?.name ?? (frameKind === 'builtin' ? BUILTIN_FRAME_LABEL : '')}
          frameImage={frame?.image ?? null}
          settings={live}
          onStatus={say}
          onApplied={markApplied}
        />

        <section aria-labelledby="avatar-frame-section-export">
          <h3 id="avatar-frame-section-export">匯出</h3>
          <label>輸出尺寸
            <select aria-label="輸出尺寸" value={live.outputSize} disabled={busy}
              onChange={event => patch({ outputSize: Number(event.target.value) as AvatarFrameOutputSize }, false)}>
              {OUTPUT_SIZES.map(size => <option key={size} value={size}>{size} × {size} px</option>)}
            </select>
          </label>
          <p className="avatar-frame-disclaimer">匯出 PNG 與專案 JSON 仍可用。套用到頭像請用「套用」區。草稿會自動保存在此裝置。</p>
          <AvatarFramePromptActions
            uploadedAlias={frameKind === 'custom' ? frame?.name : undefined}
            reference={reference}
            onReference={setReference}
            style={promptStyle}
            onStyle={setPromptStyle}
            color={promptColor}
            onColor={setPromptColor}
          />
        </section>

      </div>

      {confirmClose && (
        <div
          className="avatar-frame-confirm"
          role="alertdialog"
          aria-label="尚未套用的編輯"
          data-avatar-frame-close-confirm
          onKeyDownCapture={event => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setConfirmClose(false);
            }
          }}
        >
          <p>編輯尚未套用到我的頭像。草稿已自動保存，關閉後可以隨時回來繼續。</p>
          <div className="avatar-frame-confirm-actions">
            <button type="button" data-avatar-frame-close-cancel onClick={() => setConfirmClose(false)}>繼續編輯</button>
            <button type="button" data-avatar-frame-close-discard onClick={onClose}>關閉工作台</button>
          </div>
        </div>
      )}

      <footer className="avatar-frame-footer">
        <div className="avatar-frame-footer-actions">
          <button type="button" className="avatar-frame-primary" data-avatar-frame-export-png disabled={busy} onClick={() => void exportPng()}>匯出 PNG</button>
          <div className="avatar-frame-more" ref={moreRef}>
            <button type="button" ref={moreBtnRef} data-avatar-frame-more aria-haspopup="menu" aria-expanded={moreOpen} aria-label="更多專案操作" disabled={busy} onClick={toggleMore}>
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 8h.01M8 8h.01M13 8h.01" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none" /></svg>
            </button>
            {moreOpen && <div className="avatar-frame-more-menu" role="menu" aria-label="專案操作" onKeyDown={onMenuKey}>
              <button type="button" role="menuitem" data-avatar-frame-export-json onClick={() => { setMoreOpen(false); exportProject(); moreBtnRef.current?.focus(); }}>匯出專案</button>
              <label className="avatar-frame-upload avatar-frame-import" role="menuitem">匯入專案
                <input data-avatar-frame-import-json aria-label="匯入專案" type="file" accept="application/json,.json" disabled={busy}
                  onChange={event => { setMoreOpen(false); void importProject(event.target.files?.[0]); event.target.value = ''; }} />
              </label>
            </div>}
          </div>
        </div>
        <span role="status" aria-label="編輯器狀態" title={status}>{status}</span>
      </footer>
    </div>
  </RuneSheet>;
}

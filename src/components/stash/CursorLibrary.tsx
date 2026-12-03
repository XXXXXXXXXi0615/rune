import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BUILTIN_RUNE_CURSOR_PACK_ID, isValidCursorPack, useRuneCursorStore, type CursorPack } from '@/features/cursor/useRuneCursorStore';
import { resolveCursorPack, revokeResolvedCursorPack, type ResolvedCursorPack } from '@/features/cursor/cursorAssetResolver';
import { useRuneCursorCompanionStore } from '@/features/cursor/useRuneCursorCompanionStore';
import { RUNE_COMPANION_SPRITE_URL, RUNE_COMPANION_SPRITE_SRCSET, supportsRuneCursorCompanion } from '@/features/cursor/runeCursorCompanionGeometry';
import defaultCursor from '@/assets/rune-cursor/rune-cursor-default.png';
import pointerCursor from '@/assets/rune-cursor/rune-cursor-pointer.png';
import waitCursor from '@/assets/rune-cursor/rune-cursor-wait.png';
import { CursorGalleryDetail, type GalleryFrame, type GalleryPack } from './CursorGalleryDetail';
import './CursorLibrary.css';
import { CursorStudio } from './CursorStudio';

// Presentation metadata mirrors the existing bundled frames; no pack is installed here.
const bundledFrames: GalleryFrame[] = [
  { state: 'default', url: defaultCursor, hotspotX: 4, hotspotY: 4, fallback: false },
  { state: 'pointer', url: pointerCursor, hotspotX: 6, hotspotY: 25, fallback: false },
  { state: 'wait', url: waitCursor, hotspotX: 24, hotspotY: 24, fallback: false },
];
const bundled: GalleryPack = { id: BUILTIN_RUNE_CURSOR_PACK_ID, name: 'Rune Pixel Cursor Pack V1', description: 'Default · Pointer · Wait', readiness: 'ready', frames: bundledFrames };
type Preview = { pack: CursorPack; readiness: 'ready' | 'error'; resolved?: ResolvedCursorPack };

/** Read-only previews use the canonical asset resolver and own only their temporary URLs. */
function usePackPreviews(packs: Record<string, CursorPack>) {
  const [cache, setCache] = useState<{ source: typeof packs; values: Record<string, Preview> }>({ source: packs, values: {} });
  useEffect(() => {
    let disposed = false;
    const owned: ResolvedCursorPack[] = [];
    for (const pack of Object.values(packs)) {
      const resolve = async () => {
        try {
          if (!isValidCursorPack(pack)) throw new Error('Invalid cursor metadata');
          const resolved = await resolveCursorPack(pack);
          if (disposed) { revokeResolvedCursorPack(resolved); return; }
          owned.push(resolved);
          setCache((old) => ({ source: packs, values: { ...(old.source === packs ? old.values : {}), [pack.id]: { pack, readiness: 'ready', resolved } } }));
        } catch {
          if (!disposed) setCache((old) => ({ source: packs, values: { ...(old.source === packs ? old.values : {}), [pack.id]: { pack, readiness: 'error' } } }));
        }
      };
      void resolve();
    }
    return () => { disposed = true; owned.forEach(revokeResolvedCursorPack); };
  }, [packs]);
  return cache.source === packs ? cache.values : {};
}

export function CursorLibrary() {
  const packs = useRuneCursorStore((state) => state.installedPacks);
  const activePackId = useRuneCursorStore((state) => state.activePackId);
  const companionEnabled = useRuneCursorCompanionStore((state) => state.enabled);
  const previews = usePackPreviews(packs);
  const [supported, setSupported] = useState(supportsRuneCursorCompanion);
  const studioTrigger = useRef<HTMLButtonElement>(null);
  const [studioOpen, setStudioOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const gallery = useRef<HTMLElement>(null);
  useEffect(() => {
    const fine = window.matchMedia('(pointer: fine)'); const hover = window.matchMedia('(hover: none)');
    const sync = () => setSupported(supportsRuneCursorCompanion());
    fine.addEventListener('change', sync); hover.addEventListener('change', sync);
    return () => { fine.removeEventListener('change', sync); hover.removeEventListener('change', sync); };
  }, []);
  const items = useMemo<GalleryPack[]>(() => [bundled, ...Object.values(packs)
    .filter((pack) => pack.id !== BUILTIN_RUNE_CURSOR_PACK_ID)
    .sort((a, b) => a.installedAt - b.installedAt || a.id.localeCompare(b.id))
    .map((pack): GalleryPack => {
      const preview = previews[pack.id]?.pack === pack ? previews[pack.id] : undefined;
      return {
        id: pack.id, name: pack.name, description: ['Default', pack.pointer ? 'Pointer' : null, pack.wait ? 'Wait' : null].filter(Boolean).join(' · '),
        readiness: preview?.readiness ?? 'loading',
        frames: bundledFrames.map((base) => {
          const frame = pack[base.state];
          return frame ? { ...frame, state: base.state, url: preview?.resolved?.[base.state]?.url, fallback: false } : { ...base, fallback: true };
        }),
      };
    })], [packs, previews]);
  const status = (pack: GalleryPack) => {
    if (pack.readiness === 'error') return '素材失效・暫不能套用';
    if (pack.readiness === 'loading') return '讀取素材中';
    if (activePackId !== pack.id) return '可套用';
    if (companionEnabled) return '已選取・陪伴期間暫停';
    return supported ? '已選取' : '已選取・目前環境不顯示';
  };
  const close = useCallback(() => {
    setDetailId(null);
    requestAnimationFrame(() => {
      if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
      else gallery.current?.querySelector<HTMLButtonElement>('.cursor-gallery-capsule')?.focus({ preventScroll: true });
    });
  }, []);
  const apply = (id: string) => {
    if (!useRuneCursorStore.getState().setActivePack(id)) return;
    useRuneCursorCompanionStore.getState().setEnabled(false);
    close();
  };
  const detail = items.find((item) => item.id === detailId);
  useEffect(() => useRuneCursorStore.subscribe((state) => {
    if (detailId && detailId !== BUILTIN_RUNE_CURSOR_PACK_ID && !state.installedPacks[detailId]) close();
  }), [detailId, close]);
  const missingSelection = activePackId !== BUILTIN_RUNE_CURSOR_PACK_ID && !packs[activePackId];

  return (
    <section ref={gallery} className="stash-cursor-gallery" aria-label="指針方案館">
      <button ref={studioTrigger} type="button" className="cursor-gallery-open-studio" onClick={() => setStudioOpen(true)}>開啟指針模擬器</button>
      <p className="cursor-gallery-intro">選擇指針方案，或開啟 Rune 陪伴。</p>
      {missingSelection && <p role="status" className="cursor-gallery-error">所選方案已不存在，目前使用內建回退；可重新選取方案。</p>}
      <ul className="cursor-gallery-list" aria-label="Cursor Pack 方案">
        {items.map((pack) => <li key={pack.id}>
          <button type="button" className="cursor-gallery-capsule" data-pack-id={pack.id} data-selected={activePackId === pack.id} aria-label={`查看 ${pack.name} 詳情`} aria-haspopup="dialog" onClick={(event) => { opener.current = event.currentTarget; setDetailId(pack.id); }}>
            <span className="cursor-gallery-thumbnail" aria-hidden="true">{pack.frames[0].url ? <img src={pack.frames[0].url} alt="" /> : <span>{pack.readiness === 'error' ? '!' : '…'}</span>}</span>
            <span className="cursor-gallery-copy"><strong title={pack.name}>{pack.name}</strong><span>{pack.description}</span><small role="status">{missingSelection && pack.id === BUILTIN_RUNE_CURSOR_PACK_ID ? '內建回退' : status(pack)}</small></span>
            <span className="cursor-gallery-entry" aria-hidden="true">›</span>
          </button>
        </li>)}
      </ul>
      <div className="cursor-gallery-companion" data-companion-enabled={companionEnabled}>
        <span className="cursor-gallery-thumbnail" aria-hidden="true"><img className="cursor-gallery-companion-image" src={RUNE_COMPANION_SPRITE_URL} srcSet={RUNE_COMPANION_SPRITE_SRCSET} alt="" /></span>
        <div className="cursor-gallery-copy"><strong>Rune 陪伴游標</strong><span>跟隨滑鼠・文字輸入時讓位</span><small role="status">{companionEnabled ? supported ? '已啟用・指針方案暫停' : '已啟用・目前環境不顯示' : '未啟用'}</small></div>
        <button type="button" role="switch" aria-checked={companionEnabled} aria-label="Rune 陪伴游標" onClick={() => useRuneCursorCompanionStore.getState().setEnabled(!companionEnabled)}>{companionEnabled ? '停用' : '啟用'}</button>
      </div>
      {studioOpen && <CursorStudio onClose={() => { setStudioOpen(false); requestAnimationFrame(() => studioTrigger.current?.focus({ preventScroll: true })); }} />}
      {detail && <CursorGalleryDetail key={detail.id} pack={detail} status={status(detail)} selected={activePackId === detail.id && !companionEnabled} onClose={close} onApply={() => apply(detail.id)} />}
    </section>
  );
}

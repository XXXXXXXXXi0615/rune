import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { useAssetBlobUrl } from '@/hooks/useAssetBlobUrl';
import { useAppStore } from '@/store/useAppStore';
import { CURRENT_USER_MOMENT_AUTHOR_ID } from '@/features/moments/domain';
import { MOMENT_IMAGE_ACCEPT } from '@/features/moments/media';
import { replaceMomentCover, removeMomentCover } from '@/features/moments/cover';
import { useAssignedAvatarFrame } from '@/features/stash/useAvatarFrameApply';
import { useMomentAuthor } from './useMomentAuthor';

function CoverImage({ assetId }: { assetId: string }) {
  const url = useAssetBlobUrl(assetId);
  const [failed, setFailed] = useState(false);
  return url && !failed ? <img className="moments-cover-image" src={url} alt="" onError={() => setFailed(true)} /> : null;
}

/** Camera entry. With a custom cover it opens a small menu (change / remove) so a destructive
 *  "remove cover" never sits one tap away from the window's close button. */
function CoverMenu({ busy, onPick, onRemove }: { busy: boolean; onPick: () => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const pointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', pointer); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div className="cover-menu-root" ref={root}>
      <button ref={trigger} type="button" className="cover-action-btn" disabled={busy} title="封面選項" aria-label="封面選項" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} data-testid="moments-cover-menu" onClick={() => setOpen((value) => !value)}>
        <CameraGlyph />
      </button>
      {open && (
        <div className="cover-menu" id={menuId} role="menu" aria-label="封面選項">
          <button type="button" role="menuitem" className="cover-menu__item" onClick={() => { setOpen(false); onPick(); }}>更換封面</button>
          <button type="button" role="menuitem" className="cover-menu__item is-danger" data-testid="moments-cover-remove" onClick={() => { setOpen(false); onRemove(); }}>移除封面</button>
        </div>
      )}
    </div>
  );
}

function CameraGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17V7a2 2 0 0 1 2-2h7l2 2h5v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" /><circle cx="12" cy="13" r="3" /></svg>;
}

export interface MomentsCoverProps {
  /** Small letter-spaced label at the cover's top-left (the window title). */
  title?: string;
  /** Ghost controls rendered before the camera, e.g. compose / refresh. */
  leadingActions?: ReactNode;
  /** Ghost controls rendered after the camera, e.g. the window close button. */
  trailingActions?: ReactNode;
}

export function MomentsCover({ title, leadingActions, trailingActions }: MomentsCoverProps = {}) {
  const profile = useAppStore((state) => state.profile);
  const assetId = profile.coverAssetId;
  const identity = useMomentAuthor(CURRENT_USER_MOMENT_AUTHOR_ID);
  const framed = Boolean(useAssignedAvatarFrame('user'));
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(false);
  const operation = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const change = async (file?: File) => {
    if (!file || operation.current) return;
    operation.current = true; setBusy(true); setError('');
    try { await replaceMomentCover(file, () => active.current); }
    catch { if (active.current) setError('封面無法儲存。請使用 12 MB 以內、可讀取的 PNG、JPEG 或 WebP 圖片。'); }
    finally { operation.current = false; if (active.current) setBusy(false); }
  };
  const remove = () => {
    if (operation.current) return;
    setError('');
    try { removeMomentCover(); }
    catch { setError('封面無法移除，請確認裝置儲存空間後重試。'); }
  };
  return (
    <div className="moments-cover-block">
      <section className="moments-cover" aria-label="朋友圈封面" data-testid="moments-cover" data-custom-cover={Boolean(assetId)} aria-busy={busy}>
        <div className="moments-cover-hero">
          <div className="moments-cover-default" aria-hidden="true"><span /></div>
          {assetId && <CoverImage key={assetId} assetId={assetId} />}
          <div className="moments-cover-veil" aria-hidden="true" />
          <h2 className="moments-cover-name" data-testid="moments-cover-name">{identity.displayName}</h2>
          {title && <p className="moments-cover-title" data-testid="moments-cover-title">{title}</p>}
          <div className="cover-actions" data-testid="moments-cover-actions">
            {leadingActions}
            <input ref={input} hidden type="file" accept={MOMENT_IMAGE_ACCEPT} aria-label="選擇封面圖片" onChange={(event) => { void change(event.target.files?.[0]); event.target.value = ''; }} />
            {assetId
              ? <CoverMenu busy={busy} onPick={() => input.current?.click()} onRemove={remove} />
              : <button type="button" className="cover-action-btn" disabled={busy} onClick={() => input.current?.click()} title="更換封面" aria-label="更換封面"><CameraGlyph /></button>}
            {trailingActions}
          </div>
        </div>
        <div className="moments-cover-avatar" data-testid="moments-cover-identity" data-framed={framed}>
          <AvatarImage avatarConfig={identity.avatarImage} fallbackStyle="initial" fallbackInitial={identity.initial} initial={identity.initial} color={identity.color} size={72} label={identity.displayName} frameFor="user" />
        </div>
        {error && <p className="moments-cover-error" role="alert">{error}</p>}
      </section>
    </div>
  );
}

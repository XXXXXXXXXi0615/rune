import { useEffect, useRef, useState } from 'react';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { useAssetBlobUrl } from '@/hooks/useAssetBlobUrl';
import { useAppStore } from '@/store/useAppStore';
import { CURRENT_USER_MOMENT_AUTHOR_ID } from '@/features/moments/domain';
import { useMomentsStore } from '@/features/moments/store';
import { MOMENT_IMAGE_ACCEPT } from '@/features/moments/media';
import { replaceMomentCover, removeMomentCover } from '@/features/moments/cover';
import { CoverMemoStream } from './CoverMemoStream';
import { useMomentAuthor } from './useMomentAuthor';

function CoverImage({ assetId }: { assetId: string }) {
  const url = useAssetBlobUrl(assetId);
  const [failed, setFailed] = useState(false);
  return url && !failed ? <img className="moments-cover-image" src={url} alt="" onError={() => setFailed(true)} /> : null;
}

export function MomentsCover() {
  const profile = useAppStore((state) => state.profile);
  const assetId = profile.coverAssetId;
  const identity = useMomentAuthor(CURRENT_USER_MOMENT_AUTHOR_ID);
  const postCount = useMomentsStore((state) => state.posts.filter((post) => post.authorId === CURRENT_USER_MOMENT_AUTHOR_ID).length);
  const intro = (profile.signature || profile.bio || '').trim();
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
          <div className="cover-actions">
            <input ref={input} hidden type="file" accept={MOMENT_IMAGE_ACCEPT} aria-label="選擇封面圖片" onChange={(event) => { void change(event.target.files?.[0]); event.target.value = ''; }} />
            <button type="button" className="cover-action-btn" disabled={busy} onClick={() => input.current?.click()} title="更換封面" aria-label="更換封面">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17V7a2 2 0 0 1 2-2h7l2 2h5v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" /><circle cx="12" cy="13" r="3" /><path d="M16.5 4.5v4M14.5 6.5h4" /></svg>
            </button>
            {assetId && <button type="button" className="cover-action-btn cover-action-btn--remove" disabled={busy} onClick={remove} title="移除封面" aria-label="移除封面">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>}
          </div>
        </div>
        <div className="moments-cover-avatar" data-testid="moments-cover-identity">
          <AvatarImage avatarConfig={identity.avatarImage} fallbackStyle="initial" fallbackInitial={identity.initial} initial={identity.initial} color={identity.color} size={72} label={identity.displayName} frameFor="user" />
        </div>
        {error && <p className="moments-cover-error" role="alert">{error}</p>}
      </section>
      <header className="moments-profile" data-testid="moments-profile">
        <h2 className="moments-profile-name">{identity.displayName}</h2>
        {intro ? <p className="moments-profile-bio">{intro}</p> : null}
        <div className="moments-profile-meta-row">
          <p className="moments-profile-meta">{postCount === 0 ? '還沒有動態' : `${postCount} 則動態`}</p>
          <CoverMemoStream />
        </div>
      </header>
    </div>
  );
}

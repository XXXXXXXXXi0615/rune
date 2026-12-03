import { useState, useEffect, useRef, useId } from 'react';
import { getPetImage } from '@/store/petImages';
import { useAppStore } from '@/store/useAppStore';
import type { AvatarImageMeta } from '@/types';
import { useAssignedAvatarFrame } from '@/features/stash/useAvatarFrameApply';
import type { AvatarFrameSubject, StoredAvatarFrame } from '@/features/stash/avatarFrameApply';
import { displayCoverScale, ROUNDED_SQUARE_RADIUS } from '@/features/stash/avatarFrameMath';
import { FramedAvatar } from '@/components/ui/FramedAvatar';

interface Props {
  avatarConfig?: AvatarImageMeta;
  fallbackInitial?: string;
  label?: string;
  image?: AvatarImageMeta;
  initial: string;
  color: string;
  size?: number;
  className?: string;
  /**
   * Canonical static avatar (e.g. the Rune orb) shown when no IndexedDB-backed
   * `avatarConfig` is bound. Additive: omitted ⇒ behaviour unchanged.
   */
  canonicalSrc?: string;
  /**
   * Last-resort presentation when neither an image nor `canonicalSrc` resolves.
   * `'sphere'` (default) keeps the existing placeholder; `'initial'` renders the
   * canonical initial-letter avatar instead.
   */
  fallbackStyle?: 'sphere' | 'initial';
  /** When set, overlay the assigned avatar frame for this subject. */
  frameFor?: AvatarFrameSubject | null;
  /** Draft / preview frame. `null` shows no frame even if one is assigned. */
  frame?: StoredAvatarFrame | null;
}

export function AvatarImage({
  avatarConfig,
  fallbackInitial,
  label,
  image,
  initial,
  color,
  size = 32,
  className,
  canonicalSrc,
  fallbackStyle = 'sphere',
  frameFor,
  frame,
}: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [canonicalFailed, setCanonicalFailed] = useState(false);
  const urlRef = useRef<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const gradientId = useId();
  const resolvedImage = avatarConfig || image;
  const resolvedInitial = (fallbackInitial || initial || '?').charAt(0).toUpperCase();

  // Avatar Shape v0.1: only the canonical user identity follows Profile shape/crop.
  const isUser = frameFor === 'user';
  const userShape = useAppStore((store) => (isUser ? store.profile?.avatarShape : undefined));
  const userCrop = useAppStore((store) => (isUser ? store.profile?.avatarCrop : undefined));
  const assignedFrame = useAssignedAvatarFrame(frame === undefined ? frameFor : undefined);
  const effectiveFrame = frame !== undefined ? frame : assignedFrame;
  const shape = userShape ?? 'circle';
  const framed = Boolean(effectiveFrame);
  const photoRadius = framed ? '0' : shape === 'square' ? '0' : shape === 'rounded-square' ? `${ROUNDED_SQUARE_RADIUS * 100}%` : '50%';
  let photoTransform: string | undefined;
  if (isUser && (userCrop || framed)) {
    const opening = effectiveFrame?.opening ?? null;
    const cover = displayCoverScale(opening);
    const zoom = userCrop?.zoom ?? 1;
    const offsetX = userCrop?.offsetX ?? 0;
    const offsetY = userCrop?.offsetY ?? 0;
    const rotate = userCrop?.rotate ?? 0;
    const centerX = opening?.maskX ?? 50;
    const centerY = opening?.maskY ?? 50;
    if (cover !== 1 || zoom !== 1 || offsetX !== 0 || offsetY !== 0 || rotate !== 0) {
      photoTransform = `translate(${centerX - 50 + offsetX}%, ${centerY - 50 + offsetY}%) rotate(${rotate}deg) scale(${cover * zoom})`;
    }
  }
  const photoStyle = { width: '100%', height: '100%', borderRadius: photoRadius, objectFit: 'cover' as const, transform: photoTransform };

  useEffect(() => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(null);
     
    setFailed(false);
    setCanonicalFailed(false);
    if (!resolvedImage?.key || resolvedImage.storage !== 'indexeddb') {
      return undefined;
    }
    let cancelled = false;
    getPetImage(resolvedImage.key).then((blob) => {
      if (cancelled || !blob) { if (!cancelled) setFailed(true); return; }
      const u = URL.createObjectURL(blob);
      urlRef.current = u;
      setUrl(u);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
    };
  }, [resolvedImage?.key, resolvedImage?.storage]);

  /* A bound IndexedDB image wins; a missing/failed one degrades to the canonical
     source; a source-less identity shows its initial letter, and only an identity
     with no source *and* no initial reaches the placeholder. */
  const hasInitial = Boolean((fallbackInitial || initial || '').trim());
  const showLoadedImage = Boolean(url) && !failed;
  const showCanonical = !showLoadedImage && Boolean(canonicalSrc) && !canonicalFailed;
  const showInitial = !showLoadedImage && !showCanonical && fallbackStyle === 'initial' && hasInitial;
  const activeImageKind: 'bound' | 'canonical' | null = showLoadedImage ? 'bound' : showCanonical ? 'canonical' : null;

  /**
   * Load-failure detection cannot rely on React's `onError` alone: WebKit can
   * finish a failed image (`complete === true`, `naturalWidth === 0`) without
   * ever delivering the error event to the React handler, which would leave a
   * broken image instead of the fallback. A native listener plus an immediate
   * post-mount check covers both orderings.
   */
  useEffect(() => {
    if (!activeImageKind) return undefined;
    const node = imgRef.current;
    if (!node) return undefined;
    const onFail = () => {
      if (activeImageKind === 'bound') setFailed(true);
      else setCanonicalFailed(true);
    };
    node.addEventListener('error', onFail);
    if (node.complete && node.naturalWidth === 0) onFail();
    return () => node.removeEventListener('error', onFail);
  }, [activeImageKind, url, canonicalSrc]);

  const avatar = (
    <div
      className={`capsule-avatar ${color} ${className || ''}`}
      style={{ width: size, height: size }}
      data-avatar-shape={isUser ? shape : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
    >
      {showLoadedImage ? (
        <img ref={imgRef} src={url as string} alt={label || ''}
          style={photoStyle}
          draggable={false} onError={() => setFailed(true)} />
      ) : showCanonical ? (
        <img ref={imgRef} className="capsule-avatar__canonical" src={canonicalSrc} alt=""
          style={photoStyle}
          draggable={false} onError={() => setCanonicalFailed(true)} />
      ) : showInitial ? (
        <span className="capsule-avatar__initial" aria-hidden="true">{resolvedInitial}</span>
      ) : (
        <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" style={{ display: 'block' }}>
          <defs>
            <radialGradient id={gradientId} cx="40%" cy="35%" r="60%">
              <stop offset="0%" stopColor="#faf9f5" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#a28fb8" stopOpacity="0.18" />
            </radialGradient>
          </defs>
          {shape === 'circle' ? (
            <circle cx="16" cy="16" r="15.5" fill={`url(#${gradientId})`} />
          ) : (
            <rect x="0.5" y="0.5" width="31" height="31" rx={shape === 'rounded-square' ? 31 * ROUNDED_SQUARE_RADIUS : 0} fill={`url(#${gradientId})`} />
          )}
          {shape === 'circle' ? (
            <circle cx="16" cy="16" r="15.5" fill="none" stroke="rgba(162,143,184,0.30)" strokeWidth="1" />
          ) : (
            <rect x="0.5" y="0.5" width="31" height="31" rx={shape === 'rounded-square' ? 31 * ROUNDED_SQUARE_RADIUS : 0} fill="none" stroke="rgba(162,143,184,0.30)" strokeWidth="1" />
          )}
          <circle cx="11.5" cy="12.5" r="3.2" fill="rgba(162,143,184,0.30)" />
          <path d="M5 24c0-4 5-7 11-7s11 3 11 7" fill="none" stroke="rgba(162,143,184,0.20)" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )}
    </div>
  );
  return (frameFor || frame !== undefined)
    ? <FramedAvatar subject={frameFor} frame={frame} size={size}>{avatar}</FramedAvatar>
    : avatar;
}

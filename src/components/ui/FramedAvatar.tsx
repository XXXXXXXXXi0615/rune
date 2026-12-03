import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import builtinLightningFrame from '@/assets/avatar-frame/builtin-lightning-frame.png';
import { useAppStore } from '@/store/useAppStore';
import { useAssignedAvatarFrame } from '@/features/stash/useAvatarFrameApply';
import { shapeClipForOpening } from '@/features/stash/avatarFrameMath';
import type { AvatarFrameSubject, StoredAvatarFrame } from '@/features/stash/avatarFrameApply';
import './FramedAvatar.css';

export function FramedAvatar({
  subject,
  frame: frameOverride,
  size,
  className,
  style,
  badge,
  children,
}: {
  subject: AvatarFrameSubject | null | undefined;
  /** When provided (including null), preview this frame instead of the persisted assignment. */
  frame?: StoredAvatarFrame | null;
  size?: number;
  className?: string;
  style?: CSSProperties;
  badge?: ReactNode;
  children: ReactNode;
}) {
  const assigned = useAssignedAvatarFrame(frameOverride !== undefined ? undefined : subject);
  const frame = frameOverride !== undefined ? frameOverride : assigned;
  const isUser = subject === 'user';
  const userShape = useAppStore((store) => (isUser ? store.profile?.avatarShape : undefined));
  const [frameFailed, setFrameFailed] = useState(false);
  const frameImgRef = useRef<HTMLImageElement | null>(null);
  const src = frame ? (frame.kind === 'builtin' ? builtinLightningFrame : frame.image.dataUrl) : null;

  useEffect(() => {
    setFrameFailed(false);
    if (!src) return undefined;
    const node = frameImgRef.current;
    if (!node) return undefined;
    const onFail = () => setFrameFailed(true);
    node.addEventListener('error', onFail);
    if (node.complete && node.naturalWidth === 0) onFail();
    return () => node.removeEventListener('error', onFail);
  }, [src]);

  const boxStyle: CSSProperties = { ...style, ...(size ? { width: size, height: size } : null) };
  if (!frame || frameFailed || !src) {
    return <span className={className} style={boxStyle}>{children}{badge}</span>;
  }
  const { maskX, maskY, maskRX, maskRY } = frame.opening;
  const shape = userShape ?? 'circle';
  const subjectKey = subject === 'user' ? 'user' : subject?.characterId;
  return (
    <span
      className={`framed-avatar ${className || ''}`.trim()}
      style={boxStyle}
      data-avatar-frame={frame.id}
      data-avatar-frame-subject={subjectKey}
      data-avatar-shape={isUser ? shape : undefined}
    >
      <span
        className="framed-avatar__portrait"
        style={{ clipPath: `ellipse(${maskRX}% ${maskRY}% at ${maskX}% ${maskY}%)` }}
      >
        <span
          className="framed-avatar__shape"
          style={{ clipPath: shapeClipForOpening(shape, frame.opening) }}
        >
          {children}
        </span>
      </span>
      <img ref={frameImgRef} className="framed-avatar__frame" src={src} alt="" draggable={false} onError={() => setFrameFailed(true)} />
      {badge}
    </span>
  );
}
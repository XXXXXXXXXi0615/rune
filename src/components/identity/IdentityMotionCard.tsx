import { AvatarImage } from '@/components/ui/AvatarImage';
import { frameSubjectForPartner, type AvatarFrameSubject, type StoredAvatarFrame } from '@/features/stash/avatarFrameApply';
import type { AvatarImageMeta } from '@/types';

export interface IdentityMotionCardProps {
  displayName: string;
  identity: 'user' | 'agent';
  avatar?: AvatarImageMeta;
  initial: string;
  color: string;
  frameFor?: AvatarFrameSubject | null;
  frame?: StoredAvatarFrame | null;
}

/**
 * Decorative projection of an existing identity.
 *
 * This component owns no state, persistence, draft, focus or modal lifecycle.
 * Both faces are non-interactive and the production form remains outside the
 * 3D transform tree.
 */
export function IdentityMotionCard({
  displayName,
  identity,
  avatar,
  initial,
  color,
  frameFor,
  frame,
}: IdentityMotionCardProps) {
  const role = identity === 'user' ? 'MY PROFILE' : 'RUNE AGENT';
  const subject = frameFor !== undefined
    ? frameFor
    : (identity === 'user' ? 'user' : frameSubjectForPartner());
  return (
    <div
      className="uid-motion-card"
      data-testid="identity-motion-card"
      data-identity={identity}
      aria-hidden="true"
      inert
    >
      <div className="uid-motion-card__face uid-motion-card__face--front">
        <span className="uid-motion-card__moon">☾</span>
        <div className="uid-motion-card__main">
          <AvatarImage
            avatarConfig={avatar}
            fallbackInitial={initial}
            initial={initial}
            color={color}
            size={34}
            label=""
            frameFor={subject}
            frame={frame}
          />
          <span className="uid-motion-card__copy">
            <strong>{displayName}</strong>
          </span>
        </div>
        <small>{role}</small>
      </div>
      <div className="uid-motion-card__face uid-motion-card__face--back">
        <span className="uid-motion-card__star">✦</span>
        <div className="uid-motion-card__main">
          <AvatarImage
            avatarConfig={avatar}
            fallbackInitial={initial}
            initial={initial}
            color={color}
            size={28}
            label=""
            frameFor={subject}
            frame={frame}
          />
          <span className="uid-motion-card__copy">
            <strong>{displayName}</strong>
          </span>
        </div>
        <small>{identity === 'user' ? 'MOONMILK ID' : 'PRIVATE CONSTELLATION'}</small>
      </div>
    </div>
  );
}

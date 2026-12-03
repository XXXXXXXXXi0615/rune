import { useRef, useState } from 'react';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { frameSubjectForPartner } from '@/features/stash/avatarFrameApply';
import { ProfilePopover, type ProfilePopoverTab } from '@/components/identity/ProfilePopover';
import {
  UnifiedIdentityEditor,
  type UnifiedIdentityTab,
} from '@/components/identity/UnifiedIdentityEditor';
import { selectAgentAvatar, selectAgentDisplayName, useAppStore } from '@/store/useAppStore';
import { resolveCurrentUserAvatar } from '@/utils/resolveCurrentUserAvatar';

/**
 * Home top-bar projection of the existing Agent and User identity owners.
 *
 * Avatar click opens a v8 frosted card (ProfilePopover) anchored to that
 * avatar. Clicking the card opens UnifiedIdentityEditor as a single card:
 * the user entry shows 我的資料, the agent entry shows 智能體. A single
 * editor shell stays mounted for the session; asking for the other card
 * swaps the body in place (a dirty draft is confirmed before it is dropped).
 */
export function PairIdentityCapsule() {
  const profile = useAppStore((state) => state.profile);
  const userName = useAppStore((state) => state.userName);
  const partner = useAppStore((state) => state.partner);
  const agentButtonRef = useRef<HTMLButtonElement>(null);
  const userButtonRef = useRef<HTMLButtonElement>(null);
  const [popover, setPopover] = useState<ProfilePopoverTab | null>(null);
  const [editorTab, setEditorTab] = useState<UnifiedIdentityTab | null>(null);

  const agentName = selectAgentDisplayName(partner);
  const agentAvatar = selectAgentAvatar(partner);
  const agentInitial = (partner.avatarInitial || agentName || '智').charAt(0).toUpperCase();
  const displayName = profile.displayName || userName || '理';
  const userAvatar = resolveCurrentUserAvatar(profile, userName);
  const userInitial = userAvatar.initial || (displayName || '理').charAt(0).toUpperCase();

  const closeEditor = () => {
    const trigger = editorTab === 'agent' ? agentButtonRef : userButtonRef;
    setEditorTab(null);
    requestAnimationFrame(() => trigger.current?.focus());
  };

  const onAvatarClick = (tab: UnifiedIdentityTab) => {
    if (editorTab !== null) {
      // Editor already open: ask the shell for the other card. Do not remount.
      setEditorTab(tab);
      setPopover(null);
      return;
    }
    setPopover((current) => (current === tab ? null : tab));
  };

  const onOpenEditor = (tab: UnifiedIdentityTab) => {
    setPopover(null);
    setEditorTab(tab);
  };

  return <>
    <div
      className="pair-identity-capsule capsule-companion"
      data-testid="pair-identity-capsule"
      data-connection-state="unknown"
      title={`${agentName} × ${displayName}`}
    >
      <button
        ref={agentButtonRef}
        type="button"
        className="pair-identity-capsule__avatar pair-identity-capsule__avatar--agent"
        data-testid="agent-avatar-button"
        aria-label="編輯智能體"
        aria-haspopup="dialog"
        aria-expanded={popover === 'agent' || editorTab === 'agent'}
        onClick={() => onAvatarClick('agent')}
      >
        <AvatarImage
          avatarConfig={agentAvatar}
          fallbackStyle="initial"
          fallbackInitial={agentInitial}
          initial={agentInitial}
          color={partner.avatarColor || 'char'}
          size={32}
          label={`當前智能體：${agentName}`}
          frameFor={frameSubjectForPartner(partner)}
        />
      </button>
      <span
        className="pair-identity-capsule__link"
        data-testid="pair-connection-glyph"
        aria-hidden="true"
      >
        <svg viewBox="0 0 28 12" width="28" height="12" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" aria-hidden="true">
          <path d="M1 6c2.2-3 4.4-3 6.6 0s4.4 3 6.6 0 4.4-3 6.6 0 4.4 3 6.2 0" />
        </svg>
      </span>
      <button
        ref={userButtonRef}
        type="button"
        className="pair-identity-capsule__avatar pair-identity-capsule__avatar--user"
        data-testid="user-avatar"
        aria-label="編輯個人資料"
        aria-haspopup="dialog"
        aria-expanded={popover === 'user' || editorTab === 'user'}
        onClick={() => onAvatarClick('user')}
      >
        <AvatarImage
          avatarConfig={userAvatar.avatarImage}
          fallbackStyle="initial"
          fallbackInitial={userInitial}
          initial={userInitial}
          color={userAvatar.color || 'user'}
          size={32}
          label={`目前使用者：${displayName}`}
          frameFor="user"
        />
      </button>
    </div>
    <ProfilePopover
      open={popover}
      onOpenChange={setPopover}
      onOpenEditor={onOpenEditor}
      user={{
        displayName,
        initial: userInitial,
        color: userAvatar.color || 'user',
        avatar: userAvatar.avatarImage,
      }}
      agent={{
        displayName: agentName,
        initial: agentInitial,
        color: partner.avatarColor || 'char',
        avatar: agentAvatar,
      }}
      userAnchorRef={userButtonRef}
      agentAnchorRef={agentButtonRef}
    />
    {editorTab !== null && (
      <UnifiedIdentityEditor initialTab={editorTab} requestedTab={editorTab} onClose={closeEditor} />
    )}
  </>;
}

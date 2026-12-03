import { useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ChatInboxContent } from '@/pages/ChatInboxPage';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { ChatSectionTabs } from '@/components/chat/moments/ChatSectionTabs';
import { MomentsFeed } from '@/components/chat/moments/MomentsFeed';
import { MomentsComposerSheet } from '@/components/chat/moments/MomentsComposerSheet';
import { useMomentAuthor } from '@/components/chat/moments/useMomentAuthor';
import { CURRENT_USER_MOMENT_AUTHOR_ID } from '@/features/moments/domain';
import { MomentsCover } from '@/components/chat/moments/MomentsCover';
import { isChatMomentRoute } from '@/utils/chatRoutes';

function ChatLandingHeader() {
  const identity = useMomentAuthor(CURRENT_USER_MOMENT_AUTHOR_ID);

  return (
      <AvatarImage
        avatarConfig={identity.avatarImage}
        fallbackStyle="initial"
        fallbackInitial={identity.initial}
        initial={identity.initial}
        color={identity.color}
        size={44}
        label={identity.displayName}
        frameFor="user"
      />
  );
}

/** P0: the single publish entry lives in the Moments header — no floating duplicate. */
function MomentsComposeEntry({ onOpen }: { onOpen: (trigger: HTMLButtonElement) => void }) {
  return (
    <button
      type="button"
      className="moments-compose-entry"
      aria-label="發一條動態"
      title="發一條動態"
      data-testid="moments-compose-entry"
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
        <path d="M18.4 2.6a2 2 0 0 1 2.8 2.8L12 14.6l-3.6.9.9-3.6 9.1-9.3Z" />
      </svg>
    </button>
  );
}

export function ChatLandingPage() {
  const { pathname } = useLocation();
  const momentsActive = isChatMomentRoute(pathname);
  const [composerOpen, setComposerOpen] = useState(false);
  const composeTrigger = useRef<HTMLButtonElement | null>(null);
  const openComposer = (trigger: HTMLButtonElement) => { composeTrigger.current = trigger; setComposerOpen(true); };
  const closeComposer = () => {
    setComposerOpen(false);
    window.requestAnimationFrame(() => composeTrigger.current?.focus({ preventScroll: true }));
  };

  return (
    <section
      className={`chat-landing-page${momentsActive ? ' is-moments social-page' : ' is-messages'}`}
      data-chat-landing-section={momentsActive ? 'moments' : 'messages'}
      data-clawd-anchor={momentsActive ? 'chat-moments' : 'chat-list'}
    >
      <ChatSectionTabs actions={momentsActive ? <MomentsComposeEntry onOpen={openComposer} /> : <ChatLandingHeader />} />
      {momentsActive && <MomentsCover />}
      {momentsActive ? <MomentsFeed /> : <ChatInboxContent />}
      {momentsActive && composerOpen && <MomentsComposerSheet onClose={closeComposer} />}
    </section>
  );
}

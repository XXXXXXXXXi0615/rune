import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChatHistorySidebar } from '@/components/chat/ChatHistorySidebar';
import { ChatIconRail } from '@/components/chat/ChatIconRail';
import { useChatShell } from '@/components/chat/ChatShell';
import { MomentsFeed } from '@/components/chat/moments/MomentsFeed';
import { MomentsComposerSheet } from '@/components/chat/moments/MomentsComposerSheet';
import { MomentsCover } from '@/components/chat/moments/MomentsCover';
import '@/pages/Chat/ChatWorkspace.css';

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

export function ChatMomentsPage() {
  const shell = useChatShell();
  const [composerOpen, setComposerOpen] = useState(false);
  const composeTrigger = useRef<HTMLButtonElement | null>(null);
  const openComposer = (trigger: HTMLButtonElement) => { composeTrigger.current = trigger; setComposerOpen(true); };
  const closeComposer = () => {
    setComposerOpen(false);
    window.requestAnimationFrame(() => composeTrigger.current?.focus({ preventScroll: true }));
  };

  useEffect(() => {
    if (!shell.drawerOpen) return undefined;
    const root = document.querySelector('.chat-moments-shell.is-drawer-open .cw-sidebar, .chat-workspace.is-drawer-open .cw-sidebar') as HTMLElement | null;
    const focusables = () => {
      if (!root) return [];
      return Array.from(root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
        .filter((el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true');
    };
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => focusables()[0]?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        shell.closeDrawer();
        return;
      }
      if (event.key !== 'Tab') return;
      const nodes = focusables();
      if (!nodes.length) return;
      const index = nodes.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) {
        event.preventDefault();
        nodes[nodes.length - 1]?.focus();
      } else if (!event.shiftKey && (index === nodes.length - 1 || index === -1)) {
        event.preventDefault();
        nodes[0]?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      requestAnimationFrame(() => previous?.focus({ preventScroll: true }));
    };
  }, [shell.closeDrawer, shell.drawerOpen]);

  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setHeaderSlot(shell.isMobile ? null : document.querySelector<HTMLElement>('[data-testid="stb-chat-header-slot"]'));
  }, [shell.isMobile]);
  const mergeWideHeader = Boolean(headerSlot);

  const momentsHeader = (
    <>
      {shell.isMobile && (
            <button
              type="button"
              className="chat-moments-menu"
              aria-label="開啟聊天紀錄"
              aria-expanded={shell.drawerOpen}
              aria-controls="chat-history-sidebar"
              data-testid="chat-history-menu"
              onClick={shell.toggleDrawer}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" />
              </svg>
            </button>
      )}
            <h1>朋友圈</h1>
            <div className="chat-mobile-nav-actions">
              <MomentsComposeEntry onOpen={openComposer} />
            </div>
    </>
  );

  return (
    <section
      id="chat-view"
      className="chat-landing-page is-moments social-page"
      data-chat-landing-section="moments"
      data-clawd-anchor="chat-moments"
      data-testid="chat-moments-page"
    >
      <div className={`chat-moments-shell chat-workspace${shell.isMobile ? ' is-mobile' : ''}${shell.collapsed ? ' is-collapsed' : ''}${shell.drawerOpen ? ' is-drawer-open' : ''}`}>
        <div className="cw-drawer-backdrop" onClick={shell.closeDrawer} aria-hidden="true" />
        <ChatIconRail />
        <ChatHistorySidebar />
        <div className="chat-moments-main">
          {mergeWideHeader && headerSlot ? createPortal(<div className="stb-chat-header-slot__inner" data-testid="moments-wide-header">{momentsHeader}</div>, headerSlot) : null}
          {mergeWideHeader ? null : (
          <header className="chat-moments-page-header">
            {momentsHeader}
          </header>
          )}
          <div className="chat-moments-scroll">
            <MomentsCover />
            <MomentsFeed />
          </div>
        </div>
      </div>
      {composerOpen && <MomentsComposerSheet onClose={closeComposer} />}
    </section>
  );
}

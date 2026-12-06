import { useCallback, useEffect, useRef, useState } from 'react';
import { MomentsCover } from '@/components/chat/moments/MomentsCover';
import { MomentsComposerSheet } from '@/components/chat/moments/MomentsComposerSheet';
import { MomentsFeed } from '@/components/chat/moments/MomentsFeed';
import { MomentsNewPostsPill, MomentsPullIndicator, MomentsRefreshButton, useMomentsFeedRefresh } from '@/components/chat/moments/MomentsFeedRefresh';
import { useMomentsStore } from '@/features/moments/store';

/** Scroll distance after which the cover's own controls are gone and the compact glass header takes over. */
export const MOMENTS_COMPACT_SCROLL = 150;

export function ComposeGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.4 2.6a2 2 0 0 1 2.8 2.8L12 14.6l-3.6.9.9-3.6 9.1-9.3Z" />
    </svg>
  );
}

export function CloseGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>;
}

interface MomentsModuleProps {
  onClose: () => void;
  /** Desktop tier has no pull gesture, so it gets an explicit refresh control. */
  desktop: boolean;
}

/**
 * Moments home view: cover with ghost controls, feed, and a compact sticky header once the cover
 * has scrolled away. It renders inside the overlay panel and owns no routing; closing is injected.
 */
export function MomentsModule({ onClose, desktop }: MomentsModuleProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const composeTrigger = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const refreshing = useMomentsStore((state) => state.refreshing);
  const feedRefresh = useMomentsFeedRefresh(anchorRef, !desktop);

  const openComposer = useCallback((trigger: HTMLElement) => { composeTrigger.current = trigger; setComposerOpen(true); }, []);
  const closeComposer = useCallback(() => {
    setComposerOpen(false);
    window.requestAnimationFrame(() => composeTrigger.current?.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return undefined;
    const onScroll = () => setCompact(node.scrollTop > MOMENTS_COMPACT_SCROLL);
    onScroll();
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => node.removeEventListener('scroll', onScroll);
  }, []);

  const compose = (
    <button type="button" className="cover-action-btn" aria-label="發一條動態" title="發一條動態" data-testid="moments-compose-entry" onClick={(event) => openComposer(event.currentTarget)}>
      <ComposeGlyph />
    </button>
  );
  const refresh = desktop ? <MomentsRefreshButton refreshing={refreshing} onRefresh={() => void feedRefresh.refreshNow()} /> : null;
  const close = (
    <button type="button" className="cover-action-btn" aria-label="關閉朋友圈" title="關閉" data-testid="moments-close" onClick={onClose}>
      <CloseGlyph />
    </button>
  );

  return (
    <>
      {compact && (
        <header className="moments-modal__compact" data-testid="moments-compact-header">
          <h2>朋友圈</h2>
          <div className="moments-modal__compact-actions">
            {refresh}
            <button type="button" className="moments-modal__icon-btn" aria-label="發一條動態" title="發一條動態" data-testid="moments-compose-entry-compact" onClick={(event) => openComposer(event.currentTarget)}>
              <ComposeGlyph />
            </button>
            <button type="button" className="moments-modal__icon-btn" aria-label="關閉朋友圈" title="關閉" data-testid="moments-close-compact" onClick={onClose}>
              <CloseGlyph />
            </button>
          </div>
        </header>
      )}
      <MomentsNewPostsPill count={feedRefresh.newCount} onReveal={feedRefresh.revealNew} />
      <div className="moments-modal__scroll" ref={scrollRef} data-testid="moments-scroll">
        <div className="moments-modal__inner" ref={anchorRef}>
          {!desktop && <MomentsPullIndicator travel={feedRefresh.travel} phase={feedRefresh.phase} />}
          <MomentsCover title="朋友圈" leadingActions={<>{refresh}{compose}</>} trailingActions={close} />
          <div className="moments-modal__feed">
            <MomentsFeed />
          </div>
        </div>
      </div>
      {composerOpen && <MomentsComposerSheet onClose={closeComposer} />}
    </>
  );
}

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AppIcon } from '@/components/icons/AppIcon';
import { RuneBrandLogo } from '@/components/branding/RuneBrandLogo';
import { useChatShell } from '@/components/chat/ChatShell';
import { isChatConversationRoute, isChatMomentRoute } from '@/utils/chatRoutes';
import { useRuneUtilityStore } from '@/store/useRuneUtilityStore';
import './ChatIconRail.css';

type RailAction = 'new' | 'moments' | 'search' | 'projects' | 'bookmarks' | 'settings' | 'launcher';

function MomentsIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="7" y="7" width="13" height="13" rx="2.4" />
      <path d="M17 7V6.2A2.2 2.2 0 0 0 14.8 4H6.2A2.2 2.2 0 0 0 4 6.2v8.6A2.2 2.2 0 0 0 6.2 17H7" />
      <circle cx="13.2" cy="12.2" r="1.7" />
      <path d="m16.6 16.2-2.1-2.2-2.3 2.4H8.8l3.2-3.4" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h4.2l1.6 2H18.5A2.5 2.5 0 0 1 21 9.5v8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-10Z" />
    </svg>
  );
}

function BookmarkIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 4.5h10a1.5 1.5 0 0 1 1.5 1.5v13L12 16.2 5.5 19V6A1.5 1.5 0 0 1 7 4.5Z" />
    </svg>
  );
}

const ITEMS: { id: RailAction; label: string; testId: string }[] = [
  { id: 'new', label: '新對話', testId: 'chat-icon-rail-new' },
  { id: 'moments', label: '朋友圈', testId: 'chat-icon-rail-moments' },
  { id: 'search', label: '搜尋', testId: 'chat-icon-rail-search' },
  { id: 'projects', label: '專案', testId: 'chat-icon-rail-projects' },
  { id: 'bookmarks', label: '收藏', testId: 'chat-icon-rail-bookmarks' },
  { id: 'settings', label: '設定', testId: 'chat-icon-rail-settings' },
  { id: 'launcher', label: '開啟 Rune 功能選單', testId: 'chat-icon-rail-launcher' },
];

function revealThen(selector: string, focus: boolean) {
  const run = () => {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) return;
    el.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    if (focus) el.focus();
  };
  requestAnimationFrame(() => {
    requestAnimationFrame(run);
    window.setTimeout(run, 80);
  });
}

export function ChatIconRail() {
  const shell = useChatShell();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const [section, setSection] = useState<'search' | 'projects' | 'bookmarks' | null>(null);
  const launcherOpen = useRuneUtilityStore((state) => state.open || state.switcherOpen);
  const toggleLauncher = useRuneUtilityStore((state) => state.toggleLauncher);

  useEffect(() => {
    setSection(null);
  }, [pathname]);

  const revealSidebar = useCallback(() => {
    shell.revealSidebar();
  }, [shell]);

  const onSearch = useCallback(() => {
    revealSidebar();
    setSection('search');
    revealThen('[data-testid="chat-history-search"]', true);
  }, [revealSidebar]);

  const onProjects = useCallback(() => {
    revealSidebar();
    setSection('projects');
    revealThen('[data-testid="chat-history-projects"]', false);
  }, [revealSidebar]);

  const onBookmarks = useCallback(() => {
    revealSidebar();
    setSection('bookmarks');
    revealThen('[data-testid="chat-history-bookmarks"]', false);
  }, [revealSidebar]);

  const onNew = useCallback(() => {
    setSection(null);
    shell.goToNewChat();
  }, [shell]);

  const momentsActive = isChatMomentRoute(pathname);
  const newActive = (pathname === '/chat' || pathname === '/chat/') && section === null;
  const searchActive = section === 'search' || (section === null && isChatConversationRoute(pathname));
  const projectsActive = section === 'projects';
  const bookmarksActive = section === 'bookmarks';

  const onNavKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
    const items = Array.from(navRef.current?.querySelectorAll<HTMLElement>('[data-rail-item]') ?? []);
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    let next = 0;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length;
    else next = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  if (shell.isMobile) return null;

  const renderIcon = (id: RailAction) => {
    if (id === 'new') return <AppIcon name="plus" size={20} />;
    if (id === 'moments') return <MomentsIcon />;
    if (id === 'search') return <AppIcon name="search" size={20} />;
    if (id === 'projects') return <FolderIcon />;
    if (id === 'bookmarks') return <BookmarkIcon />;
    if (id === 'settings') return <AppIcon name="settings" size={20} />;
    return <RuneBrandLogo mood="neutral" decorative />;
  };

  const isActive = (id: RailAction) => {
    if (id === 'new') return newActive;
    if (id === 'moments') return momentsActive;
    if (id === 'search') return searchActive;
    if (id === 'projects') return projectsActive;
    if (id === 'bookmarks') return bookmarksActive;
    if (id === 'launcher') return launcherOpen;
    return false;
  };

  return (
    <nav
      ref={navRef}
      className="chat-icon-rail"
      data-testid="chat-icon-rail"
      aria-label="聊天捷徑"
      onKeyDown={onNavKeyDown}
    >
      <div className="chat-icon-rail__stack">
        {ITEMS.filter((item) => item.id !== 'launcher').map((item) => {
          const active = isActive(item.id);
          const className = `chat-icon-rail__btn${active ? ' is-active' : ''}`;
          const tooltip = item.label;
          if (item.id === 'moments') {
            return (
              <NavLink
                key={item.id}
                to="/chat/moments"
                data-rail-item
                data-testid={item.testId}
                className={({ isActive: routeActive }) => `chat-icon-rail__btn${routeActive || momentsActive ? ' is-active' : ''}`}
                aria-label={item.label}
                aria-current={momentsActive ? 'page' : undefined}
                title={tooltip}
                onClick={() => setSection(null)}
              >
                {renderIcon(item.id)}
                <span className="chat-icon-rail__tooltip">{tooltip}</span>
              </NavLink>
            );
          }
          if (item.id === 'settings') {
            return (
              <NavLink
                key={item.id}
                to="/settings"
                data-rail-item
                data-testid={item.testId}
                className={className}
                aria-label={item.label}
                title={tooltip}
              >
                {renderIcon(item.id)}
                <span className="chat-icon-rail__tooltip">{tooltip}</span>
              </NavLink>
            );
          }
          const onClick = item.id === 'new' ? onNew : item.id === 'search' ? onSearch : item.id === 'projects' ? onProjects : onBookmarks;
          return (
            <button
              key={item.id}
              type="button"
              data-rail-item
              data-testid={item.testId}
              className={className}
              aria-label={item.label}
              aria-pressed={active}
              title={tooltip}
              onClick={onClick}
            >
              {renderIcon(item.id)}
              <span className="chat-icon-rail__tooltip">{tooltip}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        data-rail-item
        data-testid="chat-icon-rail-launcher"
        className={`chat-icon-rail__btn chat-icon-rail__launcher${launcherOpen ? ' is-active' : ''}`}
        aria-label="開啟 Rune 功能選單"
        aria-haspopup="dialog"
        aria-expanded={launcherOpen}
        aria-controls="rune-launcher-panel"
        title="Rune 功能選單"
        data-pet-safe-region="interactive"
        onClick={toggleLauncher}
      >
        {renderIcon('launcher')}
        <span className="chat-icon-rail__tooltip">Rune 功能選單</span>
      </button>
    </nav>
  );
}

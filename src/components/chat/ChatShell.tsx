import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { isChatShellNarrow, readChatShellWidth } from '@/features/chat/chatShellWidth';

const COLLAPSE_KEY = 'rune.chatHistory.collapsed';

interface ChatShellValue {
  collapsed: boolean;
  drawerOpen: boolean;
  isMobile: boolean;
  toggleCollapsed: () => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  goToNewChat: (draftProjectId?: string) => void;
  revealSidebar: () => void;
}

const ChatShellContext = createContext<ChatShellValue | null>(null);

export function useChatShell(): ChatShellValue {
  const value = useContext(ChatShellContext);
  if (!value) throw new Error('useChatShell must be used within ChatShell');
  return value;
}

export function useChatShellOptional(): ChatShellValue | null {
  return useContext(ChatShellContext);
}

function readCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => isChatShellNarrow());
  useEffect(() => {
    const sync = () => setIsMobile(isChatShellNarrow(readChatShellWidth()));
    sync();
    const app = document.getElementById('app');
    const observer = typeof ResizeObserver !== 'undefined' && app ? new ResizeObserver(sync) : null;
    observer?.observe(app!);
    window.addEventListener('resize', sync);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, []);
  return isMobile;
}

export function ChatShell({ forceMobile, forceDrawer }: { forceMobile?: boolean; forceDrawer?: boolean } = {}) {
  const navigate = useNavigate();
  const detectedMobile = useIsMobile();
  const isMobile = forceMobile ?? detectedMobile;
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(Boolean(forceDrawer));

  useEffect(() => {
    if (forceDrawer) {
      setDrawerOpen(true);
      return;
    }
    if (!isMobile) setDrawerOpen(false);
  }, [forceDrawer, isMobile]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      /* ignore quota */
    }
  }, [collapsed]);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const toggleDrawer = useCallback(() => setDrawerOpen((open) => !open), []);
  const toggleCollapsed = useCallback(() => setCollapsed((value) => !value), []);
  const goToNewChat = useCallback((draftProjectId?: string) => {
    setDrawerOpen(false);
    navigate('/chat', { state: draftProjectId ? { draftProjectId } : {} });
  }, [navigate]);
  const revealSidebar = useCallback(() => {
    if (!isMobile) setCollapsed(false);
  }, [isMobile]);

  const value = useMemo<ChatShellValue>(() => ({
    collapsed: isMobile ? false : collapsed,
    drawerOpen: isMobile && drawerOpen,
    isMobile,
    toggleCollapsed,
    openDrawer,
    closeDrawer,
    toggleDrawer,
    goToNewChat,
    revealSidebar,
  }), [collapsed, closeDrawer, drawerOpen, goToNewChat, isMobile, openDrawer, revealSidebar, toggleCollapsed, toggleDrawer]);

  return (
    <ChatShellContext.Provider value={value}>
      <Outlet />
    </ChatShellContext.Provider>
  );
}

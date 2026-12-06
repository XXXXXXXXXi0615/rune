// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { ChatHistorySidebar } from '@/components/chat/ChatHistorySidebar';
import { ChatShell, useChatShell } from '@/components/chat/ChatShell';
import { ChatWorkspace } from '@/pages/Chat/ChatWorkspace';
import { useAppStore } from '@/store/useAppStore';
import { useReplyActionsStore } from '@/features/chat/replyActionsStore';
import type { Conversation } from '@/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let conversationsSnapshot: Conversation[] = [];
let activeSnapshot: string | null;
let projectsSnapshot: ReturnType<typeof useAppStore.getState>['chatProjects'] = [];
let bookmarksSnapshot: ReturnType<typeof useReplyActionsStore.getState>['bookmarks'] = [];
const realMatchMedia = window.matchMedia;
const realInnerWidth = window.innerWidth;
let shellWidth = 1024;

function applyShellWidth(node: HTMLElement, width: number) {
  Object.defineProperty(node, 'clientWidth', { configurable: true, get: () => width });
  node.getBoundingClientRect = () => ({
    width, height: 800, top: 0, left: 0, right: width, bottom: 800, x: 0, y: 0, toJSON() { return {}; },
  });
}

function mount(node: ReactNode) {
  host = document.createElement('div');
  host.id = 'app';
  applyShellWidth(host, shellWidth);
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => { root!.render(node); });
  return host;
}

async function flushFrames() {
  await act(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

const NOW = Date.parse('2026-11-30T10:00:00+08:00');

function makeConversation(partial: Partial<Conversation> & { id: string; title: string; lastMessageAt: number }): Conversation {
  return {
    messages: partial.messages ?? [{
      id: `m-${partial.id}`,
      sender: 'me',
      type: 'text',
      content: '已有內容',
      time: new Date(partial.lastMessageAt).toISOString(),
      status: 'sent',
    }],
    createdAt: partial.lastMessageAt,
    updatedAt: partial.lastMessageAt,
    autoTitle: true,
    kind: partial.kind ?? 'direct',
    type: partial.kind ?? 'direct',
    ...partial,
  } as Conversation;
}

function seedHistory() {
  const conversations = [
    makeConversation({ id: 'today-1', title: '今日行程', lastMessageAt: Date.parse('2026-11-30T09:00:00+08:00') }),
    makeConversation({ id: 'yesterday-1', title: '昨日筆記', lastMessageAt: Date.parse('2026-11-29T18:00:00+08:00') }),
    makeConversation({ id: 'earlier-1', title: '更早的對話', lastMessageAt: Date.parse('2026-10-01T12:00:00+08:00') }),
    makeConversation({
      id: 'group-1',
      title: '家庭群',
      lastMessageAt: Date.parse('2026-11-30T08:00:00+08:00'),
      kind: 'group',
      type: 'group',
    }),
    makeConversation({ id: 'pinned-1', title: '釘選事項', lastMessageAt: Date.parse('2026-11-01T12:00:00+08:00'), pinned: true }),
  ];
  useAppStore.setState({ conversations, activeConversationId: undefined, chatProjects: [] });
}

function mockMobile(isMobile: boolean, appWidth?: number) {
  shellWidth = appWidth ?? (isMobile ? 390 : 1024);
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: shellWidth >= 768 ? 1280 : 390 });
  window.matchMedia = ((query: string) => ({
    matches: isMobile && query.includes('max-width: 767px'),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

function ShellLayout() {
  const shell = useChatShell();
  const openDrawer = shell.openDrawer;
  const isMobile = shell.isMobile;
  useEffect(() => {
    if (isMobile) openDrawer();
  }, [isMobile, openDrawer]);
  return createElement(ChatWorkspace, {
    collapsed: shell.collapsed,
    drawerOpen: shell.drawerOpen,
    onCloseDrawer: shell.closeDrawer,
    sidebar: createElement(ChatHistorySidebar),
    header: createElement('button', {
      type: 'button',
      'data-testid': 'chat-history-menu',
      onClick: shell.openDrawer,
    }, '選單'),
    composer: null,
    children: createElement(Outlet),
  });
}

function renderShell(entry = '/chat', isMobile = false, appWidth?: number) {
  mockMobile(isMobile, appWidth);
  return mount(
    createElement(MemoryRouter, { initialEntries: [entry] },
      createElement(Routes, null,
        createElement(Route, { path: '/chat', element: createElement(ChatShell) },
          createElement(Route, { element: createElement(ShellLayout) },
            createElement(Route, { index: true, element: createElement('div', { 'data-testid': 'chat-canvas' }, '今天想聊什麼？') }),
            createElement(Route, { path: 'moments', element: createElement('div', { 'data-testid': 'moments-page' }, '朋友圈頁面') }),
            createElement(Route, { path: ':conversationId', element: createElement('div', { 'data-testid': 'open-conversation' }) }),
          ),
        ),
      ),
    ),
  );
}

beforeEach(() => {
  conversationsSnapshot = useAppStore.getState().conversations;
  activeSnapshot = useAppStore.getState().activeConversationId;
  projectsSnapshot = useAppStore.getState().chatProjects;
  bookmarksSnapshot = useReplyActionsStore.getState().bookmarks;
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  seedHistory();
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  window.matchMedia = realMatchMedia;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: realInnerWidth });
  shellWidth = 1024;
  vi.useRealTimers();
  useAppStore.setState({ conversations: conversationsSnapshot, activeConversationId: activeSnapshot, chatProjects: projectsSnapshot });
  useReplyActionsStore.setState({ bookmarks: bookmarksSnapshot });
});

describe('Chat history layout', () => {
  it('renders date groups and a group badge, and has no sidebar moments icon on wide', () => {
    const el = renderShell('/chat');
    expect(el.querySelector('[data-testid="chat-history-moments"]')).toBeNull();
    // The global DesktopNavRail owns the left strip; chat renders no rail of its own.
    expect(el.querySelector('[data-testid="chat-icon-rail"]')).toBeNull();
    const momentsEntry = el.querySelector('[data-testid="chat-history-moments-entry"]') as HTMLAnchorElement | null;
    expect(momentsEntry?.getAttribute('href')).toBe('/chat/moments');
    expect(momentsEntry?.textContent).toContain('朋友圈');
    expect(el.textContent).not.toContain('建立群聊');
    expect(el.querySelector('.chat-section-tab')).toBeNull();
    expect(el.querySelector('[data-testid="ai-status-compact"]')).toBeNull();
    expect(el.querySelector('[data-testid="chat-history-group-today"]')?.textContent).toContain('今天');
    expect(el.querySelector('[data-testid="chat-history-group-yesterday"]')?.textContent).toContain('昨日筆記');
    expect(el.querySelector('[data-testid="chat-history-group-earlier"]')?.textContent).toContain('更早的對話');
    expect(el.querySelector('[data-testid="chat-history-group-pinned"]')?.textContent).toContain('釘選事項');
    expect(el.querySelector('[data-testid="chat-group-badge"]')?.textContent).toBe('群');
    expect(el.textContent).toContain('家庭群');
    expect(el.querySelector('.chat-history-sidebar .conversation-avatar, .chat-history-sidebar .identity-avatar, .chat-history-sidebar .group-avatar-collage')).toBeNull();
    expect(el.querySelector('.conv-card.history-slim')).not.toBeNull();
    expect(el.querySelector('[data-testid="chat-history-bookmarks"]')?.textContent).toContain('收藏');
  });

  it('opens an existing conversation from history without leaving the shell', () => {
    const el = renderShell('/chat');
    const before = useAppStore.getState().conversations.length;
    const item = Array.from(el.querySelectorAll('.conv-card')).find((node) => node.textContent?.includes('今日行程')) as HTMLElement;
    expect(item).toBeTruthy();
    act(() => { item.click(); });
    expect(el.querySelector('[data-testid="open-conversation"]')).not.toBeNull();
    expect(useAppStore.getState().conversations).toHaveLength(before);
    expect(useAppStore.getState().activeConversationId).toBe('today-1');
    expect(item.classList.contains('active')).toBe(true);
  });

  it('highlights the conversation that matches the route, even before a click', () => {
    const el = renderShell('/chat/today-1');
    const item = Array.from(el.querySelectorAll('.conv-card.history-slim')).find((node) => node.textContent?.includes('今日行程')) as HTMLElement;
    expect(item).toBeTruthy();
    expect(item.classList.contains('active')).toBe(true);
    const others = Array.from(el.querySelectorAll('.conv-card.history-slim')).filter((node) => !node.textContent?.includes('今日行程'));
    expect(others.every((node) => !node.classList.contains('active'))).toBe(true);
    expect(item.classList.contains('is-title-only')).toBe(true);
    expect(item.querySelector('.conv-card-time')).toBeNull();
    expect(item.querySelector('.conv-card-preview')).toBeNull();
    expect(item.querySelector('.conv-card-bottom')).toBeNull();
  });

  it('does not create an empty 新對話 when starting a blank canvas', () => {
    const el = renderShell('/chat/today-1');
    const before = useAppStore.getState().conversations.length;
    act(() => { (el.querySelector('[data-testid="chat-history-new"]') as HTMLButtonElement).click(); });
    expect(useAppStore.getState().conversations).toHaveLength(before);
    expect(useAppStore.getState().conversations.some((item) => item.title === '新對話' && item.messages.length === 0)).toBe(false);
    expect(el.querySelector('[data-testid="chat-canvas"]')).not.toBeNull();
  });

  it('moves 管理 into a secondary 選擇 menu', () => {
    const el = renderShell('/chat');
    expect(Array.from(el.querySelectorAll('button')).some((button) => button.textContent === '管理')).toBe(false);
    act(() => { (el.querySelector('[data-testid="chat-history-more"]') as HTMLButtonElement).click(); });
    expect(el.querySelector('[data-testid="chat-history-select"]')?.textContent).toBe('選擇');
  });

  function openItemMenu(el: HTMLElement, title: string) {
    const card = Array.from(el.querySelectorAll('.conv-card')).find((node) => node.textContent?.includes(title)) as HTMLElement;
    const menuBtn = card.querySelector('.conv-card-menu-btn') as HTMLButtonElement;
    act(() => { menuBtn.click(); });
    return menuBtn;
  }

  it('renames, pins and confirms delete from the item menu', () => {
    const el = renderShell('/chat');
    openItemMenu(el, '昨日筆記');
    const pin = Array.from(document.querySelectorAll('.conv-ctx-item')).find((node) => node.textContent?.includes('釘選')) as HTMLButtonElement;
    act(() => { pin.click(); });
    expect(useAppStore.getState().conversations.find((item) => item.id === 'yesterday-1')?.pinned).toBe(true);

    openItemMenu(el, '昨日筆記');
    const rename = Array.from(document.querySelectorAll('.conv-ctx-item')).find((node) => node.textContent?.includes('重新命名')) as HTMLButtonElement;
    expect(rename).toBeTruthy();
    act(() => { rename.click(); });
    const input = document.querySelector('.conversation-action-dialog input') as HTMLInputElement;
    expect(input).toBeTruthy();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setter?.call(input, '改過的標題');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const save = Array.from(document.querySelectorAll('.conversation-action-dialog button')).find((node) => node.textContent === '儲存') as HTMLButtonElement;
    act(() => { save.click(); });
    expect(useAppStore.getState().conversations.find((item) => item.id === 'yesterday-1')?.customTitle).toBe('改過的標題');

    openItemMenu(el, '改過的標題');
    const del = Array.from(document.querySelectorAll('.conv-ctx-item')).find((node) => node.textContent?.includes('刪除')) as HTMLButtonElement;
    act(() => { del.click(); });
    expect(document.getElementById('conversation-delete-title')?.textContent).toContain('刪除');
    const confirm = Array.from(document.querySelectorAll('.conversation-action-dialog button')).find((node) => node.classList.contains('is-danger')) as HTMLButtonElement;
    act(() => { confirm.click(); });
    const deleted = useAppStore.getState().conversations.find((item) => item.id === 'yesterday-1');
    expect(!deleted || Boolean(deleted.deletedAt)).toBe(true);
  });

  it('no longer carries a moments entry in the mobile history drawer', () => {
    const el = renderShell('/chat', true);
    expect(el.querySelector('[data-testid="chat-history-moments"]')).toBeNull();
    expect(el.querySelector('[data-testid="chat-history-sidebar"]')?.textContent).toContain('新對話');
    expect(el.querySelector('.chat-history-collapse')).not.toBeNull();
    expect(el.querySelector('[data-testid="chat-history-moments-entry"]')).toBeNull();
    expect(el.querySelector('[data-testid="chat-icon-rail"]')).toBeNull();
  });

  it('traps focus in the mobile history drawer and restores it on Escape', async () => {
    const el = renderShell('/chat', true);
    await flushFrames();
    const sidebar = el.querySelector('[data-testid="chat-history-sidebar"]') as HTMLElement;
    expect(el.querySelector('.chat-workspace')?.classList.contains('is-drawer-open')).toBe(true);
    const first = sidebar.querySelector<HTMLElement>('button, a[href]');
    expect(document.activeElement === first || sidebar.contains(document.activeElement)).toBe(true);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    expect(sidebar.contains(document.activeElement)).toBe(true);
    const menu = el.querySelector('[data-testid="chat-history-menu"]') as HTMLButtonElement;
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(el.querySelector('.chat-workspace')?.classList.contains('is-drawer-open')).toBe(false);
    expect(menu.isConnected).toBe(true);
  });

  it('hides untitled empty drafts from history without deleting them', () => {
    useAppStore.setState({
      conversations: [
        ...useAppStore.getState().conversations,
        makeConversation({ id: 'empty-draft', title: '新對話', lastMessageAt: NOW, messages: [], autoTitle: true }),
        makeConversation({ id: 'named-empty', title: '新對話', customTitle: '我改的標題', lastMessageAt: NOW, messages: [] }),
        makeConversation({ id: 'character-empty', title: '月潮', lastMessageAt: NOW, messages: [] }),
      ],
    });
    const el = renderShell('/chat');
    const sidebar = el.querySelector('[data-testid="chat-history-sidebar"]') as HTMLElement;
    const titles = Array.from(sidebar.querySelectorAll('.conv-card-title')).map((node) => node.textContent);
    expect(titles).not.toContain('新對話');
    expect(titles).toContain('我改的標題');
    expect(titles).toContain('月潮');
    expect(useAppStore.getState().conversations.some((item) => item.id === 'empty-draft' && !item.deletedAt)).toBe(true);
  });

  it('nests project chats, shows 顯示更多 after three, and uses a muted 建立專案 row', () => {
    const projectId = 'proj-kyoto';
    const extras = [1, 2, 3, 4].map((index) => makeConversation({
      id: `p-${index}`,
      title: `京都筆記 ${index}`,
      lastMessageAt: NOW - index * 1000,
      projectId,
    }));
    useAppStore.setState({
      chatProjects: [{ id: projectId, name: '京都行程', createdAt: NOW, updatedAt: NOW }],
      conversations: [...useAppStore.getState().conversations, ...extras],
    });
    const el = renderShell('/chat');
    const sidebar = el.querySelector('[data-testid="chat-history-sidebar"]') as HTMLElement;
    expect(el.querySelector('[data-testid="chat-history-create-project"]')?.textContent).toBe('建立專案');
    expect(el.querySelector('.chat-history-projects .chat-project-create')).toBeNull();
    expect(el.querySelector('[data-testid="chat-history-project"]')?.classList.contains('chat-history-project')).toBe(true);
    expect(sidebar.textContent).toContain('京都行程');
    const titles = Array.from(sidebar.querySelectorAll('.conv-card-title')).map((node) => node.textContent);
    expect(titles).toContain('京都筆記 1');
    expect(titles).toContain('京都筆記 3');
    expect(titles).not.toContain('京都筆記 4');
    expect(el.querySelector('[data-testid="chat-history-group-today"]')?.textContent).not.toContain('京都筆記 1');
    act(() => { (el.querySelector('[data-testid="chat-history-show-more"]') as HTMLButtonElement).click(); });
    const after = Array.from(sidebar.querySelectorAll('.conv-card-title')).map((node) => node.textContent);
    expect(after).toContain('京都筆記 4');
  });

  it('filters history by 私人, 群組 and 未讀 without writing conversation data', () => {
    useAppStore.setState({
      conversations: useAppStore.getState().conversations.map((item) => item.id === 'today-1' ? { ...item, unread: 2 } : item),
      chatProjects: [
        { id: 'proj-empty', name: '空專案', createdAt: NOW, updatedAt: NOW },
        { id: 'proj-direct', name: '私人專案', createdAt: NOW, updatedAt: NOW },
      ],
    });
    useAppStore.setState({
      conversations: [
        ...useAppStore.getState().conversations,
        makeConversation({ id: 'proj-chat-1', title: '專案私人對話', lastMessageAt: NOW, projectId: 'proj-direct' }),
      ],
    });
    useReplyActionsStore.setState({
      bookmarks: [
        { id: 'bm-today', conversationId: 'today-1', messageId: 'm-today-1', title: '今日行程收藏', text: '行程摘要', savedAt: NOW },
        { id: 'bm-group', conversationId: 'group-1', messageId: 'm-group-1', title: '家庭群收藏', text: '群組摘要', savedAt: NOW },
        { id: 'bm-yesterday', conversationId: 'yesterday-1', messageId: 'm-yesterday-1', title: '昨日筆記收藏', text: '筆記摘要', savedAt: NOW },
      ],
    });
    const before = useAppStore.getState().conversations.map((item) => ({ id: item.id, unread: item.unread, kind: item.kind, projectId: item.projectId }));
    const el = renderShell('/chat');
    const sidebar = el.querySelector('[data-testid="chat-history-sidebar"]') as HTMLElement;
    expect(sidebar.textContent).toContain('空專案');
    expect(el.querySelector('[data-testid="chat-history-project-empty"]')?.textContent).toBe('尚無聊天');
    expect(Array.from(el.querySelectorAll('[data-testid="chat-history-bookmark"]')).map((node) => node.textContent)).toEqual(['今日行程收藏', '家庭群收藏', '昨日筆記收藏']);

    act(() => { (el.querySelector('[data-testid="chat-history-filter"]') as HTMLButtonElement).click(); });
    act(() => { (el.querySelector('[data-testid="chat-history-filter-group"]') as HTMLButtonElement).click(); });
    const groupTitles = Array.from(el.querySelectorAll('[data-testid="chat-history-sidebar"] .conv-card-title')).map((node) => node.textContent);
    expect(groupTitles).toEqual(['家庭群']);
    expect(sidebar.textContent).not.toContain('空專案');
    expect(sidebar.textContent).not.toContain('私人專案');
    expect(el.querySelector('[data-testid="chat-history-project-empty"]')).toBeNull();
    expect(Array.from(el.querySelectorAll('[data-testid="chat-history-bookmark"]')).map((node) => node.textContent)).toEqual(['家庭群收藏']);

    act(() => { (el.querySelector('[data-testid="chat-history-filter"]') as HTMLButtonElement).click(); });
    act(() => { (el.querySelector('[data-testid="chat-history-filter-unread"]') as HTMLButtonElement).click(); });
    const unreadTitles = Array.from(el.querySelectorAll('[data-testid="chat-history-sidebar"] .conv-card-title')).map((node) => node.textContent);
    expect(unreadTitles).toEqual(['今日行程']);
    expect(sidebar.textContent).not.toContain('空專案');
    expect(sidebar.textContent).not.toContain('私人專案');
    expect(el.querySelector('[data-testid="chat-history-unread-dot"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="chat-history-unread-dot"]')?.textContent).toBe('');
    expect(Array.from(el.querySelectorAll('[data-testid="chat-history-bookmark"]')).map((node) => node.textContent)).toEqual(['今日行程收藏']);

    act(() => { (el.querySelector('[data-testid="chat-history-filter"]') as HTMLButtonElement).click(); });
    act(() => { (el.querySelector('[data-testid="chat-history-filter-direct"]') as HTMLButtonElement).click(); });
    expect(Array.from(el.querySelectorAll('[data-testid="chat-history-bookmark"]')).map((node) => node.textContent)).toEqual(['今日行程收藏', '昨日筆記收藏']);
    expect(sidebar.textContent).toContain('私人專案');
    expect(sidebar.textContent).not.toContain('空專案');

    const after = useAppStore.getState().conversations.map((item) => ({ id: item.id, unread: item.unread, kind: item.kind, projectId: item.projectId }));
    expect(after).toEqual(before);
  });

  it('clears the unread dot after opening a conversation', () => {
    useAppStore.setState({
      conversations: useAppStore.getState().conversations.map((item) => item.id === 'today-1' ? { ...item, unread: 4 } : item),
    });
    const el = renderShell('/chat');
    expect(el.querySelector('[data-testid="chat-history-unread-dot"]')).not.toBeNull();
    const item = Array.from(el.querySelectorAll('.conv-card')).find((node) => node.textContent?.includes('今日行程')) as HTMLElement;
    act(() => { item.click(); });
    expect(useAppStore.getState().conversations.find((item) => item.id === 'today-1')?.unread || 0).toBe(0);
    expect(el.querySelector('[data-testid="chat-history-unread-dot"]')).toBeNull();
  });

  it('treats a 430px #app as a mobile drawer even when the viewport is desktop-wide', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    const el = renderShell('/chat', false, 430);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    await flushFrames();
    const workspace = el.querySelector('.chat-workspace');
    expect(workspace?.classList.contains('is-mobile')).toBe(true);
    expect(workspace?.classList.contains('is-drawer-open')).toBe(true);
    expect(el.querySelector('[data-testid="chat-icon-rail"]')).toBeNull();
  });

  it('uses an in-flow sidebar when #app is at the widened desktop width', async () => {
    const el = renderShell('/chat', false, 1280);
    await flushFrames();
    const workspace = el.querySelector('.chat-workspace');
    expect(workspace?.classList.contains('is-mobile')).toBe(false);
    expect(workspace?.classList.contains('is-drawer-open')).toBe(false);
    expect(el.querySelector('[data-testid="chat-icon-rail"]')).toBeNull();
    expect(el.querySelector('[data-testid="chat-history-moments-entry"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="chat-history-new"]')?.textContent).toContain('新對話');
  });
});

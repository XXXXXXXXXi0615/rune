// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { ChatHistorySidebar } from '@/components/chat/ChatHistorySidebar';
import { ChatShell, useChatShell } from '@/components/chat/ChatShell';
import { ChatWorkspace } from '@/pages/Chat/ChatWorkspace';
import { useAppStore } from '@/store/useAppStore';
import type { Conversation } from '@/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let conversationsSnapshot: Conversation[] = [];
let activeSnapshot: string | null;
const realMatchMedia = window.matchMedia;

function mount(node: ReactNode) {
  host = document.createElement('div');
  host.id = 'app';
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

function mockMobile(isMobile: boolean) {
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

function renderShell(entry = '/chat', isMobile = false) {
  mockMobile(isMobile);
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
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  seedHistory();
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  window.matchMedia = realMatchMedia;
  vi.useRealTimers();
  useAppStore.setState({ conversations: conversationsSnapshot, activeConversationId: activeSnapshot });
});

describe('Chat history layout', () => {
  it('renders date groups, a group badge, and an icon-only moments entry', () => {
    const el = renderShell('/chat');
    expect(el.querySelector('[data-testid="chat-history-moments"]')?.getAttribute('aria-label')).toBe('朋友圈');
    expect(el.querySelector('[data-testid="chat-history-moments"]')?.textContent?.trim()).toBe('');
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
    const time = item.querySelector('.conv-card-time');
    const titleRow = item.querySelector('.conv-card-top');
    expect(titleRow?.contains(time)).toBe(true);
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

  it('routes the moments icon to /chat/moments', () => {
    const el = renderShell('/chat');
    act(() => { (el.querySelector('[data-testid="chat-history-moments"]') as HTMLAnchorElement).click(); });
    expect(el.querySelector('[data-testid="moments-page"]')).not.toBeNull();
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
});

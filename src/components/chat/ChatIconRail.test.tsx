// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ChatHistorySidebar } from '@/components/chat/ChatHistorySidebar';
import { ChatShell, useChatShell } from '@/components/chat/ChatShell';
import { ChatWorkspace } from '@/pages/Chat/ChatWorkspace';
import { useAppStore } from '@/store/useAppStore';
import { useRuneUtilityStore } from '@/store/useRuneUtilityStore';
import type { Conversation } from '@/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
const realMatchMedia = window.matchMedia;
const realInnerWidth = window.innerWidth;
let shellWidth = 1280;
const NOW = Date.parse('2026-12-04T12:00:00+08:00');

function applyShellWidth(node: HTMLElement, width: number) {
  Object.defineProperty(node, 'clientWidth', { configurable: true, get: () => width });
  node.getBoundingClientRect = () => ({
    width, height: 800, top: 0, left: 0, right: width, bottom: 800, x: 0, y: 0, toJSON() { return {}; },
  });
}

function mockMobile(isMobile: boolean, appWidth?: number) {
  shellWidth = appWidth ?? (isMobile ? 390 : 1280);
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: shellWidth >= 768 ? 1440 : 390 });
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
  useEffect(() => {
    if (shell.isMobile) shell.openDrawer();
  }, [shell]);
  return createElement(ChatWorkspace, {
    collapsed: shell.collapsed,
    drawerOpen: shell.drawerOpen,
    onCloseDrawer: shell.closeDrawer,
    sidebar: createElement(ChatHistorySidebar),
    header: createElement('div', { 'data-testid': 'thread-header' }, '標題'),
    composer: null,
    children: createElement('div', { 'data-testid': 'chat-canvas' }, '畫布'),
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

function renderShell(entry: string, isMobile = false, appWidth?: number) {
  mockMobile(isMobile, appWidth);
  return mount(
    createElement(MemoryRouter, { initialEntries: [entry] },
      createElement(Routes, null,
        createElement(Route, { path: '/chat', element: createElement(ChatShell) },
          createElement(Route, { element: createElement(ShellLayout) },
            createElement(Route, { index: true, element: createElement('div') }),
            createElement(Route, { path: 'moments', element: createElement('div', { 'data-testid': 'moments-page' }) }),
            createElement(Route, { path: ':conversationId', element: createElement('div', { 'data-testid': 'open-conversation' }) }),
          ),
        ),
        createElement(Route, { path: '/settings', element: createElement('div', { 'data-testid': 'settings-page' }, '設定') }),
      ),
    ),
  );
}

async function flushFrames() {
  await act(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

beforeEach(() => {
  const conversation = {
    id: 'today-1',
    title: '今日行程',
    lastMessageAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    autoTitle: true,
    kind: 'direct',
    type: 'direct',
    messages: [{ id: 'm1', sender: 'me', type: 'text', content: '你好', time: new Date(NOW).toISOString(), status: 'sent' }],
  } as Conversation;
  useAppStore.setState({
    conversations: [conversation],
    activeConversationId: undefined,
    chatProjects: [{ id: 'proj-1', name: '京都專案', createdAt: NOW, updatedAt: NOW }],
  });
  useRuneUtilityStore.getState().resetSession();
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  window.matchMedia = realMatchMedia;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: realInnerWidth });
  shellWidth = 1280;
});

describe('Chat icon rail', () => {
  it('renders on a widened #app and stays hidden in the 430px frame', async () => {
    const wide = renderShell('/chat', false, 1280);
    await flushFrames();
    expect(wide.querySelector('[data-testid="chat-icon-rail"]')).not.toBeNull();
    expect(wide.querySelector('[data-testid="chat-history-new"]')?.textContent).toContain('新對話');
    act(() => root?.unmount());
    wide.remove();
    root = null;
    host = null;
    const narrow = renderShell('/chat', false, 430);
    await flushFrames();
    expect(narrow.querySelector('[data-testid="chat-icon-rail"]')).toBeNull();
    expect(narrow.querySelector('[data-testid="chat-history-new"]')?.textContent).toContain('新對話');
  });

  it('marks 朋友圈 active on /chat/moments and keeps the sidebar visible', async () => {
    const el = renderShell('/chat/moments', false, 1280);
    await flushFrames();
    expect(el.querySelector('[data-testid="chat-icon-rail-moments"]')?.getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('[data-testid="chat-history-sidebar"]')).not.toBeNull();
    expect(el.querySelector('.chat-workspace')?.classList.contains('is-mobile')).toBe(false);
  });

  it('sends 設定 to /settings and opens the Rune launcher from the avatar', async () => {
    const el = renderShell('/chat', false, 1280);
    await flushFrames();
    const settings = el.querySelector('[data-testid="chat-icon-rail-settings"]') as HTMLAnchorElement;
    expect(settings.getAttribute('href')).toBe('/settings');
    act(() => { (el.querySelector('[data-testid="chat-icon-rail-launcher"]') as HTMLButtonElement).click(); });
    expect(useRuneUtilityStore.getState().open).toBe(true);
  });

  it('expands a collapsed sidebar and focuses search from the rail', async () => {
    const el = renderShell('/chat', false, 1280);
    await flushFrames();
    act(() => { (el.querySelector('.chat-history-collapse') as HTMLButtonElement).click(); });
    expect(el.querySelector('.chat-workspace')?.classList.contains('is-collapsed')).toBe(true);
    act(() => { (el.querySelector('[data-testid="chat-icon-rail-search"]') as HTMLButtonElement).click(); });
    expect(el.querySelector('.chat-workspace')?.classList.contains('is-collapsed')).toBe(false);
    expect(el.querySelector('[data-testid="chat-history-search"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="chat-icon-rail-search"]')?.classList.contains('is-active')).toBe(true);
  });

  it('moves focus with the arrow keys', async () => {
    const el = renderShell('/chat', false, 1280);
    await flushFrames();
    const first = el.querySelector('[data-testid="chat-icon-rail-new"]') as HTMLButtonElement;
    first.focus();
    act(() => {
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect((document.activeElement as HTMLElement)?.getAttribute('data-testid')).toBe('chat-icon-rail-moments');
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ChatShell } from '@/components/chat/ChatShell';
import { ChatMomentsPage } from '@/pages/ChatMomentsPage';
import { useMomentsStore } from '@/features/moments/store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount() {
  host = document.createElement('div');
  host.id = 'app';
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      createElement(MemoryRouter, { initialEntries: ['/chat/moments'] },
        createElement(Routes, null,
          createElement(Route, { path: '/chat', element: createElement(ChatShell) },
            createElement(Route, { path: 'moments', element: createElement(ChatMomentsPage) }),
          ),
        ),
      ),
    );
  });
  return host;
}

const realMatchMedia = window.matchMedia;

function mockMobile(isMobile = true) {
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

describe('ChatMomentsPage', () => {
  beforeEach(() => {
    mockMobile(true);
    useMomentsStore.setState({ posts: [], comments: [], hydrated: true, loading: false, error: undefined });
  });

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    window.matchMedia = realMatchMedia;
    useMomentsStore.setState({ posts: [], comments: [], hydrated: false, loading: false, error: undefined });
  });

  it('renders a scrollable landing page instead of the chat message canvas', () => {
    const el = mount();
    expect(el.querySelector('[data-testid="chat-moments-page"]')).not.toBeNull();
    expect(el.querySelector('.cw-message-canvas')).toBeNull();
    expect(el.querySelector('.cw-pill-header')).toBeNull();
    expect(el.querySelector('.chat-moments-scroll')).not.toBeNull();
    expect(el.querySelector('.moments-cover, [class*="moments-cover"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="moments-feed"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="moments-profile"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Rune · 朋友圈');
    expect(el.querySelector('.cover-memo-empty')).toBeNull();
  });
});

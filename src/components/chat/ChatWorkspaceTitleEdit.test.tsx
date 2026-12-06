// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ChatWorkspaceHeader } from '@/pages/Chat/ChatWorkspace';
import { useAppStore } from '@/store/useAppStore';
import type { Conversation } from '@/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let before: ReturnType<typeof useAppStore.getState>['conversations'] = [];

function makeConversation(id: string, title: string, extra: Partial<Conversation> = {}): Conversation {
  return {
    id,
    title,
    messages: [{ id: `${id}-m1`, sender: 'me', type: 'text', content: '你好', time: new Date().toISOString(), status: 'sent' }],
    createdAt: Date.now(),
    lastMessageAt: Date.now(),
    ...extra,
  } as Conversation;
}

function mountHeader(conversation: Conversation | undefined, props: Record<string, unknown> = {}) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(createElement(MemoryRouter, { initialEntries: ['/chat'] },
      createElement(ChatWorkspaceHeader, {
        title: '聊天',
        modelStatus: 'ready',
        aiState: 'idle',
        drawerOpen: false,
        sidebarCollapsed: false,
        onToggleSidebar: () => {},
        onNewChat: () => {},
        onModel: () => {},
        showHeaderNewChat: true,
        conversation,
        ...props,
      } as never),
    ));
  });
  return host;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function key(input: HTMLElement, k: string) {
  act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
}

function titleOf(id: string) {
  const c = useAppStore.getState().conversations.find((item) => item.id === id)!;
  return c.customTitle ?? c.title;
}

beforeEach(() => {
  window.matchMedia = window.matchMedia || ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) as unknown as MediaQueryList);
  before = useAppStore.getState().conversations;
  useAppStore.setState({ conversations: [makeConversation('c1', '月光筆記'), makeConversation('c-empty', '')] });
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  useAppStore.setState({ conversations: before });
  vi.restoreAllMocks();
});

const conv = () => useAppStore.getState().conversations.find((c) => c.id === 'c1')!;

describe('ChatWorkspaceHeader inline title', () => {
  it('shows the title as a button that no longer opens a details panel', () => {
    const h = mountHeader(conv());
    const button = h.querySelector('[data-testid="chat-title-button"]') as HTMLButtonElement;
    expect(button.textContent).toBe('月光筆記');
    expect(button.getAttribute('aria-label')).toBe('編輯對話標題：月光筆記');
    act(() => { button.click(); });
    expect(h.textContent).not.toContain('Conversation Details');
    expect(document.querySelector('.cw-header-info')).toBeNull();
    expect(h.querySelector('[role="dialog"]')).toBeNull();
  });

  it('click turns the button into a labelled input holding the current title, capped at 40', () => {
    const h = mountHeader(conv());
    act(() => { (h.querySelector('[data-testid="chat-title-button"]') as HTMLButtonElement).click(); });
    const input = h.querySelector('[data-testid="chat-title-input"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.value).toBe('月光筆記');
    expect(input.getAttribute('aria-label')).toBe('對話標題');
    expect(input.maxLength).toBe(40);
    expect(h.querySelector('[data-testid="chat-title-button"]')).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('Enter saves the trimmed title through renameConversation', () => {
    const h = mountHeader(conv());
    act(() => { (h.querySelector('[data-testid="chat-title-button"]') as HTMLButtonElement).click(); });
    const input = h.querySelector('[data-testid="chat-title-input"]') as HTMLInputElement;
    setInputValue(input, '  潮汐日記  ');
    key(input, 'Enter');
    expect(titleOf('c1')).toBe('潮汐日記');
    expect(conv().autoTitle).toBe(false);
    expect(h.querySelector('[data-testid="chat-title-input"]')).toBeNull();
  });

  it('blur also saves', () => {
    const h = mountHeader(conv());
    act(() => { (h.querySelector('[data-testid="chat-title-button"]') as HTMLButtonElement).click(); });
    const input = h.querySelector('[data-testid="chat-title-input"]') as HTMLInputElement;
    setInputValue(input, '失焦存檔');
    act(() => { input.blur(); });
    expect(titleOf('c1')).toBe('失焦存檔');
    expect(h.querySelector('[data-testid="chat-title-input"]')).toBeNull();
  });

  it('Escape cancels without writing, and the blur it causes does not save', () => {
    const rename = vi.spyOn(useAppStore.getState(), 'renameConversation');
    const h = mountHeader(conv());
    act(() => { (h.querySelector('[data-testid="chat-title-button"]') as HTMLButtonElement).click(); });
    const input = h.querySelector('[data-testid="chat-title-input"]') as HTMLInputElement;
    setInputValue(input, '不要存');
    key(input, 'Escape');
    act(() => { input.blur(); });
    expect(titleOf('c1')).toBe('月光筆記');
    expect(rename).not.toHaveBeenCalled();
    expect(h.querySelector('[data-testid="chat-title-button"]')?.textContent).toBe('月光筆記');
  });

  it('empty or whitespace-only input reverts, and an unchanged title writes nothing', () => {
    const h = mountHeader(conv());
    act(() => { (h.querySelector('[data-testid="chat-title-button"]') as HTMLButtonElement).click(); });
    let input = h.querySelector('[data-testid="chat-title-input"]') as HTMLInputElement;
    setInputValue(input, '   ');
    key(input, 'Enter');
    expect(titleOf('c1')).toBe('月光筆記');
    expect(conv().customTitle).toBeUndefined();
    act(() => { (h.querySelector('[data-testid="chat-title-button"]') as HTMLButtonElement).click(); });
    input = h.querySelector('[data-testid="chat-title-input"]') as HTMLInputElement;
    key(input, 'Enter');
    expect(conv().customTitle).toBeUndefined();
  });

  it('is not editable before a conversation exists (new chat home), and shows no button', () => {
    const h = mountHeader(undefined);
    const title = h.querySelector('[data-testid="chat-title-static"]') as HTMLElement;
    expect(title.textContent).toBe('聊天');
    expect(title.tagName).toBe('SPAN');
    expect(h.querySelector('[data-testid="chat-title-button"]')).toBeNull();
    act(() => { title.click(); });
    expect(h.querySelector('[data-testid="chat-title-input"]')).toBeNull();
    expect(h.textContent).toContain('寫下第一則訊息就會開始紀錄');
  });

  it('moves the details into the ⋯ menu as a read-only line', () => {
    const h = mountHeader(conv());
    const more = h.querySelector('button[aria-label="更多對話操作"]') as HTMLButtonElement;
    act(() => { more.click(); });
    const meta = h.querySelector('[data-testid="chat-menu-meta"]') as HTMLElement;
    expect(meta.textContent).toMatch(/^1 則訊息 · .+ × .+$/);
    expect(meta.closest('[role="menu"]')).not.toBeNull();
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ChatModelPicker } from './ChatModelPicker';
import { AssistantReply } from './AssistantReply';
import { ChatSectionTabs } from './moments/ChatSectionTabs';
import { MemoryRouter } from 'react-router-dom';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => { root!.render(node); });
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const models = [
  { id: 'p1', name: 'gpt-4.1', provider: 'OpenAI' },
  { id: 'p2', name: 'claude-sonnet', provider: 'Anthropic' },
];

describe('ChatModelPicker', () => {
  it('shows 未連結 and opens settings instead of a list when unconfigured', () => {
    let opened = 0;
    const node = createElement(ChatModelPicker, {
      models: [],
      unconfigured: true,
      onUnconfiguredClick: () => { opened += 1; },
    });
    const el = mount(node);
    const pill = el.querySelector('[data-testid="composer-model-trigger"]') as HTMLButtonElement;
    expect(pill.textContent).toContain('未連結');
    act(() => { pill.click(); });
    expect(opened).toBe(1);
    expect(el.querySelector('[data-testid="composer-model-panel"]')).toBeNull();
  });

  it('opens a keyboard-navigable list when models are configured', () => {
    let selected = '';
    const el = mount(createElement(ChatModelPicker, {
      models,
      value: 'p1',
      onChange: (id: string) => { selected = id; },
    }));
    const pill = el.querySelector('[data-testid="composer-model-trigger"]') as HTMLButtonElement;
    expect(pill.textContent).toContain('gpt-4.1');
    act(() => { pill.click(); });
    const panel = el.querySelector('[data-testid="composer-model-panel"]');
    expect(panel).not.toBeNull();
    act(() => {
      panel!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    act(() => {
      panel!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(selected).toBe('p2');
  });
});

describe('AssistantReply', () => {
  it('shows the used-time status and action row on a finished reply', () => {
    let copied = 0;
    let regenerated = 0;
    const el = mount(createElement(AssistantReply, {
      text: '第一項與 `code`',
      status: 'done',
      startedAt: 1_000,
      finishedAt: 6_000,
      onCopy: () => { copied += 1; },
      onRegenerate: () => { regenerated += 1; },
    }));
    expect(el.textContent).toContain('已用 5 秒');
    expect(el.querySelector('[data-testid="assistant-copy"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="assistant-like"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="assistant-save"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="assistant-regenerate"]')).toBeNull();
    act(() => { (el.querySelector('[data-testid="assistant-more"]') as HTMLButtonElement).click(); });
    act(() => { (el.querySelector('[data-testid="assistant-regenerate"]') as HTMLButtonElement).click(); });
    expect(regenerated).toBe(1);
    act(() => { (el.querySelector('[data-testid="assistant-copy"]') as HTMLButtonElement).click(); });
    expect(copied).toBe(1);
  });

  it('hides the action bar while streaming', () => {
    const el = mount(createElement(AssistantReply, {
      text: '進行中',
      status: 'streaming',
      startedAt: 1_000,
    }));
    expect(el.querySelector('.assistant-reply-actions')).toBeNull();
  });
});

describe('ChatSectionTabs', () => {
  it('does not render the 建立群聊 entry', () => {
    const el = mount(createElement(MemoryRouter, { initialEntries: ['/chat'] }, createElement(ChatSectionTabs)));
    expect(el.textContent).toContain('訊息');
    expect(el.textContent).toContain('朋友圈');
    expect(el.textContent).not.toContain('建立群聊');
    expect(el.querySelectorAll('button,a')).not.toHaveLength(0);
  });
});

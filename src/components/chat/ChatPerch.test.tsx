// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { ChatPerch } from './ChatPerch';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(node: ReactNode) {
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

describe('ChatPerch', () => {
  it('hides the perch when the image fails to load', () => {
    const el = mount(createElement(ChatPerch, { state: 'idle' }));
    const img = el.querySelector('img.chat-perch__image') as HTMLImageElement;
    expect(img).not.toBeNull();
    act(() => { img.dispatchEvent(new Event('error')); });
    expect(el.querySelector('[data-testid="chat-perch"]')).toBeNull();
    expect(el.querySelector('img')).toBeNull();
  });
});

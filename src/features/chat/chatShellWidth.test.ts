// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { isChatShellNarrow, readChatShellWidth } from '@/features/chat/chatShellWidth';

const realInnerWidth = window.innerWidth;

afterEach(() => {
  document.getElementById('app')?.remove();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: realInnerWidth });
});

describe('chatShellWidth', () => {
  it('uses the #app width when it is measurable, not the viewport', () => {
    const app = document.createElement('div');
    app.id = 'app';
    Object.defineProperty(app, 'clientWidth', { configurable: true, value: 430 });
    app.getBoundingClientRect = () => ({
      width: 430, height: 800, top: 0, left: 0, right: 430, bottom: 800, x: 0, y: 0, toJSON() { return {}; },
    });
    document.body.appendChild(app);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    expect(readChatShellWidth()).toBe(430);
    expect(isChatShellNarrow()).toBe(true);
  });

  it('falls back to the viewport when #app has no width', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    expect(readChatShellWidth()).toBe(1280);
    expect(isChatShellNarrow()).toBe(false);
  });

  it('treats a widened #app as desktop even if a caller also has a desktop viewport', () => {
    const app = document.createElement('div');
    app.id = 'app';
    app.className = 'app--chat-wide';
    Object.defineProperty(app, 'clientWidth', { configurable: true, value: 1280 });
    app.getBoundingClientRect = () => ({
      width: 1280, height: 800, top: 0, left: 0, right: 1280, bottom: 800, x: 0, y: 0, toJSON() { return {}; },
    });
    document.body.appendChild(app);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
    expect(readChatShellWidth()).toBe(1280);
    expect(isChatShellNarrow()).toBe(false);
  });
});

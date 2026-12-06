// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesktopDialogHost } from '@/components/layout/DesktopDialogHost';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
function render(element: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root?.render(element));
  return { unmount: () => act(() => root?.unmount()) };
}

function mountBackdrop(className: string, onClick: () => void) {
  const backdrop = document.createElement('div');
  backdrop.className = className;
  backdrop.addEventListener('click', onClick);
  document.body.appendChild(backdrop);
  return backdrop;
}

async function pressEscape(init: KeyboardEventInit = {}) {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init }));
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('DesktopDialogHost', () => {
  it('Escape acts like a backdrop tap on the open registered sheet', async () => {
    const onClick = vi.fn();
    mountBackdrop('quick-sheet-overlay', onClick);
    render(createElement(DesktopDialogHost));
    await pressEscape();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('only dismisses the topmost sheet', async () => {
    const lower = vi.fn();
    const upper = vi.fn();
    mountBackdrop('quick-sheet-overlay', lower);
    mountBackdrop('confirm-sheet-overlay', upper);
    render(createElement(DesktopDialogHost));
    await pressEscape();
    expect(upper).toHaveBeenCalledTimes(1);
    expect(lower).not.toHaveBeenCalled();
  });

  it('does nothing when the sheet already closed itself on Escape', async () => {
    const onClick = vi.fn();
    const backdrop = mountBackdrop('quick-sheet-overlay', onClick);
    const remove = () => backdrop.remove();
    window.addEventListener('keydown', remove, { once: true });
    render(createElement(DesktopDialogHost));
    await pressEscape();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('ignores handled events, other keys, and unregistered or inactive overlays', async () => {
    const registered = vi.fn();
    mountBackdrop('quick-sheet-overlay', registered);
    const unregistered = vi.fn();
    mountBackdrop('some-unregistered-overlay', unregistered);
    render(createElement(DesktopDialogHost));
    await act(async () => {
      const handled = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      handled.preventDefault();
      window.dispatchEvent(handled);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(registered).not.toHaveBeenCalled();
    document.body.innerHTML = '';
    const inactive = vi.fn();
    mountBackdrop('drawer-backdrop', inactive); // drawer is only a dialog while .active
    await pressEscape();
    expect(inactive).not.toHaveBeenCalled();
    expect(unregistered).not.toHaveBeenCalled();
  });

  it('stops listening when unmounted', async () => {
    const onClick = vi.fn();
    mountBackdrop('quick-sheet-overlay', onClick);
    const view = render(createElement(DesktopDialogHost));
    view.unmount();
    await pressEscape();
    expect(onClick).not.toHaveBeenCalled();
  });
});

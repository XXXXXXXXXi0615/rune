import { act, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MobileShellOverlay } from './MobileShellOverlay';

let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<Shell>{null}</Shell>));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

function Shell({ children }: { children: ReactNode }) {
  return <div id="app"><div className="app-workspace"><button id="outside">Background</button></div>{children}</div>;
}
async function click(selector: string) {
  const element = document.querySelector(selector);
  if (!(element instanceof HTMLElement)) throw new Error(`Missing ${selector}`);
  await act(async () => element.click());
}
describe('MobileShellOverlay opt-in focus management blast radius', () => {
  it('default fullscreen consumers retain their own focus and backdrop policy', async () => {
    const close = vi.fn();
    await act(async () => root.render(<Shell>{null}</Shell>));
    const outside = document.getElementById('outside'); outside?.focus();
    await act(async () => root.render(<Shell><MobileShellOverlay onClose={close} dismissOnBackdrop={false}><button id="inside">Own controls</button></MobileShellOverlay></Shell>));
    expect(document.activeElement).toBe(outside);
    const layer = document.querySelector('.mobile-shell-overlay--fullscreen');
    expect(layer?.hasAttribute('tabindex')).toBe(false);
    expect(document.querySelector('.app-workspace')?.hasAttribute('inert')).toBe(true);
    await act(async () => layer?.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(close).not.toHaveBeenCalled();
    await act(async () => root.render(<Shell>{null}</Shell>));
    expect(document.querySelector('.app-workspace')?.hasAttribute('aria-hidden')).toBe(false);
  });
  it('managed focus skips disabled/hidden/negative tabindex controls and restores the opener', async () => {
    function Content() {
      const [open, setOpen] = useState(false);
      return <><button id="opener" onClick={() => setOpen(true)}>Open</button>{open && <MobileShellOverlay manageFocus onClose={() => setOpen(false)} variant="dialog"><section role="dialog" aria-modal="true"><button hidden>Hidden</button><button disabled>Disabled</button><button tabIndex={-1}>Not tabbable</button><button id="initial" onClick={() => setOpen(false)}>Close</button><button id="last">Last</button></section></MobileShellOverlay>}</>;
    }
    await act(async () => root.render(<Shell><Content /></Shell>));
    const opener = document.getElementById('opener'); opener?.focus(); await click('#opener');
    expect(document.activeElement).toBe(document.getElementById('initial'));
    await click('#initial'); expect(document.activeElement).toBe(opener);
  });
  it('returns to the workspace when a completed-session opener has disappeared', async () => {
    function Content() {
      const [open, setOpen] = useState(false); const [showOpener, setShowOpener] = useState(true);
      return <>{showOpener && <button id="opener" onClick={() => setOpen(true)}>Open</button>}{open &&
        <MobileShellOverlay manageFocus onClose={() => setOpen(false)}><button id="finish-close" onClick={() => { setShowOpener(false); setOpen(false); }}>Close after opener removal</button></MobileShellOverlay>}</>;
    }
    await act(async () => root.render(<Shell><Content /></Shell>));
    document.getElementById('opener')?.focus(); await click('#opener'); await click('#finish-close');
    expect(document.getElementById('opener')).toBeNull();
    expect(document.activeElement).toBe(document.getElementById('outside'));
  });
  it('does not intercept autofocus owned by a competing default overlay consumer', async () => {
    function Content() {
      const [first, setFirst] = useState(true); const [second, setSecond] = useState(false);
      return <>{first && <MobileShellOverlay manageFocus onClose={() => setFirst(false)}><button id="open-default" onClick={() => setSecond(true)}>Open other consumer</button></MobileShellOverlay>}
        {second && <MobileShellOverlay onClose={() => setSecond(false)}><button id="default-autofocus" autoFocus>Other consumer autofocus</button></MobileShellOverlay>}</>;
    }
    await act(async () => root.render(<Shell>{null}</Shell>));
    await act(async () => root.render(<Shell><Content /></Shell>)); await click('#open-default');
    expect(document.querySelectorAll('.mobile-shell-overlay')).toHaveLength(1);
    expect(document.activeElement).toBe(document.getElementById('default-autofocus'));
    expect(document.querySelector('.app-workspace')?.hasAttribute('inert')).toBe(true);
  });
  it('competing managed overlays do not clear the newer inert owner or steal its focus', async () => {
    function Content() {
      const [first, setFirst] = useState(true); const [second, setSecond] = useState(false);
      return <>{first && <MobileShellOverlay manageFocus onClose={() => setFirst(false)}><button id="open-second" onClick={() => setSecond(true)}>Second</button></MobileShellOverlay>}
        {second && <MobileShellOverlay manageFocus onClose={() => setSecond(false)}><button id="second-initial">New owner</button></MobileShellOverlay>}</>;
    }
    await act(async () => root.render(<Shell>{null}</Shell>));
    await act(async () => root.render(<Shell><Content /></Shell>)); await click('#open-second');
    expect(document.querySelectorAll('.mobile-shell-overlay')).toHaveLength(1);
    expect(document.activeElement).toBe(document.getElementById('second-initial'));
    expect(document.querySelector('.app-workspace')?.hasAttribute('inert')).toBe(true);
  });
  it('dismissBackdropOn="click" holds inert through pointerup and dismisses only once on click', async () => {
    const close = vi.fn();
    const bgClick = vi.fn();
    await act(async () => root.render(<Shell><button id="bg" onClick={bgClick}>Bg</button></Shell>));
    await act(async () => root.render(
      <Shell>
        <MobileShellOverlay onClose={close} dismissBackdropOn="click" variant="dialog">
          <section role="dialog"><button id="inside">Inside</button></section>
        </MobileShellOverlay>
      </Shell>,
    ));
    const layer = document.querySelector('.mobile-shell-overlay') as HTMLElement;
    const workspace = document.querySelector('.app-workspace') as HTMLElement;
    await act(async () => { layer.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
    expect(close).not.toHaveBeenCalled();
    expect(workspace.hasAttribute('inert')).toBe(true);
    await act(async () => { layer.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); });
    expect(close).not.toHaveBeenCalled();
    await act(async () => { layer.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
    expect(close).toHaveBeenCalledTimes(1);
    expect(bgClick).not.toHaveBeenCalled();
  });
  it('full native mouse ordering keeps the blocker through mouseup, then closes once and restores focus', async () => {
    function Content() {
      const [open, setOpen] = useState(false);
      return <><button id="gesture-opener" onClick={() => setOpen(true)}>Open</button>{open &&
        <MobileShellOverlay manageFocus dismissBackdropOn="click" variant="dialog" onClose={() => setOpen(false)}>
          <section role="dialog"><button id="gesture-inside">Inside</button></section>
        </MobileShellOverlay>}</>;
    }
    await act(async () => root.render(<Shell><Content /></Shell>));
    const opener = document.getElementById('gesture-opener'); opener?.focus(); await click('#gesture-opener');
    const layer = document.querySelector('.mobile-shell-overlay');
    if (!(layer instanceof HTMLElement)) throw new Error('missing gesture layer');
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      await act(async () => { layer.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1 })); });
      expect(document.querySelector('.mobile-shell-overlay')).toBe(layer);
      expect(document.querySelector('.app-workspace')?.hasAttribute('inert')).toBe(true);
    }
    await act(async () => { layer.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })); });
    expect(document.querySelector('.mobile-shell-overlay')).toBeNull();
    expect(document.querySelector('.app-workspace')?.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(opener);
  });
  it('inside-to-backdrop drags do not close, while the next clean backdrop gesture does', async () => {
    const close = vi.fn();
    await act(async () => root.render(<Shell><MobileShellOverlay dismissBackdropOn="click" onClose={close}>
      <section role="dialog"><button id="drag-inside">Inside</button></section>
    </MobileShellOverlay></Shell>));
    const layer = document.querySelector('.mobile-shell-overlay'); const inside = document.getElementById('drag-inside');
    if (!(layer instanceof HTMLElement) || !inside) throw new Error('missing drag controls');
    await act(async () => {
      inside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      layer.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
      layer.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
    expect(close).not.toHaveBeenCalled();
    await act(async () => {
      layer.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      layer.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
      layer.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('backdrop-to-dialog gestures and cancelled gestures do not close', async () => {
    const close = vi.fn();
    await act(async () => root.render(<Shell><MobileShellOverlay dismissBackdropOn="click" onClose={close}>
      <section role="dialog"><button id="cancel-inside">Inside</button></section>
    </MobileShellOverlay></Shell>));
    const layer = document.querySelector('.mobile-shell-overlay'); const inside = document.getElementById('cancel-inside');
    if (!(layer instanceof HTMLElement) || !inside) throw new Error('missing cancel controls');
    await act(async () => {
      layer.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      inside.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
      inside.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
    expect(close).not.toHaveBeenCalled();
    await act(async () => {
      layer.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      layer.dispatchEvent(new Event('pointercancel', { bubbles: true }));
      layer.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
    expect(close).not.toHaveBeenCalled();
  });
  it('a click outside the #app portal is not a click on the shell backdrop', async () => {
    const close = vi.fn();
    await act(async () => root.render(<><button id="desktop-gutter">Outside app</button><Shell>{null}</Shell></>));
    await act(async () => root.render(<><button id="desktop-gutter">Outside app</button><Shell>
      <MobileShellOverlay dismissBackdropOn="click" onClose={close}><section role="dialog">Dialog</section></MobileShellOverlay>
    </Shell></>));
    const gutter = document.getElementById('desktop-gutter');
    if (!gutter) throw new Error('missing outside-app sibling');
    await act(async () => {
      for (const type of ['pointerdown', 'pointerup', 'click']) gutter.dispatchEvent(new MouseEvent(type, { bubbles: true, detail: 1 }));
    });
    expect(close).not.toHaveBeenCalled();
    expect(document.querySelector('.mobile-shell-overlay')).not.toBeNull();
  });
  it('a detail-zero accessibility activation can close the backdrop without an invented pointerdown', async () => {
    const close = vi.fn();
    await act(async () => root.render(<Shell><MobileShellOverlay dismissBackdropOn="click" onClose={close}>
      <section role="dialog">Dialog</section></MobileShellOverlay></Shell>));
    await click('.mobile-shell-overlay'); expect(close).toHaveBeenCalledTimes(1);
  });
  it('default pointerdown consumers still close at pointerdown, not at the trailing click', async () => {
    const close = vi.fn();
    await act(async () => root.render(<Shell><MobileShellOverlay onClose={close}><section>Default</section></MobileShellOverlay></Shell>));
    const layer = document.querySelector('.mobile-shell-overlay');
    await act(async () => { layer?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
    expect(close).toHaveBeenCalledTimes(1);
    await act(async () => { layer?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
    expect(close).toHaveBeenCalledTimes(1);
  });

});

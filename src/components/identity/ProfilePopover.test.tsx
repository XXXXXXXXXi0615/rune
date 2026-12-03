import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useRef, useState } from 'react';
import { ProfilePopover, silkCloseDuration, type ProfilePopoverTab } from '@/components/identity/ProfilePopover';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  if (!HTMLElement.prototype.animate) {
    HTMLElement.prototype.animate = vi.fn(() => ({
      finished: Promise.resolve(),
      cancel() {},
      commitStyles() {},
    })) as unknown as typeof HTMLElement.prototype.animate;
  }
});

afterEach(() => {
  act(() => { root.unmount(); });
  container.remove();
  document.querySelectorAll('.profile-popover').forEach((node) => node.remove());
});

function render(jsx: React.ReactElement) {
  act(() => { root.render(jsx); });
}

function Harness({ initialOpen = null as ProfilePopoverTab | null, onEditor = (_tab: ProfilePopoverTab) => undefined }) {
  const userRef = useRef<HTMLButtonElement>(null);
  const agentRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<ProfilePopoverTab | null>(initialOpen);
  return (
    <div>
      <div data-testid="pair-identity-capsule">
        <button type="button" ref={userRef} data-testid="user-avatar">U</button>
        <button type="button" ref={agentRef} data-testid="agent-avatar-button">A</button>
      </div>
      <ProfilePopover
        open={open}
        onOpenChange={setOpen}
        onOpenEditor={onEditor}
        user={{ displayName: '島鄉', initial: '島', color: 'user' }}
        agent={{ displayName: '智能體', initial: '智', color: 'char' }}
        userAnchorRef={userRef}
        agentAnchorRef={agentRef}
      />
    </div>
  );
}

describe('ProfilePopover', () => {
  it('computes silk close duration as 200/360 of the open duration', () => {
    expect(silkCloseDuration(360)).toBe(200);
    expect(silkCloseDuration(180)).toBe(100);
  });

  it('renders a 44px card with the name under the avatar when open', () => {
    render(<Harness initialOpen="user" />);
    const card = document.querySelector('[data-testid="profile-popover-user"]') as HTMLButtonElement;
    expect(card).toBeTruthy();
    expect(card.getAttribute('aria-label')).toBe('編輯我的資料：島鄉');
    expect(card.querySelector('.pp3-name')?.textContent).toBe('島鄉');
    expect(card.classList.contains('pp3-row')).toBe(true);
  });

  it('keeps only one card open at a time', () => {
    render(<Harness initialOpen="user" />);
    const userShell = document.querySelector('[data-testid="profile-popover-shell-user"]');
    expect(userShell?.className).toContain('is-open');
    expect(userShell?.parentElement).toBe(document.body);
    expect(document.querySelector('[data-testid="profile-popover-shell-agent"]')).toBeNull();
  });

  it('clicking a card asks to open the full editor', () => {
    const onEditor = vi.fn();
    render(<Harness initialOpen="agent" onEditor={onEditor} />);
    const card = document.querySelector('[data-testid="profile-popover-agent"]') as HTMLButtonElement;
    act(() => { card.click(); });
    expect(onEditor).toHaveBeenCalledWith('agent');
  });

  it('Escape closes the open card', () => {
    render(<Harness initialOpen="user" />);
    expect(document.querySelector('[data-testid="profile-popover-shell-user"]')?.className).toContain('is-open');
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.querySelector('[data-testid="profile-popover-shell-user"]')?.className).not.toContain('is-open');
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { UnifiedIdentityEditor } from '@/components/identity/UnifiedIdentityEditor';
import {
  AVATAR_FRAME_APPLY_KEY,
  BUILTIN_LIGHTNING_FRAME_ID,
  applyFrameToSubject,
  assignedFrameId,
  parseAvatarFrameApply,
  refreshAvatarFrameApplyFromStorage,
  resetAvatarFrameApplyCache,
  type StoredAvatarFrame,
} from '@/features/stash/avatarFrameApply';
import { DEFAULT_AGENT_ID, migratePartnerToAgent } from '@/store/agentIdentity';
import { BUILTIN_LUNARIS_ID } from '@/store/useCharacterStore';
import { createDefaultStore } from '@/store/storage';
import { useAppStore } from '@/store/useAppStore';

const builtin: StoredAvatarFrame = {
  id: BUILTIN_LIGHTNING_FRAME_ID,
  kind: 'builtin',
  name: '內建閃電頭像框',
  opening: { maskX: 50, maskY: 50, maskRX: 34, maskRY: 34 },
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
    configurable: true,
    writable: true,
    value: true,
  });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent() { return false; },
    }),
  });
  localStorage.clear();
  resetAvatarFrameApplyCache();
  applyFrameToSubject('user', builtin);
  refreshAvatarFrameApplyFromStorage();
  const defaults = createDefaultStore();
  useAppStore.setState({
    ...defaults,
    partner: migratePartnerToAgent(defaults.partner),
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  resetAvatarFrameApplyCache();
});

describe('UnifiedIdentityEditor agent card with frame picker', () => {
  it('opens the default/known partner editor without crashing and shows the frame picker', () => {
    expect(useAppStore.getState().partner.id).toBe(DEFAULT_AGENT_ID);

    act(() => {
      root.render(<UnifiedIdentityEditor initialTab="agent" onClose={() => {}} />);
    });

    // Additional flushes would previously retrigger the layout-effect loop
    // ("Maximum update depth exceeded") and unmount the app tree.
    for (let i = 0; i < 6; i += 1) {
      act(() => {
        root.render(<UnifiedIdentityEditor initialTab="agent" onClose={() => {}} />);
      });
    }

    const dialog = document.querySelector('[data-testid="profile-editor"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.getAttribute('data-identity-target')).toBe('agent');
    expect(document.querySelector('[data-testid="identity-card-title"]')?.textContent).toBe('智能體');
    expect(document.querySelector('[data-testid="avatar-frame-picker"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="avatar-frame-option-none"]')).toBeTruthy();
    expect(document.querySelector(`[data-testid="avatar-frame-option-${BUILTIN_LIGHTNING_FRAME_ID}"]`)).toBeTruthy();
    expect(assignedFrameId(parseAvatarFrameApply(localStorage.getItem(AVATAR_FRAME_APPLY_KEY)), 'user')).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(assignedFrameId(
      parseAvatarFrameApply(localStorage.getItem(AVATAR_FRAME_APPLY_KEY)),
      { characterId: BUILTIN_LUNARIS_ID },
    )).toBeNull();
  });

  it('previews a catalog frame on the open agent card without writing storage', () => {
    act(() => {
      root.render(<UnifiedIdentityEditor initialTab="agent" onClose={() => {}} />);
    });

    act(() => {
      (document.querySelector(`[data-testid="avatar-frame-option-${BUILTIN_LIGHTNING_FRAME_ID}"]`) as HTMLInputElement).click();
    });

    const selected = document.querySelector(`[data-testid="avatar-frame-option-${BUILTIN_LIGHTNING_FRAME_ID}"]`) as HTMLInputElement;
    expect(selected.checked).toBe(true);
    const snapshot = parseAvatarFrameApply(localStorage.getItem(AVATAR_FRAME_APPLY_KEY));
    expect(assignedFrameId(snapshot, 'user')).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(assignedFrameId(snapshot, { characterId: BUILTIN_LUNARIS_ID })).toBeNull();
    expect(document.querySelector('[data-testid="profile-editor"]')).toBeTruthy();
  });
});

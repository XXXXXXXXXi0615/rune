import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AvatarFramePicker } from '@/components/identity/AvatarFramePicker';
import {
  AVATAR_FRAME_APPLY_KEY,
  BUILTIN_LIGHTNING_FRAME_ID,
  applyFrameToSubject,
  assignedFrameId,
  parseAvatarFrameApply,
  refreshAvatarFrameApplyFromStorage,
  resetAvatarFrameApplyCache,
  type AvatarFrameSubject,
  type StoredAvatarFrame,
} from '@/features/stash/avatarFrameApply';
import { useAvatarFrameSelectionDraft } from '@/features/stash/useAvatarFrameSelectionDraft';

const builtin: StoredAvatarFrame = {
  id: BUILTIN_LIGHTNING_FRAME_ID,
  kind: 'builtin',
  name: '內建閃電頭像框',
  opening: { maskX: 50, maskY: 50, maskRX: 34, maskRY: 34 },
};

const customFrame: StoredAvatarFrame = {
  id: 'custom-a',
  kind: 'custom',
  name: '自訂框',
  opening: { maskX: 50, maskY: 50, maskRX: 34, maskRY: 34 },
  image: { name: 'a', mime: 'image/png', width: 32, height: 32, dataUrl: 'data:image/png;base64,AAAA' },
};

function Harness({ subject }: { subject: AvatarFrameSubject }) {
  const draft = useAvatarFrameSelectionDraft(subject);
  return (
    <div>
      <AvatarFramePicker draft={draft} />
      <span data-testid="draft-id">{draft.draftId ?? 'none'}</span>
      <span data-testid="dirty">{draft.dirty ? '1' : '0'}</span>
      <button type="button" data-testid="commit" onClick={() => draft.commit()}>儲存</button>
      <button type="button" data-testid="revert" onClick={() => draft.revert()}>取消</button>
    </div>
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  resetAvatarFrameApplyCache();
  applyFrameToSubject('user', builtin);
  applyFrameToSubject({ characterId: 'character-a' }, customFrame);
  refreshAvatarFrameApplyFromStorage();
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

function snapshot() {
  return parseAvatarFrameApply(localStorage.getItem(AVATAR_FRAME_APPLY_KEY));
}

function persistUser(): string | null {
  return assignedFrameId(snapshot(), 'user');
}

function persistCharacter(): string | null {
  return assignedFrameId(snapshot(), { characterId: 'character-a' });
}

describe('AvatarFramePicker draft selection', () => {
  it('previews 無頭像框 without writing storage, and cancel leaves the assignment unchanged', () => {
    act(() => { root.render(<Harness subject="user" />); });
    expect(container.querySelector('[data-testid="draft-id"]')?.textContent).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(persistUser()).toBe(BUILTIN_LIGHTNING_FRAME_ID);

    act(() => {
      (container.querySelector('[data-testid="avatar-frame-option-none"]') as HTMLInputElement).click();
    });
    expect(container.querySelector('[data-testid="draft-id"]')?.textContent).toBe('none');
    expect(container.querySelector('[data-testid="dirty"]')?.textContent).toBe('1');
    expect(persistUser()).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(snapshot().frames[BUILTIN_LIGHTNING_FRAME_ID]).toBeDefined();

    act(() => {
      (container.querySelector('[data-testid="revert"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="draft-id"]')?.textContent).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(container.querySelector('[data-testid="dirty"]')?.textContent).toBe('0');
    expect(persistUser()).toBe(BUILTIN_LIGHTNING_FRAME_ID);
  });

  it('commits only on save and isolates characters from the user assignment', () => {
    act(() => { root.render(<Harness subject="user" />); });
    act(() => {
      (container.querySelector('[data-testid="avatar-frame-option-none"]') as HTMLInputElement).click();
    });
    expect(persistUser()).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(persistCharacter()).toBe('custom-a');

    act(() => {
      (container.querySelector('[data-testid="commit"]') as HTMLButtonElement).click();
    });
    expect(persistUser()).toBeNull();
    expect(persistCharacter()).toBe('custom-a');
    expect(snapshot().frames['custom-a']).toBeDefined();
    expect(snapshot().frames[BUILTIN_LIGHTNING_FRAME_ID]).toBeDefined();
    expect(container.querySelector('[data-testid="dirty"]')?.textContent).toBe('0');
  });

  it('can apply a saved custom frame to the user without dropping the other assignment', () => {
    act(() => { root.render(<Harness subject="user" />); });
    act(() => {
      (container.querySelector('[data-testid="avatar-frame-option-custom-a"]') as HTMLInputElement).click();
    });
    expect(persistUser()).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    act(() => {
      (container.querySelector('[data-testid="commit"]') as HTMLButtonElement).click();
    });
    expect(persistUser()).toBe('custom-a');
    expect(persistCharacter()).toBe('custom-a');
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import {
  AVATAR_FRAME_APPLY_KEY,
  AVATAR_FRAME_APPLY_MAX_JSON,
  BUILTIN_LIGHTNING_FRAME_ID,
  applyFrameToSubject,
  assignFrame,
  clearAssignment,
  clearFrameFromSubject,
  emptyState,
  frameSubjectForIdentity,
  frameSubjectForMomentAuthor,
  frameSubjectForPartner,
  assignedFrameId,
  builtinLightningFrame,
  commitFrameSelection,
  frameFromCatalog,
  listAvatarFrameCatalog,
  openingFromSettings,
  parseAvatarFrameApply,
  persistAvatarFrameApply,
  pruneUnusedCustomFrames,
  resetAvatarFrameApplyCache,
  resolveAssignedFrame,
  serializeAvatarFrameApply,
  type AvatarFrameApplyState,
  type StoredAvatarFrame,
} from './avatarFrameApply';
import { DEFAULT_AGENT_ID } from '@/store/agentIdentity';
import { BUILTIN_LUNARIS_ID } from '@/store/useCharacterStore';

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
    size: () => [...map.values()].reduce((sum, value) => sum + value.length, 0),
  };
}

const builtin: StoredAvatarFrame = {
  id: BUILTIN_LIGHTNING_FRAME_ID,
  kind: 'builtin',
  name: '內建閃電頭像框',
  opening: openingFromSettings({ maskX: 50, maskY: 48, maskRX: 32, maskRY: 33 }),
};

function custom(id: string, bytes = 40): StoredAvatarFrame {
  return {
    id,
    kind: 'custom',
    name: id,
    opening: openingFromSettings(null),
    image: { name: id, mime: 'image/png', width: 32, height: 32, dataUrl: `data:image/png;base64,${'A'.repeat(bytes)}` },
  };
}

afterEach(() => resetAvatarFrameApplyCache());

describe('parseAvatarFrameApply', () => {
  it('returns an empty state for missing, invalid, or wrong-version payloads', () => {
    expect(parseAvatarFrameApply(null)).toEqual(emptyState());
    expect(parseAvatarFrameApply('{')).toEqual(emptyState());
    expect(parseAvatarFrameApply({ version: 2, frames: {}, assignments: { characters: {} } })).toEqual(emptyState());
    expect(parseAvatarFrameApply(undefined)).toEqual(emptyState());
  });

  it('keeps valid frames and drops broken custom images', () => {
    const parsed = parseAvatarFrameApply({
      version: 1,
      updatedAt: '2026-11-16',
      frames: {
        [BUILTIN_LIGHTNING_FRAME_ID]: builtin,
        broken: { id: 'broken', kind: 'custom', name: 'x', opening: {}, image: { dataUrl: 'not-an-image' } },
        ok: custom('ok'),
      },
      assignments: { user: BUILTIN_LIGHTNING_FRAME_ID, characters: { 'character-1': 'ok', gone: 'missing' } },
    });
    expect(parsed.frames[BUILTIN_LIGHTNING_FRAME_ID]?.kind).toBe('builtin');
    expect(parsed.frames.ok?.kind).toBe('custom');
    expect(parsed.frames.broken).toBeUndefined();
    expect(parsed.assignments.user).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(parsed.assignments.characters).toEqual({ 'character-1': 'ok' });
  });
});

describe('serialize and persist', () => {
  it('round-trips a valid state through JSON', () => {
    const state = assignFrame(emptyState('t'), 'user', builtin, 't');
    const parsed = parseAvatarFrameApply(serializeAvatarFrameApply(state));
    expect(parsed.assignments.user).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(parsed.frames[BUILTIN_LIGHTNING_FRAME_ID]?.opening.maskRX).toBe(32);
  });

  it('persists to the dedicated key and rejects oversized payloads after pruning', () => {
    const storage = memory();
    const huge = custom('huge', AVATAR_FRAME_APPLY_MAX_JSON);
    const assignedHuge: AvatarFrameApplyState = {
      version: 1,
      updatedAt: 't',
      frames: { [huge.id]: huge },
      assignments: { user: huge.id, characters: {} },
    };
    expect(persistAvatarFrameApply(assignedHuge, storage)).toBe('failed');
    expect(storage.getItem(AVATAR_FRAME_APPLY_KEY)).toBeNull();

    const unusedHuge: AvatarFrameApplyState = {
      version: 1,
      updatedAt: 't',
      frames: { [huge.id]: huge },
      assignments: { characters: {} },
    };
    expect(persistAvatarFrameApply(unusedHuge, storage)).toBe('ok');
    expect(JSON.parse(storage.getItem(AVATAR_FRAME_APPLY_KEY)!).frames.huge).toBeUndefined();

    const ok = assignFrame(emptyState('t'), 'user', builtin, 't');
    expect(persistAvatarFrameApply(ok, storage)).toBe('ok');
    expect(storage.getItem(AVATAR_FRAME_APPLY_KEY)).toContain(AVATAR_FRAME_APPLY_KEY === 'rune.avatarFrameApply.v1' ? 'builtin:lightning' : '');
    expect(JSON.parse(storage.getItem(AVATAR_FRAME_APPLY_KEY)!).version).toBe(1);
  });

  it('prunes unused custom frames and keeps assigned ones, including stale character ids', () => {
    let state = assignFrame(emptyState('t'), { characterId: 'deleted-character' }, custom('keep'), 't');
    state = { ...state, frames: { ...state.frames, leftover: custom('leftover') } };
    const pruned = pruneUnusedCustomFrames(state);
    expect(pruned.frames.keep).toBeDefined();
    expect(pruned.frames.leftover).toBeUndefined();
    expect(resolveAssignedFrame(pruned, { characterId: 'deleted-character' })?.id).toBe('keep');
    expect(resolveAssignedFrame(pruned, { characterId: 'never-existed' })).toBeNull();
  });
});

describe('assignments', () => {
  it('applies and clears user and character targets through the storage API', () => {
    const storage = memory();
    expect(applyFrameToSubject('user', builtin, storage)).toBe('ok');
    expect(applyFrameToSubject({ characterId: 'character-2' }, custom('c2'), storage)).toBe('ok');
    const loaded = parseAvatarFrameApply(storage.getItem(AVATAR_FRAME_APPLY_KEY));
    expect(loaded.assignments.user).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(loaded.assignments.characters['character-2']).toBe('c2');
    expect(clearFrameFromSubject('user', storage)).toBe('ok');
    const after = parseAvatarFrameApply(storage.getItem(AVATAR_FRAME_APPLY_KEY));
    expect(after.assignments.user).toBeUndefined();
    expect(after.assignments.characters['character-2']).toBe('c2');
  });

  it('maps identity ids to subjects and leaves deleted-character lookups harmless', () => {
    expect(frameSubjectForIdentity({ identityId: 'self', isSelf: true })).toBe('user');
    expect(frameSubjectForIdentity({ identityId: 'narrator' })).toBeNull();
    expect(frameSubjectForIdentity({ identityId: 'lunaris' })).toEqual({ characterId: BUILTIN_LUNARIS_ID });
    expect(frameSubjectForIdentity({ identityId: 'character-9' })).toEqual({ characterId: 'character-9' });
    const state = clearAssignment(assignFrame(emptyState(), { characterId: 'ghost' }, builtin), { characterId: 'ghost' });
    expect(resolveAssignedFrame(state, { characterId: 'ghost' })).toBeNull();
  });
});

describe('subject mapping without identity leakage', () => {
  it('does not invent a LUNARIS frame for unknown partner or moment authors', () => {
    expect(frameSubjectForPartner(undefined)).toEqual({ characterId: BUILTIN_LUNARIS_ID });
    expect(frameSubjectForPartner({ id: DEFAULT_AGENT_ID })).toEqual({ characterId: BUILTIN_LUNARIS_ID });
    expect(frameSubjectForPartner({ id: 'agent' })).toEqual({ characterId: BUILTIN_LUNARIS_ID });
    expect(frameSubjectForPartner({ id: 'character-abc' })).toEqual({ characterId: 'character-abc' });
    expect(frameSubjectForPartner({ id: 'mystery-contact' })).toBeNull();
    expect(frameSubjectForMomentAuthor('user:self')).toBe('user');
    expect(frameSubjectForMomentAuthor('agent:current')).toEqual({ characterId: BUILTIN_LUNARIS_ID });
    expect(frameSubjectForMomentAuthor('agent:character-9')).toEqual({ characterId: 'character-9' });
    expect(frameSubjectForMomentAuthor('agent:stranger')).toBeNull();
    expect(frameSubjectForMomentAuthor(null)).toBeNull();
    expect(frameSubjectForPartner(undefined)).toBe(frameSubjectForPartner({ id: DEFAULT_AGENT_ID }));
    expect(frameSubjectForPartner({ id: 'lunaris' })).toBe(frameSubjectForPartner({ id: 'agent' }));
    expect(frameSubjectForMomentAuthor('agent:current')).toBe(frameSubjectForPartner(undefined));
  });

  it('keeps unassigned subjects unframed and isolates character assignments', () => {
    let state = assignFrame(emptyState('t'), 'user', builtin, 't');
    state = assignFrame(state, { characterId: 'character-a' }, custom('fa'), 't');
    expect(resolveAssignedFrame(state, 'user')?.id).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(resolveAssignedFrame(state, { characterId: 'character-a' })?.id).toBe('fa');
    expect(resolveAssignedFrame(state, { characterId: 'character-b' })).toBeNull();
    expect(resolveAssignedFrame(state, frameSubjectForPartner({ id: 'mystery-contact' }))).toBeNull();
    const cleared = clearAssignment(state, 'user', 't');
    expect(resolveAssignedFrame(cleared, 'user')).toBeNull();
    expect(resolveAssignedFrame(cleared, { characterId: 'character-a' })?.id).toBe('fa');
  });
});

describe('frame catalog and draft persistence', () => {
  it('lists the built-in frame even when nothing is stored, plus saved customs', () => {
    const empty = emptyState('t');
    expect(listAvatarFrameCatalog(empty).map((frame) => frame.id)).toEqual([BUILTIN_LIGHTNING_FRAME_ID]);
    expect(listAvatarFrameCatalog(empty)[0].name).toBe(builtinLightningFrame().name);
    const withCustom = assignFrame(empty, 'user', custom('fa'), 't');
    const ids = listAvatarFrameCatalog(withCustom).map((frame) => frame.id);
    expect(ids[0]).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(ids).toContain('fa');
  });

  it('keeps unassigned custom frames in the catalog when a frame is removed or replaced', () => {
    let state = assignFrame(emptyState('t'), 'user', custom('keep-me'), 't');
    state = assignFrame(state, { characterId: 'character-a' }, custom('other'), 't');
    state = clearAssignment(state, 'user', 't');
    expect(state.assignments.user).toBeUndefined();
    expect(state.frames['keep-me']).toBeDefined();
    expect(resolveAssignedFrame(state, 'user')).toBeNull();
    expect(listAvatarFrameCatalog(state).some((frame) => frame.id === 'keep-me')).toBe(true);
    state = assignFrame(state, { characterId: 'character-a' }, custom('next'), 't');
    expect(state.frames.other).toBeDefined();
    expect(state.assignments.characters['character-a']).toBe('next');
  });

  it('commits a selection to storage only when asked, and isolates identities', () => {
    const storage = memory();
    expect(commitFrameSelection('user', BUILTIN_LIGHTNING_FRAME_ID, storage)).toBe('ok');
    expect(commitFrameSelection({ characterId: 'character-a' }, BUILTIN_LIGHTNING_FRAME_ID, storage)).toBe('ok');
    let loaded = parseAvatarFrameApply(storage.getItem(AVATAR_FRAME_APPLY_KEY));
    expect(assignedFrameId(loaded, 'user')).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(assignedFrameId(loaded, { characterId: 'character-a' })).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(commitFrameSelection('user', null, storage)).toBe('ok');
    loaded = parseAvatarFrameApply(storage.getItem(AVATAR_FRAME_APPLY_KEY));
    expect(assignedFrameId(loaded, 'user')).toBeNull();
    expect(assignedFrameId(loaded, { characterId: 'character-a' })).toBe(BUILTIN_LIGHTNING_FRAME_ID);
    expect(loaded.frames[BUILTIN_LIGHTNING_FRAME_ID]).toBeDefined();
    expect(commitFrameSelection('user', 'not-in-catalog', storage)).toBe('failed');
    loaded = parseAvatarFrameApply(storage.getItem(AVATAR_FRAME_APPLY_KEY));
    expect(assignedFrameId(loaded, 'user')).toBeNull();
    expect(frameFromCatalog(loaded, 'mystery')).toBeNull();
  });
});

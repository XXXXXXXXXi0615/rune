import { afterEach, describe, expect, it } from 'vitest';
import {
  CENTER_TAB_SLOT_ID,
  DEFAULT_CHAT_TAB_ASSIGNMENT,
  TAB_SLOTS_STORAGE_KEY,
  TAB_SLOTS_VERSION,
  assignTabSlot,
  clearTabSlot,
  defaultTabSlots,
  emptyTabSlots,
  loadTabSlots,
  listTabSlotDestinations,
  parseTabSlots,
  saveTabSlots,
  sanitizeAssignment,
} from './tabSlotsStorage';

afterEach(() => {
  localStorage.removeItem(TAB_SLOTS_STORAGE_KEY);
});

describe('parseTabSlots', () => {
  it('returns empty state for missing or invalid payloads', () => {
    expect(parseTabSlots(null)).toEqual(emptyTabSlots());
    expect(parseTabSlots('nope')).toEqual(emptyTabSlots());
    expect(parseTabSlots({ version: 3, slots: {} })).toEqual(emptyTabSlots());
    expect(parseTabSlots({ version: 1, slots: [] })).toEqual(emptyTabSlots());
    expect(parseTabSlots({ version: 1 })).toEqual(emptyTabSlots());
  });

  it('treats a cleared v2 document as empty and does not revive the chat default', () => {
    expect(parseTabSlots({ version: 2, slots: {} })).toEqual(emptyTabSlots());
  });

  it('keeps valid slots and drops malformed ones', () => {
    const parsed = parseTabSlots({
      version: 1,
      slots: {
        0: { icon: 'home', target: { type: 'route', moduleId: 'home', path: '/' } },
        1: { icon: 'not-an-icon', target: { type: 'route', moduleId: 'music', path: '/music' } },
        2: { icon: 'settings', target: { type: 'route', moduleId: 'settings', path: '/does-not-exist' } },
        9: { icon: 'music', target: { type: 'route', moduleId: 'music', path: '/music' } },
        3: { icon: 'more', target: { type: 'action', id: 'collapse' } },
      },
    });
    expect(parsed.version).toBe(TAB_SLOTS_VERSION);
    expect(parsed.slots[0]).toEqual({ icon: 'home', target: { type: 'route', moduleId: 'home', path: '/' } });
    expect(parsed.slots[1]).toBeUndefined();
    expect(parsed.slots[2]).toEqual(DEFAULT_CHAT_TAB_ASSIGNMENT);
    expect(parsed.slots[3]).toBeUndefined();
    expect(parsed.slots[4]).toEqual({ icon: 'more', target: { type: 'action', id: 'collapse' } });
    expect(Object.keys(parsed.slots)).toEqual(['0', '2', '4']);
  });

  it('migrates a complete v1 bar without wiping saved slots, inserting chat in the new centre', () => {
    const parsed = parseTabSlots({
      version: 1,
      slots: {
        0: { icon: 'home', target: { type: 'route', moduleId: 'home', path: '/' } },
        1: { icon: 'calendar', target: { type: 'route', moduleId: 'calendar', path: '/calendar' } },
        2: { icon: 'music', target: { type: 'route', moduleId: 'music', path: '/music' } },
        3: { icon: 'tidewatch', target: { type: 'route', moduleId: 'tidewatch', path: '/tidewatch' } },
      },
    });
    expect(parsed).toEqual({
      version: 2,
      slots: {
        0: { icon: 'home', target: { type: 'route', moduleId: 'home', path: '/' } },
        1: { icon: 'calendar', target: { type: 'route', moduleId: 'calendar', path: '/calendar' } },
        2: DEFAULT_CHAT_TAB_ASSIGNMENT,
        3: { icon: 'music', target: { type: 'route', moduleId: 'music', path: '/music' } },
        4: { icon: 'tidewatch', target: { type: 'route', moduleId: 'tidewatch', path: '/tidewatch' } },
      },
    });
  });

  it('does not add a second chat slot when v1 already assigned chat', () => {
    const inLeft = parseTabSlots({
      version: 1,
      slots: {
        0: { icon: 'chat', target: { type: 'route', moduleId: 'chat', path: '/chat' } },
        1: { icon: 'home', target: { type: 'route', moduleId: 'home', path: '/' } },
      },
    });
    expect(inLeft.slots[0]?.target).toEqual({ type: 'route', moduleId: 'chat', path: '/chat' });
    expect(inLeft.slots[1]?.target).toEqual({ type: 'route', moduleId: 'home', path: '/' });
    expect(inLeft.slots[2]).toBeUndefined();

    const inOldRight = parseTabSlots({
      version: 1,
      slots: {
        2: { icon: 'chat', target: { type: 'route', moduleId: 'chat', path: '/chat' } },
      },
    });
    expect(inOldRight.slots[2]).toBeUndefined();
    expect(inOldRight.slots[3]).toEqual(DEFAULT_CHAT_TAB_ASSIGNMENT);
  });

  it('keeps a native v2 five-slot document as-is', () => {
    const parsed = parseTabSlots({
      version: 2,
      slots: {
        0: { icon: 'home', target: { type: 'route', moduleId: 'home', path: '/' } },
        2: { icon: 'sparkle', target: { type: 'route', moduleId: 'chat', path: '/chat' } },
        4: { icon: 'music', target: { type: 'route', moduleId: 'music', path: '/music' } },
      },
    });
    expect(parsed.version).toBe(2);
    expect(parsed.slots[2]?.icon).toBe('sparkle');
    expect(Object.keys(parsed.slots)).toEqual(['0', '2', '4']);
  });
});

describe('sanitizeAssignment', () => {
  it('rejects unknown actions and incomplete objects', () => {
    expect(sanitizeAssignment(null)).toBeNull();
    expect(sanitizeAssignment({ icon: 'home' })).toBeNull();
    expect(sanitizeAssignment({ icon: 'more', target: { type: 'action', id: 'explode' } })).toBeNull();
  });
});

describe('loadTabSlots / saveTabSlots', () => {
  it('round-trips a valid assignment', () => {
    const next = assignTabSlot(emptyTabSlots(), '1', {
      icon: 'music',
      target: { type: 'route', moduleId: 'music', path: '/music' },
    });
    expect(saveTabSlots(next)).toBe(true);
    expect(loadTabSlots()).toEqual(next);
  });

  it('uses the centre chat default when nothing is stored, and empty for garbage JSON', () => {
    expect(loadTabSlots()).toEqual(defaultTabSlots());
    expect(defaultTabSlots().slots[CENTER_TAB_SLOT_ID]).toEqual(DEFAULT_CHAT_TAB_ASSIGNMENT);
    localStorage.setItem(TAB_SLOTS_STORAGE_KEY, '{not-json');
    expect(loadTabSlots()).toEqual(emptyTabSlots());
  });

  it('rewrites a stored v1 document to v2 on load without dropping assignments', () => {
    localStorage.setItem(TAB_SLOTS_STORAGE_KEY, JSON.stringify({
      version: 1,
      slots: {
        0: { icon: 'home', target: { type: 'route', moduleId: 'home', path: '/' } },
        2: { icon: 'music', target: { type: 'route', moduleId: 'music', path: '/music' } },
      },
    }));
    const loaded = loadTabSlots();
    expect(loaded.version).toBe(2);
    expect(loaded.slots[0]?.icon).toBe('home');
    expect(loaded.slots[2]).toEqual(DEFAULT_CHAT_TAB_ASSIGNMENT);
    expect(loaded.slots[3]?.icon).toBe('music');
    const stored = JSON.parse(localStorage.getItem(TAB_SLOTS_STORAGE_KEY) ?? 'null');
    expect(stored.version).toBe(2);
    expect(stored.slots['3'].icon).toBe('music');
  });

  it('does not revive chat after the user clears a v2 document', () => {
    localStorage.setItem(TAB_SLOTS_STORAGE_KEY, JSON.stringify({ version: 2, slots: {} }));
    expect(loadTabSlots()).toEqual(emptyTabSlots());
  });

  it('clears a slot without touching the others', () => {
    let state = assignTabSlot(emptyTabSlots(), '0', {
      icon: 'home',
      target: { type: 'route', moduleId: 'home', path: '/' },
    });
    state = assignTabSlot(state, '2', {
      icon: 'calendar',
      target: { type: 'route', moduleId: 'calendar', path: '/calendar' },
    });
    state = clearTabSlot(state, '0');
    expect(state.slots[0]).toBeUndefined();
    expect(state.slots[2]?.icon).toBe('calendar');
  });

  it('does not throw when storage writes fail', () => {
    const original = localStorage.setItem;
    localStorage.setItem = () => { throw new Error('quota'); };
    expect(saveTabSlots(emptyTabSlots())).toBe(false);
    localStorage.setItem = original;
  });
});

it('offers Rune Map as an optional slot target without assigning a default', () => {
  const map = listTabSlotDestinations().find(destination => destination.id === 'runeMap');
  expect(map).toMatchObject({
    label: 'Rune Map',
    defaultIcon: 'mapPinned',
    target: { type: 'route', moduleId: 'runeMap', path: '/map' },
  });
  expect(emptyTabSlots().slots).toEqual({});
  const chat = listTabSlotDestinations().find(destination => destination.id === 'chat');
  expect(chat).toMatchObject({
    defaultIcon: 'chat',
    target: { type: 'route', moduleId: 'chat', path: '/chat' },
  });
});

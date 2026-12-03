import { afterEach, describe, expect, it } from 'vitest';
import {
  TAB_SLOTS_STORAGE_KEY,
  assignTabSlot,
  clearTabSlot,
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
    expect(parseTabSlots({ version: 2, slots: {} })).toEqual(emptyTabSlots());
    expect(parseTabSlots({ version: 1, slots: [] })).toEqual(emptyTabSlots());
    expect(parseTabSlots({ version: 1 })).toEqual(emptyTabSlots());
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
    expect(parsed.version).toBe(1);
    expect(parsed.slots[0]).toEqual({ icon: 'home', target: { type: 'route', moduleId: 'home', path: '/' } });
    expect(parsed.slots[1]).toBeUndefined();
    expect(parsed.slots[2]).toBeUndefined();
    expect(parsed.slots[3]).toEqual({ icon: 'more', target: { type: 'action', id: 'collapse' } });
    expect(Object.keys(parsed.slots)).toEqual(['0', '3']);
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

  it('falls back to empty when localStorage holds garbage', () => {
    localStorage.setItem(TAB_SLOTS_STORAGE_KEY, '{not-json');
    expect(loadTabSlots()).toEqual(emptyTabSlots());
    localStorage.setItem(TAB_SLOTS_STORAGE_KEY, JSON.stringify({ version: 1, slots: { 0: { icon: 'nope' } } }));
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
});

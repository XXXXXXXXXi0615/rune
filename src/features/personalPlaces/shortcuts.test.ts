import { beforeEach, describe, expect, it } from 'vitest';
import type { Place } from './repository';
import {
  assignShortcut, emptyShortcutBook, exportShortcutBook, importShortcutBook, parseShortcutBook,
  pruneShortcutBook, readShortcutBook, resolveShortcuts, shortcutRoles, writeShortcutBook, type ShortcutBook,
} from './shortcuts';

const at = (longitude: number, latitude: number) => ({ type: 'Point' as const, coordinates: [longitude, latitude] as [number, number] });
const place = (id: string, category: Place['category']): Place => ({
  id, title: id, note: '', category, geometry: at(121.5, 25.0), createdAt: '2026-11-24T00:00:00.000Z',
  updatedAt: '2026-11-24T00:00:00.000Z', kind: 'pin',
});
const places = [place('home', 'favorite'), place('work', 'entrance'), place('cafe', 'frequent')];
const book = (homePlaceId: string | null, workOrSchoolPlaceId: string | null, frequentPlaceId: string | null): ShortcutBook => (
  { version: 1, homePlaceId, workOrSchoolPlaceId, frequentPlaceId }
);

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

let storage: MemoryStorage;
beforeEach(() => { storage = new MemoryStorage(); });

describe('rune.mapShortcuts.v1', () => {
  it('starts empty and stores only three whitelisted Place references', () => {
    const next = assignShortcut(emptyShortcutBook(), places, 'homePlaceId', 'home');
    writeShortcutBook(storage, next, places);
    expect(JSON.parse(storage.getItem('rune.mapShortcuts.v1')!)).toEqual({
      version: 1, homePlaceId: 'home', workOrSchoolPlaceId: null, frequentPlaceId: null,
    });
    expect(readShortcutBook(storage)).toEqual(next);
  });

  it('rejects coordinates, unknown versions and duplicate roles', () => {
    expect(() => parseShortcutBook('{"version":1,"homePlaceId":"home","lat":25}')).toThrow('未知欄位');
    expect(() => parseShortcutBook('{"version":2}')).toThrow('無法讀取');
    expect(() => parseShortcutBook('{"version":1,"homePlaceId":{"lat":25},"workOrSchoolPlaceId":null,"frequentPlaceId":null}')).toThrow('座標');
    const withHome = assignShortcut(emptyShortcutBook(), places, 'homePlaceId', 'home');
    expect(() => assignShortcut(withHome, places, 'workOrSchoolPlaceId', 'home')).toThrow('同一地點');
    expect(() => {
      writeShortcutBook(storage, book('home', 'home', null), places);
    }).toThrow('同一地點');
  });

  it('requires frequent references to retain the frequent category', () => {
    expect(() => assignShortcut(emptyShortcutBook(), places, 'frequentPlaceId', 'home')).toThrow('常去');
    const assigned = assignShortcut(emptyShortcutBook(), places, 'frequentPlaceId', 'cafe');
    expect(resolveShortcuts(assigned, places).find(item => item.role === 'frequentPlaceId')?.status).toBe('ok');
  });

  it('degrades and prunes only dangling references', () => {
    const current = book('home', 'work', 'cafe');
    const withoutWork = places.filter(item => item.id !== 'work');
    expect(resolveShortcuts(current, withoutWork)).toContainEqual({ role: 'workOrSchoolPlaceId', status: 'dangling', place: null });
    expect(pruneShortcutBook(current, withoutWork)).toEqual(book('home', null, 'cafe'));
  });

  it('exports and imports against the same Places without duplicating coordinates', () => {
    const current = book('home', 'work', 'cafe');
    const payload = exportShortcutBook(current);
    expect(shortcutRoles.every(role => Object.hasOwn(current, role))).toBe(true);
    expect(payload).not.toMatch(/lat|lon|coordinate/i);
    expect(importShortcutBook(payload, places)).toEqual(current);
    expect(() => importShortcutBook(payload.replace('home', 'ghost'), places)).toThrow();
  });
});

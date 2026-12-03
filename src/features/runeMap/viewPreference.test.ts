import { describe, expect, it } from 'vitest';
import {
  fallbackCityView, isViewInsideBbox, mapViewKey, parseMapView, parseMapViewBook, readMapViewBook, serializeMapViewBook, writeMapView,
} from './viewPreference';

function memoryStorage(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => data.clear(),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() { return data.size; },
  } as Storage;
}

describe('map view preference', () => {
  it('accepts a valid view and rejects malformed payloads', () => {
    expect(parseMapView({ center: [8.5417, 47.3769], zoom: 12 })).toEqual({ center: [8.5417, 47.3769], zoom: 12 });
    expect(parseMapView(null)).toBeNull();
    expect(parseMapView({ center: [0], zoom: 12 })).toBeNull();
    expect(parseMapView({ center: [0, 0], zoom: 0 })).toBeNull();
    expect(parseMapView({ center: [0, 0], zoom: 30 })).toBeNull();
    expect(parseMapView({ center: [200, 0], zoom: 12 })).toBeNull();
    expect(parseMapView({ center: [0, 90], zoom: 12 })).toBeNull();
    expect(parseMapView({ center: ['0', 0], zoom: 12 })).toBeNull();
    expect(parseMapView({ center: [0, 0], zoom: Number.NaN })).toBeNull();
  });

  it('fails closed on unknown versions and corrupt JSON', () => {
    expect(parseMapViewBook('not json')).toEqual({ version: 1 });
    expect(parseMapViewBook(JSON.stringify({ version: 2, online: { center: [0, 0], zoom: 5 } }))).toEqual({ version: 1 });
    expect(parseMapViewBook(JSON.stringify({ version: 1, online: { center: [0, 0] } }))).toEqual({ version: 1 });
  });

  it('keeps online and offline views apart', () => {
    const storage = memoryStorage();
    writeMapView(storage, 'online', { center: [121.517, 25.047], zoom: 13 });
    const afterOffline = writeMapView(storage, 'offline', { center: [8.5417, 47.3769], zoom: 12 });
    expect(afterOffline).toEqual({
      version: 1,
      online: { center: [121.517, 25.047], zoom: 13 },
      offline: { center: [8.5417, 47.3769], zoom: 12 },
    });
    expect(readMapViewBook(storage)).toEqual(afterOffline);
    expect(JSON.parse(storage.getItem(mapViewKey)!)).toEqual(afterOffline);
  });

  it('never overwrites a valid preference with an invalid write', () => {
    const storage = memoryStorage();
    writeMapView(storage, 'online', { center: [121.517, 25.047], zoom: 13 });
    const before = storage.getItem(mapViewKey);
    expect(writeMapView(storage, 'online', { center: [0, 0], zoom: -2 })).toBeNull();
    expect(storage.getItem(mapViewKey)).toBe(before);
    expect(writeMapView(undefined, 'online', { center: [0, 0], zoom: 5 })).toBeNull();
  });

  it('ignores a corrupt stored payload instead of throwing', () => {
    expect(readMapViewBook(memoryStorage({ [mapViewKey]: '{oops' }))).toEqual({ version: 1 });
    expect(serializeMapViewBook({ version: 1 })).toBe('{"version":1}');
  });

  it('checks coverage membership against a bbox', () => {
    const bbox: [number, number, number, number] = [8.3426, 47.2422, 8.7408, 47.5117];
    expect(isViewInsideBbox({ center: [8.5417, 47.3769], zoom: 12 }, bbox)).toBe(true);
    expect(isViewInsideBbox({ center: [121.517, 25.047], zoom: 12 }, bbox)).toBe(false);
    expect(fallbackCityView.zoom).toBeGreaterThanOrEqual(10);
  });
});

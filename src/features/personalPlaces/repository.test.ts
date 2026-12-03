import { describe, expect, test } from 'vitest';
import { circleFeature } from './geometry';
import { emptyBook, parsePlaceBook, personalPlacesKey, readPlaces, updatePlaces, type Place } from './repository';

const place: Extract<Place, { kind: 'circle' }> = {
  id: 'test', kind: 'circle', title: '熟悉區域', note: '', category: 'frequent', radiusMeters: 250,
  geometry: { type: 'Point', coordinates: [139.76, 35.68] },
  createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z',
};

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  } as Storage;
}

describe('Personal Places', () => {
  test('persists, validates and leaves other data intact', () => {
    const storage = memoryStorage();
    storage.setItem('rune.location.v1', 'unrelated');
    expect(readPlaces(storage)).toEqual(emptyBook);
    const saved = updatePlaces(storage, current => ({ ...current, places: [place] }));
    expect(parsePlaceBook(JSON.stringify(saved))).toEqual(readPlaces(storage));
    expect(() => updatePlaces(storage, current => ({ ...current, places: [place, place] }))).toThrow();
    expect(readPlaces(storage)).toEqual(saved);
    updatePlaces(storage, () => emptyBook);
    expect(readPlaces(storage)).toEqual(emptyBook);
    expect(storage.getItem('rune.location.v1')).toBe('unrelated');
  });

  test('preserves unknown versions and rejects invalid latitude', () => {
    const storage = memoryStorage();
    const raw = '{"version":2,"places":[]}';
    storage.setItem(personalPlacesKey, raw);
    expect(() => updatePlaces(storage, () => emptyBook)).toThrow();
    expect(storage.getItem(personalPlacesKey)).toBe(raw);
    expect(() => parsePlaceBook(JSON.stringify({
      version: 1, places: [{ ...place, geometry: { ...place.geometry, coordinates: [12, 91] } }],
    }))).toThrow();
  });

  test('draws a closed geographic ring with the saved radius', () => {
    const [ring] = circleFeature(place).geometry.coordinates;
    expect(ring).toHaveLength(65);
    expect(ring[0]).toEqual(ring.at(-1));
    const [lng, lat] = ring[0];
    expect(lng).toBeCloseTo(139.76, 10);
    expect((lat - 35.68) * Math.PI / 180 * 6371008.8).toBeCloseTo(250, 5);
  });
});

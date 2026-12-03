export const categories = {
  favorite: '收藏',
  frequent: '常去',
  entrance: '重要入口',
} as const;

export const personalPlacesKey = 'rune.personalPlaces.v1';
export type Coordinate = [longitude: number, latitude: number];
export type Place = {
  id: string;
  title: string;
  note: string;
  category: keyof typeof categories;
  geometry: { type: 'Point'; coordinates: Coordinate };
  createdAt: string;
  updatedAt: string;
} & ({ kind: 'pin' } | { kind: 'circle'; radiusMeters: number });

export type PlaceBook = { version: 1; places: Place[] };
export const emptyBook: PlaceBook = { version: 1, places: [] };

export function parsePlaceBook(json: string): PlaceBook {
  const book = JSON.parse(json) as PlaceBook | null;
  if (book?.version !== 1 || !Array.isArray(book.places)) throw new Error('無法讀取地點版本');
  const ids = new Set<string>();
  for (const place of book.places) {
    const coords = place?.geometry?.coordinates;
    if (!place || typeof place.id !== 'string' || !place.id || ids.has(place.id)
      || typeof place.title !== 'string' || !place.title.trim() || place.title.length > 80
      || typeof place.note !== 'string' || place.note.length > 500
      || !Object.hasOwn(categories, place.category)
      || place.geometry?.type !== 'Point' || !Array.isArray(coords) || coords.length !== 2
      || !coords.every(Number.isFinite) || Math.abs(coords[0]) > 180 || Math.abs(coords[1]) > 85.051129
      || !Number.isFinite(Date.parse(place.createdAt)) || !Number.isFinite(Date.parse(place.updatedAt))
      || (place.kind !== 'pin' && (place.kind !== 'circle' || !Number.isFinite(place.radiusMeters)
        || place.radiusMeters < 10 || place.radiusMeters > 10000))) {
      throw new Error('地點備份含有無效資料');
    }
    ids.add(place.id);
  }
  return book;
}

export function readPlaces(storage: Storage): PlaceBook {
  const raw = storage.getItem(personalPlacesKey);
  return raw === null ? emptyBook : parsePlaceBook(raw);
}

export function updatePlaces(storage: Storage, update: (book: PlaceBook) => PlaceBook) {
  const next = update(readPlaces(storage));
  const payload = JSON.stringify(next);
  parsePlaceBook(payload);
  storage.setItem(personalPlacesKey, payload);
  return next;
}

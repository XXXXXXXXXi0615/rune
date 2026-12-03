/**
 * Rune Map view preference (sidecar).
 *
 * The map must open on the user's chosen city instead of a world view, and a
 * previously chosen view must never be destroyed by a later boot. Online and
 * offline views are kept apart so enabling/disabling the demo offline region
 * cannot overwrite the user's online city.
 *
 * Key: `rune.mapView.v1` (separate from `rune.personalPlaces.v1`).
 */
export const mapViewKey = 'rune.mapView.v1';

export type MapView = { center: [number, number]; zoom: number };
export type MapViewSource = 'online' | 'offline';
export type MapViewBook = { version: 1; online?: MapView; offline?: MapView };

/** City-level first-run view; the only region this build ships offline. */
export const fallbackCityView: MapView = { center: [8.5417, 47.3769], zoom: 12 };

type Bbox = [number, number, number, number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseMapView(value: unknown): MapView | null {
  if (!isRecord(value)) return null;
  const center = value.center;
  const zoom = value.zoom;
  if (!Array.isArray(center) || center.length !== 2) return null;
  if (!center.every(entry => typeof entry === 'number' && Number.isFinite(entry))) return null;
  if (typeof zoom !== 'number' || !Number.isFinite(zoom)) return null;
  const [lng, lat] = center as [number, number];
  if (lng < -180 || lng > 180) return null;
  if (lat < -85.051129 || lat > 85.051129) return null;
  if (zoom < 1 || zoom > 21) return null;
  return { center: [lng, lat], zoom };
}

export function parseMapViewBook(raw: string | null): MapViewBook {
  if (!raw) return { version: 1 };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { version: 1 };
  }
  if (!isRecord(value) || value.version !== 1) return { version: 1 };
  const book: MapViewBook = { version: 1 };
  const online = parseMapView(value.online);
  const offline = parseMapView(value.offline);
  if (online) book.online = online;
  if (offline) book.offline = offline;
  return book;
}

export function readMapViewBook(storage: Storage | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): MapViewBook {
  try {
    return parseMapViewBook(storage?.getItem(mapViewKey) ?? null);
  } catch {
    return { version: 1 };
  }
}

export function serializeMapViewBook(book: MapViewBook): string {
  return JSON.stringify(book);
}

export function writeMapView(
  storage: Storage | undefined,
  source: MapViewSource,
  view: MapView,
): MapViewBook | null {
  const next = parseMapView(view);
  if (!storage || !next) return null;
  try {
    const book = readMapViewBook(storage);
    const merged: MapViewBook = { ...book, version: 1, [source]: next };
    storage.setItem(mapViewKey, serializeMapViewBook(merged));
    return merged;
  } catch {
    return null;
  }
}

export function isViewInsideBbox(view: MapView, bbox: Bbox): boolean {
  const [west, south, east, north] = bbox;
  const [lng, lat] = view.center;
  return lng >= west && lng <= east && lat >= south && lat <= north;
}

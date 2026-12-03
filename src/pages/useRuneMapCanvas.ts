import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import { Map as MapLibre, LngLatBounds, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { circleFeature } from '@/features/personalPlaces/geometry';
import { isFatalMapLoadError } from '@/features/personalPlaces/mapLoadError';
import { prepareOfflineMap, type OfflineRegion } from '@/features/runeMap/offlineMap';
import { fallbackCityView, isViewInsideBbox, readMapViewBook, writeMapView, type MapViewBook } from '@/features/runeMap/viewPreference';
import type { Coordinate, Place } from '@/features/personalPlaces/repository';

const styleUrl = 'https://tiles.openfreemap.org/styles/liberty';
setWorkerUrl(workerUrl);

export type MapTarget = { coordinates: Coordinate; kind: Place['kind'] };
type MapStatus = 'loading' | 'ready' | 'unavailable';
export type MapSource = 'online' | 'offline';
type CanvasOptions = {
  places: Place[];
  selected?: string;
  target?: MapTarget;
  placing?: Place['kind'];
  offlineRegion?: OfflineRegion | null;
  offlinePending?: boolean;
  onSelect: (place: Place, trigger: HTMLElement) => void;
  onLongPress: (position: Coordinate) => void;
};

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Camera for a fresh MapLibre instance.
 *
 * Priority: the saved view for the active source (never destroyed by a later
 * boot) → the saved places' bounds → a city-level fallback. The old behaviour
 * opened on a whole-world view when the user had no places yet.
 */
function initialCamera(
  activeSource: MapSource,
  region: OfflineRegion | null,
  book: MapViewBook,
): { center: [number, number]; zoom: number } | null {
  if (activeSource === 'offline' && region) {
    const saved = book.offline;
    if (saved && isViewInsideBbox(saved, region.bbox)) {
      return { center: saved.center, zoom: Math.min(Math.max(saved.zoom, region.minZoom), region.maxZoom) };
    }
    return { center: region.center, zoom: Math.min(13, region.maxZoom) };
  }
  if (book.online) return { center: book.online.center, zoom: book.online.zoom };
  return null;
}

export function useRuneMapCanvas(viewport: RefObject<HTMLDivElement | null>, options: CanvasOptions) {
  const map = useRef<MapLibre>(null);
  const current = useRef(options);
  useLayoutEffect(() => { current.current = options; }, [options]);
  const [mapStatus, setMapStatus] = useState<MapStatus>('loading');
  const [mapSource, setMapSource] = useState<MapSource>('online');
  const [attempt, setAttempt] = useState(0);
  const press = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef<{ x: number; y: number; id: number } | undefined>(undefined);
  const markers = useRef(new Map<string, Marker>());
  const { places, selected, target, offlineRegion, offlinePending } = options;
  const status = offlinePending ? 'loading' : mapStatus;
  const source = offlinePending ? 'offline' : mapSource;

  useEffect(() => {
    const container = viewport.current;
    if (!container) return;
    let active = true;
    let instance: MapLibre | null = null;
    const activeMarkers = markers.current;
    const savedBounds = new LngLatBounds();
    for (const place of current.current.places) savedBounds.extend(place.geometry.coordinates);
    const verticalPadding = Math.min(132, Math.floor(container.clientHeight * .22));
    const savedView = readMapViewBook();
    const createMap = (style: string | Record<string, unknown>, activeSource: MapSource): (() => void) | undefined => {
      if (!active) return;
      const camera = initialCamera(activeSource, current.current.offlineRegion ?? null, savedView);
      const framing = camera
        ? { center: camera.center, zoom: camera.zoom }
        : savedBounds.isEmpty()
          ? { center: fallbackCityView.center, zoom: fallbackCityView.zoom }
          : {
            bounds: savedBounds,
            fitBoundsOptions: { maxZoom: 15, padding: { top: verticalPadding, bottom: verticalPadding, left: 32, right: 52 } },
          };
      try {
        instance = new MapLibre({
          container,
          style: style as never,
          ...framing,
          minZoom: 1,
          maxZoom: 21,
          maxPitch: 0,
          dragRotate: false,
          attributionControl: { compact: true },
        });
      } catch {
        setMapStatus('unavailable');
        return;
      }
      map.current = instance;
      const created = instance;
      const persistView = () => {
        const center = created.getCenter();
        writeMapView(
          typeof localStorage === 'undefined' ? undefined : localStorage,
          activeSource,
          { center: [center.lng, center.lat], zoom: created.getZoom() },
        );
      };
      created.on('moveend', persistView);
      setMapSource(activeSource);
      instance.touchZoomRotate.disableRotation();
      let loaded = false;
      let failed = false;
      const timeout = window.setTimeout(() => { failed = true; setMapStatus('unavailable'); }, activeSource === 'offline' ? 22000 : 12000);
      const resize = new ResizeObserver(() => instance?.resize());
      resize.observe(container);

      instance.on('load', () => {
        window.clearTimeout(timeout);
        loaded = true;
        if (failed || !instance) return;
        const region = current.current.offlineRegion;
        if (activeSource === 'offline' && region) {
          const [west, south, east, north] = region.bbox;
          instance.addSource('offline-coverage', {
            type: 'geojson',
            data: {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] },
            },
          });
          instance.addLayer({ id: 'offline-coverage-outline', type: 'line', source: 'offline-coverage',
            paint: { 'line-color': '#3f6f99', 'line-width': 1.6, 'line-opacity': 0.7, 'line-dasharray': [2, 2] } });
        }
        instance.addSource('personal-circles', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        instance.addLayer({ id: 'personal-circle-fill', type: 'fill', source: 'personal-circles',
          paint: { 'fill-color': '#7356a7', 'fill-opacity': 0.19 } });
        instance.addLayer({ id: 'personal-circle-line', type: 'line', source: 'personal-circles',
          paint: { 'line-color': '#7356a7', 'line-width': 2 } });
        setMapStatus('ready');
      });
      instance.on('error', event => {
        // MapLibre reports tile failures through the same general error event as
        // fatal style/worker failures. A missing startup tile must not discard an
        // otherwise usable map; MapLibre will repaint and finish loading it.
        if (!loaded && isFatalMapLoadError(event)) { failed = true; window.clearTimeout(timeout); setMapStatus('unavailable'); }
      });
      const canvas = instance.getCanvas();
      canvas.setAttribute('aria-label', '地圖，可用方向鍵平移及加減鍵縮放');
      const onContextLost = () => { failed = true; setMapStatus('unavailable'); };
      canvas.addEventListener('webglcontextlost', onContextLost);
      return () => {
        resize.disconnect();
        window.clearTimeout(timeout);
        created.off('moveend', persistView);
        canvas.removeEventListener('webglcontextlost', onContextLost);
      };
    };

    let cleanup: (() => void) | undefined;
    if (offlinePending) return;
    if (!offlineRegion) {
      cleanup = createMap(styleUrl, 'online') ?? undefined;
    } else {
      void prepareOfflineMap(offlineRegion).then(prepared => {
        cleanup = createMap(prepared.style, 'offline') ?? undefined;
      }).catch(() => { if (active) setMapStatus('unavailable'); });
    }
    return () => {
      active = false;
      cleanup?.();
      window.clearTimeout(press.current);
      activeMarkers.forEach(marker => marker.remove());
      activeMarkers.clear();
      instance?.remove();
      map.current = null;
    };
  }, [attempt, viewport, offlineRegion, offlinePending]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || status !== 'ready') return;
    const ids = new Set(places.map(place => place.id));
    for (const [id, marker] of markers.current) {
      if (ids.has(id)) continue;
      marker.remove();
      markers.current.delete(id);
    }
    for (const place of places) {
      let marker = markers.current.get(place.id);
      if (!marker) {
        const button = document.createElement('button');
        button.className = 'rune-map-marker';
        button.type = 'button';
        const glyph = document.createElement('span');
        glyph.setAttribute('aria-hidden', 'true');
        button.append(glyph);
        button.addEventListener('click', () => {
          const chosen = current.current.places.find(item => item.id === place.id);
          if (chosen) current.current.onSelect(chosen, button);
        });
        marker = new Marker({ element: button }).setLngLat(place.geometry.coordinates).addTo(instance);
        markers.current.set(place.id, marker);
      }
      const button = marker.getElement();
      button.dataset.kind = place.kind;
      button.dataset.category = place.category;
      button.setAttribute('aria-label', place.title);
      button.setAttribute('aria-pressed', String(place.id === selected));
      marker.setLngLat(place.geometry.coordinates);
    }
    const sourceInstance = instance.getSource('personal-circles') as GeoJSONSource | undefined;
    void sourceInstance?.setData({ type: 'FeatureCollection', features: places.flatMap(place => place.kind === 'circle' ? [circleFeature(place)] : []) });
  }, [attempt, places, selected, status]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || status !== 'ready' || !target) return;
    const dot = document.createElement('span');
    dot.className = 'rune-map-map-dot';
    dot.setAttribute('aria-hidden', 'true');
    const marker = new Marker({ element: dot }).setLngLat(target.coordinates).addTo(instance);
    return () => { marker.remove(); };
  }, [attempt, target, status]);

  function cancelPress() {
    clearTimeout(press.current);
    start.current = undefined;
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    cancelPress();
    if (status !== 'ready' || options.placing || options.target || !event.isPrimary
      || event.button !== 0 || !(event.target instanceof HTMLCanvasElement)) return;
    const { clientX: x, clientY: y, pointerId: id } = event;
    start.current = { x, y, id };
    const bounds = event.currentTarget.getBoundingClientRect();
    press.current = setTimeout(() => {
      const point = map.current?.unproject([x - bounds.left, y - bounds.top]).wrap();
      if (point) current.current.onLongPress([point.lng, Math.max(-85.051129, Math.min(85.051129, point.lat))]);
      cancelPress();
    }, 550);
  }

  return {
    status,
    source,
    gestures: {
      onPointerDown,
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        const origin = start.current;
        if (origin?.id === event.pointerId && Math.hypot(origin.x - event.clientX, origin.y - event.clientY) > 8) cancelPress();
      },
      onPointerUp: cancelPress,
      onPointerCancel: cancelPress,
      onPointerLeave: cancelPress,
      onContextMenu: (event: MouseEvent<HTMLDivElement>) => { if (event.target instanceof HTMLCanvasElement) event.preventDefault(); },
    },
    focusPlace(place: Place, preview: boolean) {
      const instance = map.current;
      if (!instance || status !== 'ready') return;
      const duration = reducedMotion() ? 0 : 440;
      requestAnimationFrame(() => {
        if (map.current !== instance) return;
        instance.resize();
        const height = instance.getContainer().clientHeight;
        const top = Math.min(78, Math.floor(height * .17));
        const bottom = Math.min(preview ? 218 : 81, Math.floor(height * .43));
        if (place.kind === 'circle') {
          const bounds = new LngLatBounds();
          for (const coordinate of circleFeature(place).geometry.coordinates[0]) bounds.extend(coordinate as Coordinate);
          instance.fitBounds(bounds, { padding: { top, bottom, left: 26, right: 26 }, maxZoom: 17, duration });
        } else {
          const offset: [number, number] = [0, (top - bottom) / 2];
          instance.easeTo({ center: place.geometry.coordinates, zoom: Math.max(instance.getZoom(), 15), offset, duration });
        }
      });
    },
    getCenter() {
      const point = map.current?.getCenter().wrap();
      const coordinate: Coordinate | undefined = point && [point.lng, Math.max(-85.051129, Math.min(85.051129, point.lat))];
      return coordinate;
    },
    getMap() { return map.current; },
    centerMap(center: [number, number], zoom: number) {
      const instance = map.current;
      if (instance) instance.easeTo({ center, zoom, duration: reducedMotion() ? 0 : 350 });
    },
    retry() {
      setMapStatus('loading');
      setAttempt(value => value + 1);
    },
    zoom(delta: number) {
      const instance = map.current;
      if (instance) instance.easeTo({ zoom: instance.getZoom() + delta, duration: reducedMotion() ? 0 : 220 });
    },
  };
}

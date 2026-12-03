import type { Feature, Polygon } from 'geojson';
import type { Coordinate, Place } from './repository';

export function circleFeature(place: Extract<Place, { kind: 'circle' }>): Feature<Polygon> {
  const radians = Math.PI / 180;
  const [lng, lat] = place.geometry.coordinates.map(value => value * radians);
  const distance = place.radiusMeters / 6371008.8;
  const ring: Coordinate[] = [];
  for (let step = 0; step < 64; step++) {
    const bearing = step * Math.PI / 32;
    const endLat = Math.asin(Math.sin(lat) * Math.cos(distance)
      + Math.cos(lat) * Math.sin(distance) * Math.cos(bearing));
    const endLng = lng + Math.atan2(Math.sin(bearing) * Math.sin(distance) * Math.cos(lat),
      Math.cos(distance) - Math.sin(lat) * Math.sin(endLat));
    ring.push([endLng / radians, endLat / radians]);
  }
  ring.push(ring[0]);
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: place.id } };
}

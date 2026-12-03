import { describe, expect, it } from 'vitest';
import {
  createGeofenceState, distanceMeters, isFixStale, reduceLocationFix, reduceLocationFixes,
  type GeofenceRule, type LocationFix,
} from './geofence';

const CENTER = { lat: 47.3769, lon: 8.5417 };
const METRES_PER_DEGREE_LAT = 111_195;

function fixAt(distanceM: number, seconds: number, accuracyM = 10): LocationFix {
  return {
    lat: CENTER.lat + distanceM / METRES_PER_DEGREE_LAT,
    lon: CENTER.lon,
    accuracyM,
    capturedAt: 1_000_000 + seconds * 1000,
    receivedAt: 1_000_000 + seconds * 1000,
    source: 'synthetic',
  };
}

const baseRule: GeofenceRule = { id: 'home', center: CENTER, radiusM: 200, hysteresisM: 10 };

describe('location runtime — deterministic geofence engine (synthetic)', () => {
  it('emits ENTER once when the fix crosses the hysteresis-adjusted radius', () => {
    const { events } = reduceLocationFixes([fixAt(500, 0), fixAt(210, 60), fixAt(150, 120)], [baseRule]);
    expect(events.map(event => event.kind)).toEqual(['ENTER']);
    expect(events[0].fenceId).toBe('home');
    expect(events[0].distanceM).toBeCloseTo(150, 0);
  });

  it('keeps EXIT inside the dead-band and only fires beyond radius + hysteresis', () => {
    const { events } = reduceLocationFixes(
      [fixAt(150, 0), fixAt(205, 60), fixAt(230, 120)],
      [baseRule],
    );
    expect(events.map(event => event.kind)).toEqual(['ENTER', 'EXIT']);
  });

  it('does not flap when fixes jitter across the boundary band', () => {
    const { events } = reduceLocationFixes(
      [fixAt(150, 0), fixAt(195, 60), fixAt(205, 120), fixAt(197, 180), fixAt(190, 240)],
      [baseRule],
    );
    expect(events.map(event => event.kind)).toEqual(['ENTER']);
  });

  it('emits DWELL once after continuous presence', () => {
    const rule: GeofenceRule = { ...baseRule, dwellMs: 300_000 };
    const { events } = reduceLocationFixes(
      [fixAt(150, 0), fixAt(140, 60), fixAt(145, 300), fixAt(140, 360)],
      [rule],
    );
    expect(events.map(event => event.kind)).toEqual(['ENTER', 'DWELL']);
  });

  it('ignores fixes that are too inaccurate to trust', () => {
    const rule: GeofenceRule = { ...baseRule, maxAccuracyM: 100 };
    const poor = reduceLocationFixes([fixAt(100, 0, 250)], [rule]);
    expect(poor.events).toEqual([]);
    const recovered = reduceLocationFixes([fixAt(100, 0, 250), fixAt(150, 60, 10)], [rule]);
    expect(recovered.events.map(event => event.kind)).toEqual(['ENTER']);
  });

  it('rejects an implausible GPS jump instead of firing EXIT', () => {
    const result = reduceLocationFixes([fixAt(150, 0), fixAt(150_000, 1)], [baseRule]);
    expect(result.events.map(event => event.kind)).toEqual(['ENTER']);
    expect(result.events.some(event => event.kind === 'EXIT')).toBe(false);
    expect(result.ignored).toContain('implausible-speed');
  });

  it('suppresses repeated notifications inside the cooldown window', () => {
    const rule: GeofenceRule = { ...baseRule, cooldownMs: 60_000 };
    const { events } = reduceLocationFixes([fixAt(150, 0), fixAt(300, 30), fixAt(150, 90)], [rule]);
    expect(events.map(event => `${event.kind}@${event.at}`)).toEqual([
      `ENTER@${1_000_000}`,
      `ENTER@${1_090_000}`,
    ]);
  });

  it('never repeats an event for the same fix (replay safety)', () => {
    let state = createGeofenceState();
    const fix = fixAt(150, 0);
    const first = reduceLocationFix(state, fix, [baseRule]);
    state = first.state;
    expect(first.events).toHaveLength(1);
    const replay = reduceLocationFix(state, fix, [baseRule]);
    expect(replay.events).toEqual([]);
    expect(replay.ignored).toBe('out-of-order');
    expect(first.events[0].dedupeKey).toBe('home|ENTER|1000000');
  });

  it('stops producing events after the rule expires', () => {
    const rule: GeofenceRule = { ...baseRule, expiresAt: 1_001_000 };
    const { events } = reduceLocationFixes([fixAt(150, 5)], [rule]);
    expect(events).toEqual([]);
  });

  it('drops stale fixes instead of treating them as current', () => {
    const stale = fixAt(150, 0);
    expect(isFixStale(stale, stale.capturedAt + 600_000)).toBe(true);
    const result = reduceLocationFixes([stale], [baseRule], { now: stale.capturedAt + 600_000 });
    expect(result.events).toEqual([]);
    expect(result.ignored).toContain('stale-fix');
  });

  it('is deterministic for offline replay', () => {
    const sequence = [fixAt(500, 0), fixAt(150, 60), fixAt(260, 120), fixAt(150, 180)];
    const first = reduceLocationFixes(sequence, [baseRule]);
    const second = reduceLocationFixes(sequence, [baseRule]);
    expect(second.events).toEqual(first.events);
    expect(second.state).toEqual(first.state);
  });

  it('computes great-circle distance', () => {
    const oneDegree = distanceMeters({ lat: 0, lon: 0 }, { lat: 1, lon: 0 });
    expect(oneDegree).toBeGreaterThan(110_000);
    expect(oneDegree).toBeLessThan(112_500);
    expect(distanceMeters(CENTER, CENTER)).toBe(0);
  });
});

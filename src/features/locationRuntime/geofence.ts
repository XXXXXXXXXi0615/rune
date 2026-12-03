/**
 * Location Runtime — deterministic geofence engine (PROTOTYPE / RESEARCH ONLY).
 *
 * This module is intentionally NOT imported by any route, store, component or
 * agent. It exists to prove the rule set behind the "arrive / leave" proposal
 * with synthetic data:
 *
 *  - one-shot and foreground fixes are just `LocationFix` values;
 *  - transitions are decided locally, never by an LLM and never by polling;
 *  - accuracy gates, jump filtering, hysteresis, cooldown, dedupe and expiry
 *    are all pure functions of (state, fix, rules, clock).
 *
 * No I/O, no timers, no network, no storage, no permission calls.
 */

export type LatLon = { lat: number; lon: number };

export type LocationSource = 'foreground' | 'background' | 'manual' | 'synthetic';

export interface LocationFix {
  lat: number;
  lon: number;
  /** Horizontal accuracy in metres (1σ). Mandatory: a fix without it is unusable. */
  accuracyM: number;
  /** When the device produced the fix (ms since epoch). */
  capturedAt: number;
  /** When the runtime received it (ms since epoch). */
  receivedAt: number;
  source: LocationSource;
}

export interface GeofenceRule {
  id: string;
  center: LatLon;
  radiusM: number;
  /** Boundary dead-band in metres (default 10). */
  hysteresisM?: number;
  /** Continuous-inside duration before DWELL (default 5 min, 0 disables). */
  dwellMs?: number;
  /** Minimum gap between two ENTER/EXIT notifications for this fence (default 60 s). */
  cooldownMs?: number;
  /** Fixes worse than this accuracy never change this fence (default 100 m). */
  maxAccuracyM?: number;
  /** Rule stops producing events after this instant (ms epoch). */
  expiresAt?: number;
}

export type GeofenceEventKind = 'ENTER' | 'EXIT' | 'DWELL';

export interface GeofenceEvent {
  id: string;
  fenceId: string;
  kind: GeofenceEventKind;
  at: number;
  fixCapturedAt: number;
  distanceM: number;
  /** Stable key for de-duplicating replayed fixes or repeated notifications. */
  dedupeKey: string;
}

interface FenceState {
  inside: boolean;
  enteredAt: number | null;
  dwellEmitted: boolean;
  /** Last ENTER/EXIT notification for this fence (cooldown is fence-wide). */
  lastTransitionAt: number | null;
}

export interface GeofenceState {
  fences: Record<string, FenceState>;
  lastAcceptedFix: LocationFix | null;
  seenEvents: string[];
}

export type IgnoredReason =
  | 'invalid-fix'
  | 'stale-fix'
  | 'out-of-order'
  | 'implausible-speed';

export interface EngineOptions {
  /** Clock used for staleness. Defaults to the fix's receivedAt. */
  now?: number;
  /** A fix older than this is dropped (default 2 min). */
  maxFixAgeMs?: number;
  /** Above this implied speed the fix is treated as a GPS jump (default 55 m/s). */
  maxSpeedMps?: number;
  /** Extra metres of slack on top of the reported accuracy (default 50). */
  speedSlackM?: number;
}

export interface ReduceResult {
  state: GeofenceState;
  events: GeofenceEvent[];
  ignored?: IgnoredReason;
}

const EARTH_RADIUS_M = 6_371_008.8;
const MAX_SEEN_EVENTS = 128;

export function createGeofenceState(): GeofenceState {
  return { fences: {}, lastAcceptedFix: null, seenEvents: [] };
}

export function distanceMeters(a: LatLon, b: LatLon): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isFixValid(fix: LocationFix): boolean {
  return Number.isFinite(fix.lat)
    && Number.isFinite(fix.lon)
    && fix.lat >= -90 && fix.lat <= 90
    && fix.lon >= -180 && fix.lon <= 180
    && Number.isFinite(fix.accuracyM) && fix.accuracyM >= 0
    && Number.isFinite(fix.capturedAt) && fix.capturedAt > 0
    && Number.isFinite(fix.receivedAt);
}

export function isFixStale(fix: LocationFix, now: number, maxFixAgeMs = 120_000): boolean {
  return now - fix.capturedAt > maxFixAgeMs;
}

function fenceState(state: GeofenceState, id: string): FenceState {
  return state.fences[id] ?? { inside: false, enteredAt: null, dwellEmitted: false, lastTransitionAt: null };
}

function eventKey(fenceId: string, kind: GeofenceEventKind, capturedAt: number): string {
  return `${fenceId}|${kind}|${capturedAt}`;
}

/**
 * Apply one fix to every rule. Pure: the same (state, fix, rules, options)
 * always produces the same result — this is what makes offline replay safe.
 */
export function reduceLocationFix(
  state: GeofenceState,
  fix: LocationFix,
  rules: readonly GeofenceRule[],
  options: EngineOptions = {},
): ReduceResult {
  if (!isFixValid(fix)) return { state, events: [], ignored: 'invalid-fix' };

  const now = options.now ?? fix.receivedAt;
  if (isFixStale(fix, now, options.maxFixAgeMs ?? 120_000)) {
    return { state, events: [], ignored: 'stale-fix' };
  }

  const previous = state.lastAcceptedFix;
  if (previous) {
    const elapsedMs = fix.capturedAt - previous.capturedAt;
    if (elapsedMs <= 0) return { state, events: [], ignored: 'out-of-order' };
    const moved = distanceMeters(previous, fix);
    const allowed = (options.maxSpeedMps ?? 55) * (elapsedMs / 1000)
      + Math.max(previous.accuracyM, fix.accuracyM)
      + (options.speedSlackM ?? 50);
    if (moved > allowed) return { state, events: [], ignored: 'implausible-speed' };
  }

  const events: GeofenceEvent[] = [];
  const fences: Record<string, FenceState> = { ...state.fences };
  let seenEvents = state.seenEvents;

  for (const rule of rules) {
    if (rule.expiresAt !== undefined && fix.capturedAt > rule.expiresAt) continue;
    if (fix.accuracyM > (rule.maxAccuracyM ?? 100)) continue;

    const current = fenceState(state, rule.id);
    const distance = distanceMeters(rule.center, fix);
    const hysteresis = Math.max(0, rule.hysteresisM ?? 10);
    const enterAt = Math.max(0, rule.radiusM - hysteresis);
    const exitAt = rule.radiusM + hysteresis;
    const inside = current.inside ? distance < exitAt : distance <= enterAt;
    const next: FenceState = { ...current };

    if (inside !== current.inside) {
      const kind: GeofenceEventKind = inside ? 'ENTER' : 'EXIT';
      const cooldown = rule.cooldownMs ?? 60_000;
      const dedupeKey = eventKey(rule.id, kind, fix.capturedAt);
      const suppressed = (current.lastTransitionAt !== null && fix.capturedAt - current.lastTransitionAt < cooldown)
        || seenEvents.includes(dedupeKey);
      if (!suppressed) {
        events.push({
          id: `${rule.id}-${kind}-${fix.capturedAt}`,
          fenceId: rule.id,
          kind,
          at: fix.capturedAt,
          fixCapturedAt: fix.capturedAt,
          distanceM: Math.round(distance * 10) / 10,
          dedupeKey,
        });
        seenEvents = [...seenEvents, dedupeKey].slice(-MAX_SEEN_EVENTS);
        next.lastTransitionAt = fix.capturedAt;
      }
    }

    next.inside = inside;
    next.enteredAt = inside ? (current.inside ? current.enteredAt : fix.capturedAt) : null;
    next.dwellEmitted = inside ? current.dwellEmitted : false;

    const dwellMs = rule.dwellMs ?? 300_000;
    if (inside && dwellMs > 0 && !next.dwellEmitted && next.enteredAt !== null
      && fix.capturedAt - next.enteredAt >= dwellMs) {
      const kind: GeofenceEventKind = 'DWELL';
      const dedupeKey = eventKey(rule.id, kind, fix.capturedAt);
      if (!seenEvents.includes(dedupeKey)) {
        events.push({
          id: `${rule.id}-${kind}-${fix.capturedAt}`,
          fenceId: rule.id,
          kind,
          at: fix.capturedAt,
          fixCapturedAt: fix.capturedAt,
          distanceM: Math.round(distance * 10) / 10,
          dedupeKey,
        });
        seenEvents = [...seenEvents, dedupeKey].slice(-MAX_SEEN_EVENTS);
        next.dwellEmitted = true;
      }
    }

    fences[rule.id] = next;
  }

  return { state: { fences, lastAcceptedFix: fix, seenEvents }, events };
}

/** Convenience for a full sequence (used by the synthetic proof). */
export function reduceLocationFixes(
  fixes: readonly LocationFix[],
  rules: readonly GeofenceRule[],
  options: EngineOptions = {},
): { events: GeofenceEvent[]; state: GeofenceState; ignored: IgnoredReason[] } {
  let state = createGeofenceState();
  const events: GeofenceEvent[] = [];
  const ignored: IgnoredReason[] = [];
  for (const fix of fixes) {
    const result = reduceLocationFix(state, fix, rules, { now: options.now ?? fix.receivedAt, ...options });
    state = result.state;
    events.push(...result.events);
    if (result.ignored) ignored.push(result.ignored);
  }
  return { events, state, ignored };
}

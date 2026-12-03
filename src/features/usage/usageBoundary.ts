import { toLocalDateString, isLocalDateKey, parseLocalDateKey } from '@/utils/date';
import type { UsageLockSettings } from '@/types/usage';

export const USAGE_CHECKPOINT_MS = 15_000;
export type ExtensionReason = 'save-submit' | 'necessary-communication' | 'emergency';
export const EXTENSION_REASONS: ExtensionReason[] = ['save-submit', 'necessary-communication', 'emergency'];
export interface BoundaryRules {
  dailyLimitMinutes: number | null;
  continuousLimitMinutes: number | null;
  breakMinutes: number;
  lateNightBoundary: { startMinute: number; endMinute: number } | null;
  emergencyExtensionPolicy: { enabled: boolean; minutes: 15; maxPerDay: 1; confirmationSeconds: 30 };
  ruleVersion: number;
}
export type BoundaryRuleInput = Omit<BoundaryRules, 'ruleVersion'>;
export interface BoundaryState {
  rules: BoundaryRules;
  pendingRuleChange: { rules: BoundaryRuleInput; requestedAt: number; effectiveLocalDate: string } | null;
  episode: { id: string; accruedMs: number; activeSince: number | null };
  breakState: { required: boolean; startedAt: number | null; until: number | null };
  extension: { dateKey: string; grantedAt: number | null; expiresAt: number; reason: ExtensionReason | null; source: 'boundary' | 'legacy-retired'; used: true } | null;
  extensionRequest: { id: string; dateKey: string; requestedAt: number; confirmAfter: number; reason: ExtensionReason } | null;
  extensionHistory: NonNullable<BoundaryState['extension']>[];
  legacy: Record<string, unknown> | null;
  transitions: { daily: { key: string; level: number } | null; continuous: { key: string; level: number } | null };
  clock: { lastAcceptedAt: number; localDate: string; integrity: 'ok' | 'clock-anomaly' };
  checkpoint: { confirmedAt: number; active: boolean; unknownInterval: { since: number; observedAt: number } | null };
}
export const object = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const limit = (v: unknown) => v === null || typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 1440;
const stamp = (v: unknown) => v === null || finite(v);
export function validRules(v: unknown): v is BoundaryRuleInput {
  if (!object(v) || !limit(v.dailyLimitMinutes) || !limit(v.continuousLimitMinutes) || !limit(v.breakMinutes) || v.breakMinutes === null) return false;
  const night = v.lateNightBoundary;
  if (night !== null && (!object(night) || !Number.isInteger(night.startMinute) || !Number.isInteger(night.endMinute) || night.startMinute < 0 || night.endMinute < 0 || night.startMinute >= 1440 || night.endMinute >= 1440 || night.startMinute === night.endMinute)) return false;
  const ext = v.emergencyExtensionPolicy;
  return object(ext) && typeof ext.enabled === 'boolean' && ext.minutes === 15 && ext.maxPerDay === 1 && ext.confirmationSeconds === 30;
}
function validExtension(v: unknown): v is NonNullable<BoundaryState['extension']> {
  return object(v) && isLocalDateKey(v.dateKey) && stamp(v.grantedAt) && finite(v.expiresAt) && v.used === true
    && (v.source === 'boundary' ? finite(v.grantedAt) && EXTENSION_REASONS.includes(v.reason) && v.expiresAt >= v.grantedAt && v.expiresAt <= v.grantedAt + 900_000 : v.source === 'legacy-retired' && v.reason === null);
}
export function validBoundary(v: unknown): v is BoundaryState {
  if (!object(v) || !object(v.rules) || !Number.isInteger(v.rules.ruleVersion) || v.rules.ruleVersion < 1 || !validRules(v.rules)) return false;
  const p = v.pendingRuleChange, e = v.episode, b = v.breakState, c = v.clock, cp = v.checkpoint, r = v.extensionRequest;
  return (p === null || object(p) && validRules(p.rules) && finite(p.requestedAt) && isLocalDateKey(p.effectiveLocalDate) && p.effectiveLocalDate > toLocalDateString(new Date(p.requestedAt)))
    && object(e) && typeof e.id === 'string' && !!e.id && finite(e.accruedMs) && stamp(e.activeSince)
    && object(b) && typeof b.required === 'boolean' && stamp(b.startedAt) && stamp(b.until) && (!b.required ? b.startedAt === null && b.until === null : finite(b.startedAt) && finite(b.until) && b.until >= b.startedAt)
    && (v.extension === null || validExtension(v.extension))
    && (r === null || object(r) && typeof r.id === 'string' && isLocalDateKey(r.dateKey) && finite(r.requestedAt) && r.confirmAfter === r.requestedAt + 30_000 && EXTENSION_REASONS.includes(r.reason))
    && Array.isArray(v.extensionHistory) && v.extensionHistory.every(validExtension)
    && (v.legacy === null || object(v.legacy))
    && object(c) && finite(c.lastAcceptedAt) && isLocalDateKey(c.localDate) && ['ok', 'clock-anomaly'].includes(c.integrity)
    && object(cp) && finite(cp.confirmedAt) && typeof cp.active === 'boolean' && (cp.unknownInterval === null || object(cp.unknownInterval) && finite(cp.unknownInterval.since) && finite(cp.unknownInterval.observedAt))
    && object(v.transitions) && [v.transitions.daily, v.transitions.continuous].every(t => t === null || object(t) && typeof t.key === 'string' && [0, 50, 75, 90, 100].includes(t.level));
}
export function initialBoundary(now: number, legacySettings?: UsageLockSettings): BoundaryState {
  return {
    rules: { dailyLimitMinutes: legacySettings?.enabled ? legacySettings.dailyLimitMinutes : null, continuousLimitMinutes: null, breakMinutes: 15, lateNightBoundary: null,
      emergencyExtensionPolicy: { enabled: legacySettings?.allowTemporaryExtension ?? false, minutes: 15, maxPerDay: 1, confirmationSeconds: 30 }, ruleVersion: 1 },
    pendingRuleChange: null, episode: { id: crypto.randomUUID(), accruedMs: 0, activeSince: null }, breakState: { required: false, startedAt: null, until: null },
    extension: null, extensionRequest: null, extensionHistory: [], legacy: null, transitions: { daily: null, continuous: null },
    clock: { lastAcceptedAt: now, localDate: toLocalDateString(new Date(now)), integrity: 'ok' }, checkpoint: { confirmedAt: now, active: false, unknownInterval: null },
  };
}
export function lockPresentation(rules: BoundaryRules): UsageLockSettings {
  return { enabled: rules.dailyLimitMinutes !== null, dailyLimitMinutes: rules.dailyLimitMinutes ?? 120, allowTemporaryExtension: rules.emergencyExtensionPolicy.enabled };
}
export function nextLocalDate(now: number) { const date = new Date(now); date.setDate(date.getDate() + 1); return toLocalDateString(date); }
export function localMidnightAfter(dateKey: string) { const date = parseLocalDateKey(dateKey); date.setDate(date.getDate() + 1); return +date; }
export function nightContains(night: BoundaryRules['lateNightBoundary'], minute: number) {
  return !!night && (night.startMinute < night.endMinute ? minute >= night.startMinute && minute < night.endMinute : minute >= night.startMinute || minute < night.endMinute);
}
/** Mixed requests apply their stricter dimensions now, and queue the complete target. */
export function changeRules(boundary: BoundaryState, target: BoundaryRuleInput, now: number): BoundaryState {
  target = { dailyLimitMinutes: target.dailyLimitMinutes, continuousLimitMinutes: target.continuousLimitMinutes, breakMinutes: target.breakMinutes, lateNightBoundary: target.lateNightBoundary, emergencyExtensionPolicy: target.emergencyExtensionPolicy };
  const old = boundary.rules;
  const stricterLimit = (a: number | null, b: number | null) => (b ?? Infinity) < (a ?? Infinity) ? b : a;
  const next: BoundaryRules = { ...old, dailyLimitMinutes: stricterLimit(old.dailyLimitMinutes, target.dailyLimitMinutes), continuousLimitMinutes: stricterLimit(old.continuousLimitMinutes, target.continuousLimitMinutes),
    breakMinutes: Math.max(old.breakMinutes, target.breakMinutes), emergencyExtensionPolicy: { ...old.emergencyExtensionPolicy, enabled: old.emergencyExtensionPolicy.enabled && target.emergencyExtensionPolicy.enabled } };
  // An interval shift that both adds/removes minutes stays pending as a whole.
  const coversOld = Array.from({ length: 1440 }, (_, minute) => !nightContains(old.lateNightBoundary, minute) || nightContains(target.lateNightBoundary, minute)).every(Boolean);
  if (coversOld) next.lateNightBoundary = target.lateNightBoundary;
  const input = ({ ruleVersion: _version, ...rules }: BoundaryRules): BoundaryRuleInput => rules;
  const changed = JSON.stringify(input(next)) !== JSON.stringify(input(old));
  if (changed) next.ruleVersion++;
  return { ...boundary, rules: next, pendingRuleChange: JSON.stringify(input(next)) === JSON.stringify(target) ? null : { rules: target, requestedAt: now, effectiveLocalDate: nextLocalDate(now) },
    breakState: boundary.breakState.required ? { ...boundary.breakState, until: Math.max(boundary.breakState.until!, boundary.breakState.startedAt! + next.breakMinutes * 60_000) } : boundary.breakState };
}
export function reconcileBoundary(boundary: BoundaryState, now: number, dailyMs: number): BoundaryState {
  const date = toLocalDateString(new Date(now));
  if (now < boundary.clock.lastAcceptedAt || date < boundary.clock.localDate || boundary.clock.integrity !== 'ok') return { ...boundary, clock: { ...boundary.clock, integrity: 'clock-anomaly' } };
  let next = { ...boundary, clock: { ...boundary.clock, lastAcceptedAt: now, localDate: date } };
  const pending = next.pendingRuleChange;
  if (pending && date >= pending.effectiveLocalDate) next = { ...next, rules: { ...pending.rules, ruleVersion: next.rules.ruleVersion + 1 }, pendingRuleChange: null };
  if (next.breakState.required && now >= next.breakState.until!) next = { ...next, breakState: { required: false, startedAt: null, until: null }, episode: { id: crypto.randomUUID(), accruedMs: 0, activeSince: null } };
  if (!next.breakState.required && next.rules.continuousLimitMinutes !== null && next.episode.accruedMs >= next.rules.continuousLimitMinutes * 60_000) next = { ...next, breakState: { required: true, startedAt: now, until: now + next.rules.breakMinutes * 60_000 }, episode: { ...next.episode, activeSince: null } };
  const level = (used: number, max: number | null) => max === null ? 0 : [100, 90, 75, 50].find(l => used >= max * 60000 * l / 100) ?? 0;
  const transition = (old: { key: string; level: number } | null, key: string, reached: number) => ({ key, level: old?.key === key ? Math.max(old.level, reached) : reached });
  return { ...next, transitions: {
    daily: transition(next.transitions.daily, `${date}:${next.rules.ruleVersion}`, level(dailyMs, next.rules.dailyLimitMinutes)),
    continuous: transition(next.transitions.continuous, `${date}:${next.rules.ruleVersion}:${next.episode.id}`, level(next.episode.accruedMs, next.rules.continuousLimitMinutes)),
  } };
}
export function boundaryDecision(boundary: BoundaryState, dailyMs: number, now: number) {
  if (boundary.clock.integrity !== 'ok') return 'integrity-unavailable' as const;
  if (boundary.breakState.required && now < boundary.breakState.until!) return 'break-required' as const;
  const date = toLocalDateString(new Date(Math.max(now, boundary.clock.lastAcceptedAt)));
  const time = new Date(now);
  if (nightContains(boundary.rules.lateNightBoundary, time.getHours() * 60 + time.getMinutes())) return 'late-night' as const;
  const extension = boundary.extension;
  const hasExtension = extension?.source === 'boundary' && extension.dateKey === date && extension.expiresAt > now;
  if (!hasExtension && boundary.rules.dailyLimitMinutes !== null && dailyMs >= boundary.rules.dailyLimitMinutes * 60000) return 'daily-limit' as const;
  return 'eligible' as const;
}

import type { BoundaryState } from './usageBoundary';
import { nightContains } from './usageBoundary';
export type EnforcementState = 'normal' | 'inform' | 'warn' | 'prepareToStop' | 'safeStop' | 'breakRequired' | 'dailyLimitReached' | 'lateNightRestricted' | 'durabilityUnavailable' | 'integrityUnavailable';
export type BoundaryOperation = { id: string; kind: string; phase: 'draft' | 'submitted' };
export type BoundaryCapability = 'new-work' | 'save' | 'finalize' | 'close' | 'exit' | 'inspect';
export function deriveEnforcement(boundary: BoundaryState, dailyMs: number, now: number, durability: string, operations: BoundaryOperation[] = []) {
  let reason: EnforcementState = 'normal';
  const day = boundary.clock.localDate;
  const extension = boundary.extension;
  const dailyExtended = extension?.source === 'boundary' && extension.dateKey === day && extension.expiresAt > now;
  const percentage = (used: number, limit: number | null) => limit === null ? 0 : used / (limit * 60000) * 100;
  const dailyPercent = percentage(dailyMs, boundary.rules.dailyLimitMinutes);
  const continuousPercent = percentage(boundary.episode.accruedMs, boundary.rules.continuousLimitMinutes);
  const local = new Date(now);
  if (durability !== 'ready') reason = 'durabilityUnavailable';
  else if (boundary.clock.integrity !== 'ok' || now < boundary.clock.lastAcceptedAt) reason = 'integrityUnavailable';
  else if (boundary.breakState.required || continuousPercent >= 100) reason = 'breakRequired';
  else if (nightContains(boundary.rules.lateNightBoundary, local.getHours() * 60 + local.getMinutes())) reason = 'lateNightRestricted';
  else if (!dailyExtended && dailyPercent >= 100) reason = 'dailyLimitReached';
  else {
    const highest = Math.max(dailyExtended ? 0 : dailyPercent, continuousPercent);
    reason = highest >= 90 ? 'prepareToStop' : highest >= 75 ? 'warn' : highest >= 50 ? 'inform' : 'normal';
  }
  const blocked = ['breakRequired', 'dailyLimitReached', 'lateNightRestricted', 'durabilityUnavailable', 'integrityUnavailable'].includes(reason);
  return { state: blocked && operations.length && !reason.endsWith('Unavailable') ? 'safeStop' as EnforcementState : reason, reason, blocked, reliable: durability === 'ready' && boundary.clock.integrity === 'ok' && now >= boundary.clock.lastAcceptedAt, dailyPercent, continuousPercent, breakUntil: boundary.breakState.until, operations: operations.length };
}
export function permitsBoundaryAction(snapshot: ReturnType<typeof deriveEnforcement>, capability: BoundaryCapability, operation?: BoundaryOperation) {
  if (['exit', 'close', 'inspect'].includes(capability)) return true;
  if (capability === 'finalize') return operation?.phase === 'submitted';
  if (capability === 'save') return !!operation;
  return !snapshot.blocked;
}

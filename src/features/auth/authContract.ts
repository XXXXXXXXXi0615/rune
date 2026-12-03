import type { AuthState } from '@/types';

export type RuneAuthPhase = 'locked' | 'unlocked' | 'recovering' | 'unsupported' | 'corrupt' | 'legacy-disabled';

/** Sole gate decision: presentation consumes the canonical auth slice. */
export function runeAuthPhase(auth: AuthState): RuneAuthPhase {
  if (auth.quarantine) return auth.quarantine.reason;
  if (auth.recovering) return 'recovering';
  if (auth.authEnabled === false) return 'legacy-disabled';
  return auth.passwordHash && auth.isUnlocked ? 'unlocked' : 'locked';
}

export function requiresRuneAuthGate(auth: AuthState): boolean {
  const phase = runeAuthPhase(auth);
  if (phase === 'unsupported' || phase === 'corrupt' || phase === 'recovering') return true;
  // Preserve an existing explicit disabled-auth preference; never manufacture it.
  return phase !== 'unlocked' && phase !== 'legacy-disabled';
}

/**
 * Thermal printer SFX — thin policy layer over the existing SFX owner
 * (`src/utils/sounds.ts`).
 *
 * Why this file exists instead of a new audio manager:
 * - `utils/sounds.ts` already owns the single Web Audio context used by the
 *   ticket printer in the todo surface. A second global manager would fight it.
 * - Music Island owns the user's volume setting, so the receipt cue reads that
 *   volume instead of inventing a parallel one.
 *
 * The on/off switch is session scoped on purpose: B1.1 is not allowed to add a
 * new storage key, so nothing is persisted. Music Island volume 0 is treated as
 * a master mute.
 */

import { playThermalCompleteCue, playThermalFeedCue } from '@/utils/sounds';
import { useMusicStore } from '@/store/musicStore';

let enabled = true;

export function thermalSoundEnabled(): boolean {
  return enabled;
}

export function setThermalSoundEnabled(next: boolean): void {
  enabled = next;
}

function masterAllowsSound(): boolean {
  try {
    return useMusicStore.getState().volume > 0;
  } catch {
    return true;
  }
}

/**
 * Every call is best-effort: a blocked AudioContext, a suspended context or a
 * browser without Web Audio must stay silent and must never surface an error
 * into the save flow.
 */
export function playThermalFeed(): void {
  if (!enabled || !masterAllowsSound()) return;
  try {
    playThermalFeedCue();
  } catch {
    /* silent degradation */
  }
}

export function playThermalComplete(): void {
  if (!enabled || !masterAllowsSound()) return;
  try {
    playThermalCompleteCue();
  } catch {
    /* silent degradation */
  }
}

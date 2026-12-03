/**
 * Observatory Motion Capsule — confirmation phase contract.
 *
 * The capsule is presentation-only, so the behaviours that matter are about the
 * animation lifecycle, never about the check-in data:
 *
 *  A. PENDING renders the observation star and 今日未簽到
 *  B. a successful report plays the morph → seal → confirmed sequence exactly once
 *  C. an already-reported day never replays the confirmation
 *  D. a fresh mount (reload) shows the resting CONFIRMED state, never a replay
 *  E. `prefers-reduced-motion: reduce` switches state statically
 *  J. the animation never reads or writes the canonical check-in store
 *
 * Rendering follows the repository's existing component-test pattern
 * (`react-dom/client` + `act`); no test-renderer dependency is introduced.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ObservatoryMotionCapsule } from './ObservatoryMotionCapsule';
import { emitDailyCheckInCompleted } from '@/features/tideclock/dailyCheckInEvents';
import type { CheckInDayPresentation } from '@/features/tideclock/checkInDayPresentation';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const TODAY = '2026-10-13';

let reducedMotion = false;
let mediaListeners = new Set<() => void>();

function installMatchMedia() {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query === REDUCED_MOTION_QUERY ? reducedMotion : false,
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: () => void) => { mediaListeners.add(listener); },
      removeEventListener: (_type: string, listener: () => void) => { mediaListeners.delete(listener); },
      addListener: (listener: () => void) => { mediaListeners.add(listener); },
      removeListener: (listener: () => void) => { mediaListeners.delete(listener); },
      dispatchEvent: () => false,
    }),
  });
}

function pending(): CheckInDayPresentation {
  return { dateKey: TODAY, reported: false, statusLabel: '今日未簽到', marker: '○', timeLabel: '09:05' };
}

function reported(): CheckInDayPresentation {
  return {
    dateKey: TODAY,
    reported: true,
    statusLabel: '今日已簽到',
    marker: '✓',
    timeLabel: '02:38',
    record: {
      id: 'r-1', date: TODAY, kind: 'clock_in', status: 'completed',
      clockInAt: `${TODAY}T02:38:00.000Z`, clockOutAt: null, isLate: false, graceMinutesUsed: 0,
      report: null, makeupReason: null, moonDewAwarded: 2, ticketNumber: 'TC-1',
      createdAt: `${TODAY}T02:38:00.000Z`, updatedAt: `${TODAY}T02:38:00.000Z`,
    },
  };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  reducedMotion = false;
  mediaListeners = new Set();
  installMatchMedia();
  vi.useFakeTimers();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => { root.unmount(); });
  container.remove();
  vi.useRealTimers();
});

function phaseOf(): string {
  return container.querySelector('[data-testid="observatory-motion-capsule"]')?.getAttribute('data-phase') ?? '';
}

/** Advance the fake clock while recording every observed phase. */
function runPhases(steps = 14, stepMs = 100): string[] {
  const phases: string[] = [phaseOf()];
  for (let i = 0; i < steps; i += 1) {
    act(() => { vi.advanceTimersByTime(stepMs); });
    phases.push(phaseOf());
  }
  return phases;
}

/** Count how many times a phase is *entered* (transitions, not samples). */
function entries(phases: string[], value: string): number {
  return phases.filter((phase, index) => phase === value && phases[index - 1] !== value).length;
}

describe('Observatory Motion Capsule', () => {
  it('A — PENDING renders the observation star, the label and the preserved text contract', () => {
    act(() => { root.render(<ObservatoryMotionCapsule presentation={pending()} />); });

    const capsule = container.querySelector('[data-testid="observatory-motion-capsule"]')!;
    expect(capsule.getAttribute('data-phase')).toBe('pending');
    // Preserved DOM contract used by the existing header/geometry assertions.
    expect(container.querySelector('.usage-ctrl-checkin-label')?.textContent).toBe('今日未簽到');
    expect(container.querySelector('time')?.textContent).toBe('09:05');
    // The marker stays separated from the label in textContent.
    expect(capsule.textContent).toContain('○ 今日未簽到 · 09:05');
    // Reference geometry: one four-point star (8 alternating vertices) plus halo.
    const star = container.querySelector('.obs-glyph__star')!;
    expect(star.getAttribute('points')!.trim().split(/\s+/)).toHaveLength(8);
    expect(container.querySelector('.obs-glyph__halo')).not.toBeNull();
  });

  it('B — a successful report plays the confirmation sequence exactly once', () => {
    act(() => { root.render(<ObservatoryMotionCapsule presentation={pending()} />); });

    act(() => { emitDailyCheckInCompleted({ date: TODAY }); });
    expect(phaseOf()).toBe('morph');

    // The canonical store commits in the same tick, so the capsule re-renders
    // with the receipt already present — exactly like the real flow.
    act(() => { root.render(<ObservatoryMotionCapsule presentation={reported()} />); });

    const phases = runPhases();
    expect(entries(phases, 'morph')).toBe(1);
    expect(entries(phases, 'seal')).toBe(1);
    // Order is preserved: morph precedes seal precedes confirmed.
    expect(phases.indexOf('morph')).toBeLessThan(phases.indexOf('seal'));
    expect(phases.indexOf('seal')).toBeLessThan(phases.indexOf('confirmed'));
    // Total budget stays inside the 800–1500ms brief (confirmed by ~760ms).
    expect(phases.indexOf('confirmed')).toBeGreaterThan(4);
    expect(phases.indexOf('confirmed')).toBeLessThanOrEqual(14);
    expect(phases.at(-1)).toBe('confirmed');
  });

  it('C — an already-reported day never replays the confirmation', () => {
    act(() => { root.render(<ObservatoryMotionCapsule presentation={reported()} />); });
    expect(phaseOf()).toBe('confirmed');

    act(() => { emitDailyCheckInCompleted({ date: TODAY }); });
    const phases = runPhases();

    expect(phases).not.toContain('morph');
    expect(phases).not.toContain('seal');
    expect(phases.at(-1)).toBe('confirmed');
  });

  it('D — a fresh mount (reload) shows the resting CONFIRMED state with no replay', () => {
    act(() => { root.render(<ObservatoryMotionCapsule presentation={reported()} />); });
    expect(phaseOf()).toBe('confirmed');

    const phases = runPhases(3);
    expect(phases.every((p) => p === 'confirmed')).toBe(true);
    expect(container.querySelector('.usage-ctrl-checkin-label')?.textContent).toBe('今日已簽到');
    expect(container.querySelector('time')?.textContent).toBe('02:38');
  });

  it('E — reduced motion switches state statically, without morph or seal', () => {
    reducedMotion = true;
    let rerender: (node: React.ReactNode) => void;
    act(() => {
      rerender = (node: React.ReactNode) => { root.render(node as React.ReactElement); };
    });
    act(() => { rerender(<ObservatoryMotionCapsule presentation={pending()} />); });

    act(() => { emitDailyCheckInCompleted({ date: TODAY }); });
    // No transient phase is entered at all under reduced motion.
    expect(phaseOf()).toBe('pending');
    const phases = runPhases(6);
    expect(phases).not.toContain('morph');
    expect(phases).not.toContain('seal');

    // The store has committed by now, so the resting state flips instantly.
    act(() => { rerender(<ObservatoryMotionCapsule presentation={reported()} />); });
    expect(phaseOf()).toBe('confirmed');
  });

  it('J — the animation never imports or invokes the canonical check-in store', () => {
    // Static ownership audit, in the style of checkInOwnership.test.ts: the
    // observatory layer must stay unable to mutate the check-in domain.
    // Comments are stripped first so prose cannot trip the audit.
    const dir = join(__dirname);
    const source = [
      'ObservatoryMotionCapsule.tsx',
      'ObservatoryStarGlyph.tsx',
      'useObservatoryConfirmation.ts',
    ]
      .map((file) => readFileSync(join(dir, file), 'utf8'))
      .join('\n')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

    expect(source).not.toMatch(/useCheckInStore/);
    expect(source).not.toMatch(/\bclockIn\s*\(/);
    expect(source).not.toMatch(/\bsetState\s*\(/);
    // The only domain wiring is the post-commit presentation event.
    expect(source).toContain('subscribeDailyCheckInCompleted');
  });

  it('unmount clears the sequence timers and unsubscribes', () => {
    act(() => { root.render(<ObservatoryMotionCapsule presentation={pending()} />); });
    act(() => { emitDailyCheckInCompleted({ date: TODAY }); });
    expect(phaseOf()).toBe('morph');

    act(() => { root.unmount(); });
    // Advancing past the full sequence must not throw once unmounted.
    expect(() => act(() => { vi.advanceTimersByTime(2000); })).not.toThrow();
    // The media listener added by useIsReducedMotion is removed with the tree.
    expect(mediaListeners.size).toBe(0);
  });
});

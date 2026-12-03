import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countupElapsedAt, useFocusSessionStore } from '@/store/useFocusSessionStore';
import { useFocusCareerStore } from '@/store/useFocusCareerStore';
import { useTideboundDraftStore } from '@/store/useTideboundDraftStore';
import { useAppStore } from '@/store/useAppStore';
import { COUNTUP_MAX_SECONDS, MINIMUM_VALID_FOCUS_SECONDS } from '@/features/focus/focusRuntimeConstants';
import { focusDisplaySeconds, formatCompactDuration, formatFocusClock } from '@/features/focus/focusTimerDisplay';

const T0 = new Date(2026, 10, 26, 9, 0, 0).getTime();
const sessionInitial = useFocusSessionStore.getState();
const careerInitial = useFocusCareerStore.getState();

function at(seconds: number) { vi.setSystemTime(T0 + seconds * 1000); }
function startCountup() {
  useFocusSessionStore.getState().startSession({ durationMinutes: 0, restMinutes: 0, rounds: 1, task: '寫報告', category: 'focus', timerMode: 'countup' });
}
function log() { return useAppStore.getState().focusSessionLog || []; }
function ledger() { return useAppStore.getState().moonDewLedger || []; }
/** Simulate a page reload: re-run the persist merge from what localStorage holds right now. */
async function reload() { await useFocusSessionStore.persist.rehydrate(); }

beforeEach(() => {
  vi.useFakeTimers();
  at(0);
  localStorage.clear();
  useFocusSessionStore.setState(sessionInitial, true);
  useFocusCareerStore.setState(careerInitial, true);
  useAppStore.setState({ focusSessionLog: [], moonDewLedger: [], focusMinutes: 0 });
});
afterEach(() => { vi.useRealTimers(); });

describe('timerMode default and migration', () => {
  it('defaults to countdown in the session and draft stores', () => {
    expect(useFocusSessionStore.getState().timerMode).toBe('countdown');
    expect(useTideboundDraftStore.getState().timerMode).toBe('countdown');
  });

  it('a persisted pre-Step5 running countdown rehydrates as countdown with untouched timing', async () => {
    const endAt = T0 + 600_000;
    localStorage.setItem('focus-session', JSON.stringify({ version: 0, state: {
      sessionId: 'focus_old', status: 'running', startedAt: T0, durationMinutes: 25, restMinutes: 5, rounds: 1, currentRound: 1,
      phase: 'focus', endAt, remainingSeconds: 600, elapsedFocusSeconds: 900, interruptions: 0, roundsCompleted: 0, pauseCount: 0,
      durationChangeCount: 0, flags: {}, loopMode: false, sessionCategory: 'focus', roomType: 'computer',
    } }));
    await reload();
    const s = useFocusSessionStore.getState();
    expect(s.timerMode).toBe('countdown');
    expect(s.countupBaseSeconds).toBe(0);
    expect(s.countupAnchorAt).toBe(0);
    expect(s.endAt).toBe(endAt);
    expect(s.elapsedFocusSeconds).toBe(900);
    expect(s.status).toBe('running');
  });

  it('an old draft without timerMode rehydrates as countdown', async () => {
    localStorage.setItem('tidebound-draft', JSON.stringify({ version: 0, state: { task: 'x', durationMinutes: 40 } }));
    await useTideboundDraftStore.persist.rehydrate();
    expect(useTideboundDraftStore.getState().timerMode).toBe('countdown');
    expect(useTideboundDraftStore.getState().durationMinutes).toBe(40);
  });
});

describe('count-up timing is wall-clock accurate', () => {
  it('start → pause → resume → reload keeps elapsed exact and shows elapsed', async () => {
    startCountup();
    const s0 = useFocusSessionStore.getState();
    expect(s0.timerMode).toBe('countup');
    expect(s0.status).toBe('running');
    expect(s0.endAt).toBe(0);
    at(50); useFocusSessionStore.getState().tick();
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(50);
    useFocusSessionStore.getState().pauseSession();
    expect(useFocusSessionStore.getState().countupBaseSeconds).toBe(50);
    at(1050); useFocusSessionStore.getState().tick();
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(50);
    useFocusSessionStore.getState().resumeSession();
    at(1070); useFocusSessionStore.getState().tick();
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(70);
    at(1100); // no tick: the tab was closed
    await reload();
    const reloaded = useFocusSessionStore.getState();
    expect(reloaded.status).toBe('running');
    expect(reloaded.elapsedFocusSeconds).toBe(100);
    expect(focusDisplaySeconds(reloaded)).toBe(100);
    expect(formatFocusClock(focusDisplaySeconds(reloaded))).toBe('01:40');
    expect(useFocusSessionStore.getState().pauseCount).toBe(1);
  });

  it('formats HH:MM:SS at or above one hour', () => {
    expect(formatFocusClock(3599)).toBe('59:59');
    expect(formatFocusClock(3600)).toBe('01:00:00');
    expect(formatFocusClock(4 * 3600)).toBe('04:00:00');
  });

  it('compact duration drops spaces so settlement tiles stay readable at 320px', () => {
    expect(formatCompactDuration(15)).toBe('15秒');
    expect(formatCompactDuration(1515)).toBe('25分15秒');
    expect(formatCompactDuration(4_215)).toBe('1時10分');
    expect(formatCompactDuration(37_830)).toBe('10時30分');
    expect(formatCompactDuration(3600)).toBe('1時');
  });

  it('auto-pauses at exactly 4h; nothing beyond is counted and resume is refused', () => {
    startCountup();
    const careerBefore = useFocusCareerStore.getState().stats.totalFocusSeconds;
    at(600); useFocusSessionStore.getState().tick();
    at(COUNTUP_MAX_SECONDS + 3600); useFocusSessionStore.getState().tick();
    const s = useFocusSessionStore.getState();
    expect(s.status).toBe('paused');
    expect(s.elapsedFocusSeconds).toBe(COUNTUP_MAX_SECONDS);
    expect(s.pauseCount).toBe(0);
    useFocusSessionStore.getState().resumeSession();
    expect(useFocusSessionStore.getState().status).toBe('paused');
    expect(useFocusCareerStore.getState().stats.totalFocusSeconds - careerBefore).toBeLessThanOrEqual(COUNTUP_MAX_SECONDS);
    at(COUNTUP_MAX_SECONDS + 7200);
    useFocusSessionStore.getState().endSession();
    expect(log()).toHaveLength(1);
    expect(log()[0].actualFocusSeconds).toBe(COUNTUP_MAX_SECONDS);
    expect(useFocusCareerStore.getState().stats.totalFocusSeconds - careerBefore).toBe(COUNTUP_MAX_SECONDS);
  });

  it('a reload long after the cap still reports exactly 4h', async () => {
    startCountup();
    at(COUNTUP_MAX_SECONDS + 50_000);
    await reload();
    expect(countupElapsedAt(useFocusSessionStore.getState(), Date.now())).toBe(COUNTUP_MAX_SECONDS);
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(COUNTUP_MAX_SECONDS);
    useFocusSessionStore.getState().tick();
    expect(useFocusSessionStore.getState().status).toBe('paused');
  });
});

describe('count-up is record-only', () => {
  it(`under ${MINIMUM_VALID_FOCUS_SECONDS}s produces no log, no ledger and no settlement`, () => {
    startCountup();
    at(MINIMUM_VALID_FOCUS_SECONDS - 1);
    useFocusSessionStore.getState().endSession();
    expect(log()).toHaveLength(0);
    expect(ledger()).toHaveLength(0);
    expect(useFocusSessionStore.getState().status).toBe('idle');
    expect(useFocusSessionStore.getState().lastSettlement).toBeNull();
    expect(useFocusCareerStore.getState().pendingSettlement).toBeNull();
  });

  it('at/after 30s writes exactly one countup record with the actual seconds and no ledger entry', () => {
    startCountup();
    at(95);
    useFocusSessionStore.getState().endSession();
    expect(log()).toHaveLength(1);
    const entry = log()[0];
    expect(entry).toMatchObject({ timerMode: 'countup', actualFocusSeconds: 95, actualFocusMinutes: 2, plannedFocusMinutes: 0, status: 'completed', outcome: 'recorded', modeId: 'countup', task: '寫報告' });
    expect(ledger()).toHaveLength(0);
    const settled = useFocusSessionStore.getState().lastSettlement;
    expect(settled).toMatchObject({ timerMode: 'countup', recordedSeconds: 95, total: 0, entries: [] });
    expect(useFocusCareerStore.getState().pendingSettlement?.sessionId).toBe(entry.id);
  });

  it('exactly 30s counts as valid', () => {
    startCountup();
    at(MINIMUM_VALID_FOCUS_SECONDS);
    useFocusSessionStore.getState().completeSession('completed');
    expect(log()).toHaveLength(1);
    expect(ledger()).toHaveLength(0);
  });

  it('never double-finalizes: repeated end/complete/finalize and a replayed session keep one record', () => {
    startCountup();
    at(120);
    const running = useFocusSessionStore.getState();
    useFocusSessionStore.getState().endSession();
    useFocusSessionStore.getState().endSession();
    useFocusSessionStore.getState().completeSession();
    useFocusSessionStore.getState().finalizeFocusSession('completed');
    // Replay the same running session (e.g. a stale tab) — the marker must stop a second write.
    useFocusSessionStore.setState({ ...running });
    useFocusSessionStore.getState().endSession();
    expect(log()).toHaveLength(1);
    expect(ledger()).toHaveLength(0);
    expect(useFocusSessionStore.getState().lastSettlement?.timerMode).toBe('countup');
  });

  it('recovered settlement after reload stays record-only', () => {
    startCountup();
    at(200);
    useFocusSessionStore.getState().endSession();
    useFocusSessionStore.setState({ lastSettlement: null });
    useFocusSessionStore.getState().recoverSettlement();
    expect(useFocusSessionStore.getState().lastSettlement).toMatchObject({ timerMode: 'countup', recordedSeconds: 200, total: 0 });
  });
});

describe('countdown regression', () => {
  it('countdown still runs rounds, rewards Moon Dew and logs without timerMode', () => {
    useFocusSessionStore.getState().startSession({ durationMinutes: 1, restMinutes: 1, rounds: 1, task: 'cd', category: 'focus' });
    const s = useFocusSessionStore.getState();
    expect(s.timerMode).toBe('countdown');
    expect(s.remainingSeconds).toBe(60);
    at(61); useFocusSessionStore.getState().tick();
    expect(useFocusSessionStore.getState().phase).toBe('break');
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(60);
    at(122); useFocusSessionStore.getState().tick();
    expect(useFocusSessionStore.getState().status).toBe('idle');
    expect(log()).toHaveLength(1);
    expect(log()[0].timerMode).toBeUndefined();
    expect(log()[0].outcome).toBe('kept');
    const reward = ledger().filter((e) => e.relatedEntityId === s.sessionId || e.idempotencyKey.startsWith(`focus:${s.sessionId}:`));
    expect(reward.length).toBeGreaterThan(0);
    expect(useFocusSessionStore.getState().lastSettlement?.timerMode).toBeUndefined();
  });

  it('countdown under 30s still produces nothing', () => {
    useFocusSessionStore.getState().startSession({ durationMinutes: 25, restMinutes: 5, rounds: 1, category: 'focus' });
    at(20); useFocusSessionStore.getState().tick();
    useFocusSessionStore.getState().endSession();
    expect(log()).toHaveLength(0);
    expect(ledger()).toHaveLength(0);
  });

  it('countdown pause/resume still uses endAt', () => {
    useFocusSessionStore.getState().startSession({ durationMinutes: 25, restMinutes: 5, rounds: 1, category: 'focus' });
    at(100); useFocusSessionStore.getState().tick();
    useFocusSessionStore.getState().pauseSession();
    expect(useFocusSessionStore.getState().remainingSeconds).toBe(1400);
    at(500); useFocusSessionStore.getState().resumeSession();
    expect(useFocusSessionStore.getState().endAt).toBe(T0 + 500_000 + 1400_000);
    expect(focusDisplaySeconds(useFocusSessionStore.getState())).toBe(1400);
  });
});

describe('clean capsule count-up flow and todayFocusSeconds accuracy', () => {
  it('reproduces the exact capsule countup flow from a clean state and matches 今日 === recordedSeconds', () => {
    // Replicate TopIslandHost's initial mount migration when focusSessionLog starts empty.
    useFocusCareerStore.getState().migrateLegacySessions(useAppStore.getState().focusSessionLog || [], Date.now());
    expect(useFocusCareerStore.getState().stats.todayFocusSeconds).toBe(0);

    // Capsule starts count-up (exact payload FocusIsland.handleStart sends).
    useFocusSessionStore.getState().startSession({
      durationMinutes: 0,
      restMinutes: 0,
      rounds: 1,
      task: '合成測試',
      category: 'focus',
      roomType: 'computer',
      timerMode: 'countup',
    });

    // Advance 5m25s (325s) and settle via "結束並記錄" (endSession).
    at(325);
    useFocusSessionStore.getState().tick();
    useFocusSessionStore.getState().endSession();

    const records = log();
    expect(records).toHaveLength(1);
    expect(records[0].actualFocusSeconds).toBe(325);
    expect(ledger()).toHaveLength(0);

    // TopIslandHost observes focusSessionLog change and calls migrateLegacySessions again.
    useFocusCareerStore.getState().migrateLegacySessions(records, Date.now());

    const career = useFocusCareerStore.getState();
    expect(career.stats.todayFocusSeconds).toBe(325);
    expect(career.stats.totalFocusSeconds).toBe(325);
    expect(career.pendingSettlement).toMatchObject({
      sessionId: records[0].id,
      sessionFocusSeconds: 325,
      todayFocusSeconds: 325,
      totalFocusSeconds: 325,
    });
    expect(useFocusSessionStore.getState().lastSettlement?.recordedSeconds).toBe(325);
  });
});

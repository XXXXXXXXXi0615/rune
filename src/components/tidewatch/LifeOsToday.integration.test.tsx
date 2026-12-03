import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from '@/store/useAppStore';
import { useMoonLexStore } from '@/store/useMoonLexStore';
import { useHydrationStore } from '@/store/useHydrationStore';
import { useQuestStore } from '@/store/useQuestStore';
import { useCheckInStore } from '@/features/tideclock/useCheckInStore';
import { useTidewatchPolicyStore } from '@/features/tidewatch/reviewPolicyStore';
import { buildLifeOsModel } from '@/features/tidewatch/lifeOs/lifeOsModel';
import { toLocalDateString } from '@/utils/date';
import { LifeOsToday } from './LifeOsToday';

/**
 * Store-to-UI integration (not E2E): the real owners are updated through their
 * canonical actions, and the Life OS Today projection must update without a
 * reload. Sleep has no cheap UI path (a receipt comes from the sleep-record
 * pipeline), so that case drives the owner with an isolated fixture.
 */

const NOW = Date.now();
const date = toLocalDateString(new Date(NOW));
let container: HTMLDivElement;
let root: Root;

function Harness() {
  // Mirrors the TidewatchPage selector bundle (read-only).
  const sleepReceipts = useAppStore(state => state.sleepReceipts ?? []);
  const focusLog = useAppStore(state => state.focusSessionLog ?? []);
  const water = useHydrationStore(state => state.entries);
  const goal = useHydrationStore(state => state.settings.dailyGoalMl);
  const lexiconEntries = useMoonLexStore(state => state.entries);
  const practice = useMoonLexStore(state => state.practiceRecords);
  const records = useQuestStore(state => state.quests);
  const mainQuestByDate = useQuestStore(state => state.mainQuestByDate);
  const checkins = useCheckInStore(state => state.records);
  const reviews = useTidewatchPolicyStore(state => state.reviews);
  const consequences = useTidewatchPolicyStore(state => state.consequences);
  const policy = useTidewatchPolicyStore(state => state.preferences);
  const intensity = useTidewatchPolicyStore(state => state.consequencePreferences.intensity);

  const model = buildLifeOsModel({
    now: NOW,
    date,
    sleepReceipts: sleepReceipts.map(receipt => ({ date: receipt.date, totalSleep: receipt.totalSleep, sleepScore: receipt.sleepScore })),
    hydration: { entries: water.map(entry => ({ dateKey: entry.dateKey, amountMl: entry.amountMl })), goalMl: goal },
    lexicon: {
      entries: lexiconEntries.map(entry => ({ id: entry.id, mastery: entry.mastery, favorite: entry.favorite, createdAt: entry.createdAt })),
      practiceRecords: practice.map(record => ({ reviewedAt: record.reviewedAt })),
    },
    focus: { sessions: focusLog.map(session => ({ id: session.id, date: session.date, startTime: session.startTime, actualFocusMinutes: session.actualFocusMinutes, status: session.status })) },
    usage: { records: [], reliable: true },
    quests: { items: records.map(quest => ({ id: quest.id, title: quest.title, status: quest.status, dueAt: quest.dueAt, completedAt: quest.completedAt })), mainQuestByDate },
    policy: {
      reviews: reviews.map(review => ({ id: review.id, questTitle: review.questTitleSnapshot, decision: review.decision.decision, createdAt: review.createdAt })),
      consequences: consequences.map(item => ({ id: item.id, title: item.selectedItemSnapshot?.title ?? item.questTitleSnapshot, lifecycle: item.lifecycle, createdAt: item.createdAt, fulfilledAt: item.fulfilledAt })),
      baseDifficulty: policy.baseDifficulty,
      intensity,
    },
    checkIn: { records: checkins.map(record => ({ date: record.date, kind: record.kind, status: record.status, clockInAt: record.clockInAt })) },
  });

  return <LifeOsToday
    model={model}
    secondary={{ input: '—', week: '—', session: '—', usage: '—' }}
    onOpenCheckin={() => {}}
    onOpenRoutine={() => {}}
    onOpenQuests={() => {}}
    legacy={<div />}
  />;
}

const text = () => container.textContent ?? '';

beforeEach(async () => {
  useAppStore.setState({ sleepReceipts: [], focusSessionLog: [] });
  useMoonLexStore.setState({ entries: [], practiceRecords: [] });
  useHydrationStore.setState({ entries: [], settings: { dailyGoalMl: 2000, quickAmounts: [200, 100, 250, 500] } });
  useQuestStore.setState({ quests: [], mainQuestByDate: {} });
  useCheckInStore.setState({ records: [] });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<Harness />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('Life OS Today · store-to-UI integration', () => {
  it('reflects a MoonLex practice record without a reload', async () => {
    let entryId = '';
    await act(async () => {
      entryId = useMoonLexStore.getState().addEntry({
        language: 'ja', term: '潮汐', reading: 'ちょうせき', meanings: ['tide'], tags: [],
        difficulty: 2, mastery: 'learning', favorite: true, source: { type: 'manual' },
      });
    });
    expect(text()).toContain('今日練習 0 次');
    expect(text()).toContain('掌握 0 / 1');

    await act(async () => {
      useMoonLexStore.getState().recordPractice({ vocabularyId: entryId, result: 'good', mode: 'flip', correct: true });
    });
    expect(text()).toContain('今日練習 1 次');
    expect(text()).toContain('收藏 1 / 1');
  });

  it('reflects a completed focus session without a reload', async () => {
    expect(text()).toContain('今天還沒有完成時段');
    const start = new Date();
    start.setHours(9, 0, 0, 0);
    await act(async () => {
      useAppStore.getState().addFocusSessionEntry({
        id: 'focus-integration', date, startTime: start.getTime(), endTime: start.getTime() + 50 * 60_000,
        actualFocusMinutes: 50, plannedFocusMinutes: 50, plannedRounds: 1, roundsCompleted: 1,
        interruptions: 0, status: 'completed',
      });
    });
    expect(text()).toContain('今天 1 段完成紀錄');
    expect(text()).toContain('50');
  });

  it('reflects a new sleep receipt (owner fixture) without a reload', async () => {
    expect(text()).toContain('尚未記錄');
    await act(async () => {
      useAppStore.setState({
        sleepReceipts: [{
          id: 'sleep-integration', type: 'sleep_receipt', date, totalSleep: 438,
          remMinutes: 92, coreMinutes: 246, deepMinutes: 100, awakeMinutes: 18,
          sleepScore: 84, lunarisComment: '', viewed: true,
          createdAt: NOW, updatedAt: NOW,
        }],
      });
    });
    expect(text()).toContain('7h 18');
    expect(text()).toContain('睡眠分數 84');
  });
});

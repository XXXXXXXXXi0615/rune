import { describe, expect, it } from 'vitest';
import { buildLifeOsModel, formatDuration, type LifeOsSources } from './lifeOsModel';

const DATE = '2026-11-27';

const base = (): LifeOsSources => ({
  now: Date.parse(`${DATE}T21:10:00`),
  date: DATE,
  sleepReceipts: [],
  hydration: { entries: [], goalMl: 2000 },
  lexicon: { entries: [], practiceRecords: [] },
  focus: { sessions: [] },
  usage: { records: [], reliable: true },
  quests: { items: [], mainQuestByDate: {} },
  policy: { reviews: [], consequences: [], baseDifficulty: 2, intensity: 3 },
  checkIn: { records: [] },
});

const at = (iso: string) => Date.parse(iso);

describe('Life OS view model', () => {
  it('separates missing data from a real zero', () => {
    const empty = buildLifeOsModel(base());
    expect(empty.status.find(metric => metric.key === 'sleep')!.state).toBe('missing');
    expect(empty.status.find(metric => metric.key === 'water')!.state).toBe('missing');
    expect(empty.status.find(metric => metric.key === 'activity')!.state).toBe('empty');
    expect(empty.skills.find(skill => skill.key === 'focus')!.state).toBe('empty');
    expect(empty.hasAnyStatus).toBe(false);

    const zeroWater = buildLifeOsModel({
      ...base(),
      hydration: { entries: [{ dateKey: DATE, amountMl: 0 }], goalMl: 2000 },
    });
    const water = zeroWater.status.find(metric => metric.key === 'water')!;
    expect(water.state).toBe('value');
    expect(water.value).toBe('0 mL');
    expect(water.ratio).toBe(0);
    expect(zeroWater.hasAnyStatus).toBe(true);
  });

  it('labels unrecorded water with the goal, and keeps 0% mastery unfilled', () => {
    const empty = buildLifeOsModel(base());
    const water = empty.status.find(metric => metric.key === 'water')!;
    expect(water.value).toBe('');
    expect(water.detail).toContain('尚未記錄');
    expect(water.detail).toContain('2,000 mL');

    const noneMastered = buildLifeOsModel({
      ...base(),
      lexicon: {
        entries: [
          { id: 'a', mastery: 'new', favorite: true, createdAt: 1 },
          { id: 'b', mastery: 'learning', favorite: true, createdAt: 1 },
        ],
        practiceRecords: [],
      },
    });
    const skill = noneMastered.skills.find(item => item.key === 'lexicon')!;
    expect(skill.ratio).toBe(0);
    expect(skill.ratioLabel).toBe('掌握 0 / 2');
    expect(skill.secondaryRatioLabel).toBe('收藏 2 / 2');
  });

  it('never emits a progress bar without a real denominator', () => {
    const model = buildLifeOsModel({
      ...base(),
      sleepReceipts: [{ date: DATE, totalSleep: 412, sleepScore: 78 }],
      focus: { sessions: [{ id: 'fs-1', date: DATE, startTime: at(`${DATE}T09:00:00`), actualFocusMinutes: 50, status: 'completed' }] },
      usage: { records: [{ dateKey: DATE, totalDurationMs: 2 * 3_600_000 }], reliable: true },
    });
    const sleep = model.status.find(metric => metric.key === 'sleep')!;
    expect(sleep.ratio).toBeUndefined();
    expect(sleep.value).toBe('6h 52');
    expect(sleep.unit).toBe('m');
    const activity = model.status.find(metric => metric.key === 'activity')!;
    expect(activity.ratio).toBeUndefined();
    expect(activity.label).toBe('使用時間');
    expect(activity.detail).toBe('前景使用時間');
    const focusSkill = model.skills.find(skill => skill.key === 'focus')!;
    expect(focusSkill.ratio).toBeUndefined();
    expect(focusSkill.value).toBe('50');
  });

  it('treats an unavailable usage ledger as missing, not zero', () => {
    const model = buildLifeOsModel({
      ...base(),
      usage: { records: [{ dateKey: DATE, totalDurationMs: 3_600_000 }], reliable: false },
    });
    const activity = model.status.find(metric => metric.key === 'activity')!;
    expect(activity.state).toBe('missing');
    expect(activity.value).toBe('');
  });

  it('projects the lexicon into collection / practice / mastery without inventing levels', () => {
    const model = buildLifeOsModel({
      ...base(),
      lexicon: {
        entries: [
          { id: 'a', mastery: 'mastered', favorite: true, createdAt: 1 },
          { id: 'b', mastery: 'mastered', favorite: false, createdAt: 1 },
          { id: 'c', mastery: 'learning', favorite: true, createdAt: 1 },
          { id: 'd', mastery: 'new', favorite: false, createdAt: 1 },
        ],
        practiceRecords: [
          { reviewedAt: at(`${DATE}T08:10:00`) },
          { reviewedAt: at(`${DATE}T19:40:00`) },
          { reviewedAt: at('2026-11-26T10:00:00') },
        ],
      },
    });
    const language = model.status.find(metric => metric.key === 'language')!;
    expect(language.state).toBe('value');
    // Life Status shows today's practice; the collection size lives in Skill Growth.
    expect(language.value).toBe('2');
    expect(language.unit).toBe('次');
    expect(language.detail).toContain('詞庫 4 詞');
    expect(language.detail).toContain('掌握 2');

    const skill = model.skills.find(item => item.key === 'lexicon')!;
    expect(skill.mastery).toEqual({ mastered: 2, familiar: 0, learning: 1, new: 1, total: 4 });
    expect(skill.ratio).toBe(0.5);
    // Explicit numerators over the real total: 2 mastered + 2 favourites overlap,
    // so favourites are a separate row, never a stacked share.
    expect(skill.ratioLabel).toBe('掌握 2 / 4');
    expect(skill.secondaryRatio).toBe(0.5);
    expect(skill.secondaryRatioLabel).toBe('收藏 2 / 4');
    expect(skill.value).toBe('4');
  });

  it('marks a blocked lexicon as missing instead of empty', () => {
    const model = buildLifeOsModel({ ...base(), lexicon: { entries: [], practiceRecords: [], blocked: true } });
    expect(model.skills.find(skill => skill.key === 'lexicon')!.state).toBe('missing');
    expect(model.status.find(metric => metric.key === 'language')!.detail).toBe('詞庫暫時無法讀取');
  });

  it('builds the daily contract from today’s quests, reviews, consequences and check-in', () => {
    const model = buildLifeOsModel({
      ...base(),
      quests: {
        mainQuestByDate: { [DATE]: 'q2' },
        items: [
          { id: 'q1', title: '整理桌面', status: 'completed', completedAt: `${DATE}T10:00:00`, focusedMinutes: 25 },
          { id: 'q2', title: '寫完提案', status: 'in_progress', dueAt: `${DATE}T18:00:00` },
          { id: 'q3', title: '明天的任務', status: 'available', dueAt: '2026-11-28T09:00:00' },
          { id: 'q4', title: '封存任務', status: 'archived', dueAt: `${DATE}T09:00:00` },
        ],
      },
      policy: {
        baseDifficulty: 2,
        intensity: 3,
        reviews: [
          { id: 'r1', questTitle: '寫完提案', decision: 'conditional', createdAt: at(`${DATE}T12:00:00`) },
          { id: 'r0', questTitle: '昨天', decision: 'approved', createdAt: at('2026-11-26T12:00:00') },
        ],
        consequences: [
          { id: 'c1', title: '整理桌面 10 分鐘', lifecycle: 'active', createdAt: at(`${DATE}T12:30:00`) },
          { id: 'c2', title: '專注補做 20 分鐘', lifecycle: 'fulfilled', createdAt: at(`${DATE}T09:30:00`), fulfilledAt: at(`${DATE}T13:00:00`) },
        ],
      },
      checkIn: { records: [{ date: DATE, kind: 'clock_in', status: 'completed', clockInAt: `${DATE}T07:20:00` }] },
    });

    expect(model.contract.quests.state).toBe('value');
    expect(model.contract.quests.total).toBe(2);
    expect(model.contract.quests.done).toBe(1);
    expect(model.contract.quests.ratio).toBe(0.5);
    expect(model.contract.quests.mainTitle).toBe('寫完提案');
    expect(model.contract.quests.items[0].id).toBe('q1');

    expect(model.contract.rulebook.reviewsToday).toBe(1);
    expect(model.contract.rulebook.conditional).toBe(1);
    expect(model.contract.rulebook.openConsequences).toBe(1);
    expect(model.contract.rulebook.fulfilledToday).toBe(1);

    const kinds = model.contract.review.rows.map(row => row.kind);
    expect(kinds).toContain('checkin');
    expect(kinds).toContain('quest');
    expect(kinds).toContain('review');
    expect(kinds).toContain('consequence');
    // newest first
    const times = model.contract.review.rows.map(row => row.at);
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it('reports an empty contract without inventing entries', () => {
    const model = buildLifeOsModel(base());
    expect(model.contract.quests.state).toBe('empty');
    expect(model.contract.quests.ratio).toBeUndefined();
    expect(model.contract.review.state).toBe('empty');
    expect(model.contract.review.rows).toEqual([]);
    expect(model.contract.rulebook.baseDifficulty).toBe(2);
  });

  it('formats durations in real units', () => {
    expect(formatDuration(0)).toEqual({ value: '0', unit: 'min' });
    expect(formatDuration(59)).toEqual({ value: '59', unit: 'min' });
    expect(formatDuration(60)).toEqual({ value: '1', unit: 'h' });
    expect(formatDuration(412)).toEqual({ value: '6h 52', unit: 'm' });
  });
});

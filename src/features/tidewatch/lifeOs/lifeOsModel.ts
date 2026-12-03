import { toLocalDateString } from '@/utils/date';

/**
 * Life OS — read-only view model for the Terminal "today" panel.
 *
 * This module never writes to a store and never invents a value: every number is
 * projected from an existing owner. `state` separates three genuinely different
 * cases so the UI can tell them apart:
 *   - `value`   : the source has data for today (0 is a real value when recorded)
 *   - `empty`   : the source exists but today genuinely has nothing yet
 *   - `missing` : the source is absent/unavailable, so nothing may be shown
 * A progress bar is only emitted when a real denominator exists (`ratio`).
 */

export type LifeMetricState = 'value' | 'empty' | 'missing';
export type LifeTone = 'sleep' | 'water' | 'language' | 'activity';

export interface LifeMetric {
  key: 'sleep' | 'water' | 'language' | 'activity';
  state: LifeMetricState;
  label: string;
  value: string;
  unit?: string;
  detail: string;
  ratio?: number;
  ratioLabel?: string;
  tone: LifeTone;
}

export interface MasteryBreakdown {
  mastered: number;
  familiar: number;
  learning: number;
  new: number;
  total: number;
}

export interface SkillRow {
  key: 'lexicon' | 'focus';
  state: LifeMetricState;
  label: string;
  value: string;
  unit?: string;
  detail: string;
  mastery?: MasteryBreakdown;
  /** Mastered ÷ total — a real ratio, never mixed with favourites. */
  ratio?: number;
  ratioLabel?: string;
  /** Favourites ÷ total — overlaps with mastery, so it is always shown separately. */
  secondaryRatio?: number;
  secondaryRatioLabel?: string;
}

export interface ContractQuestItem {
  id: string;
  title: string;
  status: string;
  main: boolean;
  focusedMinutes?: number;
}

export interface ContractPanel {
  quests: {
    state: LifeMetricState;
    total: number;
    done: number;
    ratio?: number;
    mainTitle?: string;
    items: ContractQuestItem[];
  };
  rulebook: {
    state: LifeMetricState;
    reviewsToday: number;
    approved: number;
    conditional: number;
    rejected: number;
    openConsequences: number;
    fulfilledToday: number;
    baseDifficulty: number;
    intensity: number;
  };
  review: {
    state: LifeMetricState;
    rows: Array<{ id: string; at: number; kind: 'checkin' | 'quest' | 'review' | 'consequence' | 'focus'; label: string; detail: string }>;
  };
  checkIn: { state: LifeMetricState; status?: string; at?: string };
}

export interface LifeOsModel {
  date: string;
  weekday: string;
  status: LifeMetric[];
  skills: SkillRow[];
  contract: ContractPanel;
  /** True when at least one Life Status metric carries a real value. */
  hasAnyStatus: boolean;
}

// ---------------------------------------------------------------- input shape

export interface LifeOsSources {
  now: number;
  date: string;
  sleepReceipts: Array<{ date: string; totalSleep: number; sleepScore: number }>;
  hydration: { entries: Array<{ dateKey: string; amountMl: number }>; goalMl: number };
  lexicon: {
    entries: Array<{ id: string; mastery: string; favorite: boolean; createdAt: number }>;
    practiceRecords: Array<{ reviewedAt: number }>;
    blocked?: boolean;
  };
  focus: { sessions: Array<{ id?: string; date: string; startTime: number; actualFocusMinutes: number; status: string }> };
  usage: { records: Array<{ dateKey: string; totalDurationMs: number }>; reliable: boolean };
  quests: {
    items: Array<{ id: string; title: string; status: string; dueAt?: string; completedAt?: string; focusedMinutes?: number }>;
    mainQuestByDate: Record<string, string>;
  };
  policy: {
    reviews: Array<{ id: string; questTitle: string; decision: string; createdAt: number }>;
    consequences: Array<{ id: string; title: string; lifecycle: string; createdAt: number; fulfilledAt?: number }>;
    baseDifficulty: number;
    intensity: number;
  };
  checkIn: { records: Array<{ date: string; kind: string; status: string; clockInAt: string | null }> };
  mood?: { valence?: number; legacyMood?: string };
}

// ---------------------------------------------------------------- formatting

const WEEKDAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

export function formatDuration(minutes: number): { value: string; unit: string } {
  const rounded = Math.max(0, Math.round(minutes));
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  if (hours <= 0) return { value: String(rest), unit: 'min' };
  if (rest === 0) return { value: String(hours), unit: 'h' };
  return { value: `${hours}h ${rest}`, unit: 'm' };
}

export function formatMl(ml: number): string {
  return `${Math.max(0, Math.round(ml)).toLocaleString('en-US')} mL`;
}

export function clockOf(timestamp: number): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

const dayKeyOf = (timestamp: number) => toLocalDateString(new Date(timestamp));
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

// ---------------------------------------------------------------- projection

export function buildLifeOsModel(sources: LifeOsSources): LifeOsModel {
  const { date } = sources;
  const today = new Date(`${date}T12:00:00`);

  // ---- sleep -------------------------------------------------------------
  const receipt = sources.sleepReceipts.find(item => item.date === date);
  const sleepMinutes = receipt ? receipt.totalSleep : undefined;
  const sleepFormatted = sleepMinutes === undefined ? undefined : formatDuration(sleepMinutes);
  const sleep: LifeMetric = receipt && sleepFormatted
    ? {
      key: 'sleep', state: 'value', label: '睡眠', tone: 'sleep',
      value: sleepFormatted.value, unit: sleepFormatted.unit,
      detail: `睡眠分數 ${Math.round(receipt.sleepScore)}`,
    }
    : { key: 'sleep', state: 'missing', label: '睡眠', tone: 'sleep', value: '', detail: '尚未記錄' };

  // ---- water -------------------------------------------------------------
  const waterEntries = sources.hydration.entries.filter(entry => entry.dateKey === date);
  const waterMl = waterEntries.reduce((sum, entry) => sum + entry.amountMl, 0);
  const goalMl = sources.hydration.goalMl;
  const waterRatio = goalMl > 0 ? clamp01(waterMl / goalMl) : undefined;
  const water: LifeMetric = waterEntries.length > 0
    ? {
      key: 'water', state: 'value', label: '飲水', tone: 'water',
      value: formatMl(waterMl), detail: `目標 ${formatMl(goalMl)}`,
      ratio: waterRatio,
      ratioLabel: waterRatio === undefined ? undefined : `${Math.round(waterRatio * 100)}%`,
    }
    : { key: 'water', state: 'missing', label: '飲水', tone: 'water', value: '', detail: `尚未記錄 · 目標 ${formatMl(goalMl)}` };

  // ---- language ----------------------------------------------------------
  const entries = sources.lexicon.entries;
  const mastered = entries.filter(entry => entry.mastery === 'mastered').length;
  const familiar = entries.filter(entry => entry.mastery === 'familiar').length;
  const learning = entries.filter(entry => entry.mastery === 'learning').length;
  const fresh = entries.filter(entry => entry.mastery === 'new').length;
  const practicedToday = sources.lexicon.practiceRecords.filter(record => dayKeyOf(record.reviewedAt) === date).length;
  const languageState: LifeMetricState = sources.lexicon.blocked ? 'missing' : entries.length > 0 ? 'value' : 'empty';
  // Life Status answers "today": practice count. The collection size and the
  // mastery mix belong to Skill Growth, so the two areas never repeat a number.
  const language: LifeMetric = {
    key: 'language', state: languageState, label: '語言', tone: 'language',
    value: entries.length > 0 || practicedToday > 0 ? String(practicedToday) : '',
    unit: entries.length > 0 || practicedToday > 0 ? '次' : undefined,
    detail: sources.lexicon.blocked
      ? '詞庫暫時無法讀取'
      : entries.length === 0
        ? '詞庫還是空的'
        : `詞庫 ${entries.length} 詞 · 掌握 ${mastered}`,
  };

  // ---- activity ----------------------------------------------------------
  const usageRecord = sources.usage.records.find(record => record.dateKey === date);
  const focusSessions = sources.focus.sessions.filter(session => session.date === date || dayKeyOf(session.startTime) === date);
  const focusMinutes = focusSessions.reduce((sum, session) => sum + (Number.isFinite(session.actualFocusMinutes) ? session.actualFocusMinutes : 0), 0);
  // A reliable ledger with no record for today is a real 0, not missing data.
  const activeMinutes = sources.usage.reliable ? (usageRecord ? usageRecord.totalDurationMs / 60_000 : 0) : undefined;
  const activityFormatted = activeMinutes === undefined ? undefined : formatDuration(activeMinutes);
  const activity: LifeMetric = !sources.usage.reliable || !activityFormatted
    ? { key: 'activity', state: 'missing', label: '活動', tone: 'activity', value: '', detail: '使用紀錄尚未就緒' }
    : {
      key: 'activity', state: activeMinutes! > 0 ? 'value' : 'empty', label: '使用時間', tone: 'activity',
      value: activityFormatted.value, unit: activityFormatted.unit,
      // This is app foreground time only. Focus minutes are a separate metric in
      // Skill Growth and are never added to (or presented as) physical activity.
      detail: '前景使用時間',
    };

  // ---- skills ------------------------------------------------------------
  const mastery: MasteryBreakdown = { mastered, familiar, learning, new: fresh, total: entries.length };
  const masteryRatio = entries.length > 0 ? clamp01(mastered / entries.length) : undefined;
  const favoriteCount = entries.filter(entry => entry.favorite).length;
  const favoriteRatio = entries.length > 0 ? clamp01(favoriteCount / entries.length) : undefined;
  const lexiconSkillDefinition: SkillRow = {
    key: 'lexicon', state: languageState, label: 'MoonLex 詞庫',
    value: entries.length > 0 ? String(entries.length) : '',
    unit: entries.length > 0 ? '詞' : undefined,
    detail: sources.lexicon.blocked
      ? '暫無資料'
      : entries.length === 0
        ? '尚未收藏詞彙'
        : `今日練習 ${practicedToday} 次`,
    mastery: entries.length > 0 ? mastery : undefined,
    ratio: masteryRatio,
    // Explicit numerators over the real total. Favourites and mastery can overlap,
    // so they are separate rows and are never stacked as shares of one whole.
    ratioLabel: masteryRatio === undefined ? undefined : `掌握 ${mastered} / ${entries.length}`,
    secondaryRatio: favoriteRatio,
    secondaryRatioLabel: favoriteRatio === undefined ? undefined : `收藏 ${favoriteCount} / ${entries.length}`,
  };
  const focusSkillFormatted = formatDuration(focusMinutes);
  const focusSkill: SkillRow = {
    key: 'focus', state: focusSessions.length > 0 ? 'value' : 'empty', label: '專注累積',
    value: focusSessions.length > 0 ? focusSkillFormatted.value : '',
    unit: focusSessions.length > 0 ? focusSkillFormatted.unit : undefined,
    detail: focusSessions.length > 0 ? `今天 ${focusSessions.length} 段完成紀錄` : '今天還沒有完成時段',
  };

  // ---- contract ----------------------------------------------------------
  const questItems = sources.quests.items.filter((item) => {
    if (item.status === 'archived') return false;
    const dueToday = typeof item.dueAt === 'string' && dayKeyOf(Date.parse(item.dueAt)) === date;
    const doneToday = typeof item.completedAt === 'string' && dayKeyOf(Date.parse(item.completedAt)) === date;
    const isMain = sources.quests.mainQuestByDate[date] === item.id;
    return dueToday || doneToday || isMain;
  });
  const doneQuest = questItems.filter(item => item.status === 'completed').length;
  const mainQuestId = sources.quests.mainQuestByDate[date];
  const mainQuest = mainQuestId ? sources.quests.items.find(item => item.id === mainQuestId) : undefined;
  const questRatio = questItems.length > 0 ? clamp01(doneQuest / questItems.length) : undefined;

  const reviewsToday = sources.policy.reviews.filter(review => dayKeyOf(review.createdAt) === date);
  const openConsequences = sources.policy.consequences.filter(item => item.lifecycle === 'pending' || item.lifecycle === 'revealed' || item.lifecycle === 'active');
  const fulfilledToday = sources.policy.consequences.filter(item => item.lifecycle === 'fulfilled'
    && ((item.fulfilledAt !== undefined && dayKeyOf(item.fulfilledAt) === date) || dayKeyOf(item.createdAt) === date)).length;

  const checkInToday = sources.checkIn.records.find(record => record.date === date && record.kind === 'clock_in');
  const reviewRows: ContractPanel['review']['rows'] = [];
  if (checkInToday?.clockInAt) {
    const at = Date.parse(checkInToday.clockInAt);
    if (Number.isFinite(at)) {
      reviewRows.push({
        id: `checkin-${checkInToday.date}`, at,
        kind: 'checkin',
        label: checkInToday.status === 'completed' || checkInToday.status === 'late' ? '完成報備' : '報備未完成',
        detail: '',
      });
    }
  }
  for (const item of questItems) {
    if (item.status !== 'completed' || !item.completedAt) continue;
    reviewRows.push({ id: `quest-${item.id}`, at: Date.parse(item.completedAt), kind: 'quest', label: `完成任務 · ${item.title}`, detail: '' });
  }
  for (const review of reviewsToday) {
    reviewRows.push({
      id: `review-${review.id}`, at: review.createdAt, kind: 'review',
      label: `審核 · ${review.questTitle}`,
      detail: review.decision === 'approved' ? '通過' : review.decision === 'conditional' ? '有條件' : '未通過',
    });
  }
  for (const consequence of sources.policy.consequences) {
    if (dayKeyOf(consequence.createdAt) !== date) continue;
    reviewRows.push({
      id: `consequence-${consequence.id}`, at: consequence.createdAt, kind: 'consequence',
      label: `後果 · ${consequence.title}`,
      detail: consequence.lifecycle === 'fulfilled' ? '已完成' : consequence.lifecycle === 'active' ? '執行中' : consequence.lifecycle === 'revealed' ? '已揭曉' : '待抽取',
    });
  }
  for (const session of focusSessions) {
    reviewRows.push({
      id: `focus-${session.id ?? session.startTime}`, at: session.startTime, kind: 'focus',
      label: `專注 · ${Math.round(session.actualFocusMinutes)} 分`,
      detail: session.status === 'completed' ? '完成' : '中斷',
    });
  }
  const uniqueRows = new Map<string, ContractPanel['review']['rows'][number]>();
  for (const row of reviewRows) if (!uniqueRows.has(row.id)) uniqueRows.set(row.id, row);
  const orderedRows = [...uniqueRows.values()].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));

  const contract: ContractPanel = {
    quests: {
      state: questItems.length > 0 ? 'value' : 'empty',
      total: questItems.length,
      done: doneQuest,
      ratio: questRatio,
      mainTitle: mainQuest?.title,
      items: questItems
        .sort((a, b) => Number(b.status === 'completed') - Number(a.status === 'completed'))
        .slice(0, 4)
        .map(item => ({
          id: item.id, title: item.title, status: item.status, main: item.id === mainQuestId,
          focusedMinutes: item.focusedMinutes,
        })),
    },
    rulebook: {
      state: reviewsToday.length > 0 || openConsequences.length > 0 ? 'value' : 'empty',
      reviewsToday: reviewsToday.length,
      approved: reviewsToday.filter(review => review.decision === 'approved').length,
      conditional: reviewsToday.filter(review => review.decision === 'conditional').length,
      rejected: reviewsToday.filter(review => review.decision === 'rejected').length,
      openConsequences: openConsequences.length,
      fulfilledToday,
      baseDifficulty: sources.policy.baseDifficulty,
      intensity: sources.policy.intensity,
    },
    review: {
      state: orderedRows.length > 0 ? 'value' : 'empty',
      rows: orderedRows.slice(0, 8),
    },
    checkIn: checkInToday
      ? { state: 'value', status: checkInToday.status, at: checkInToday.clockInAt ? clockOf(Date.parse(checkInToday.clockInAt)) : undefined }
      : { state: 'missing' },
  };

  const status = [sleep, water, language, activity];
  return {
    date,
    weekday: WEEKDAYS[today.getDay()] ?? '',
    status,
    skills: [lexiconSkillDefinition, focusSkill],
    contract,
    hasAnyStatus: status.some(metric => metric.state === 'value'),
  };
}

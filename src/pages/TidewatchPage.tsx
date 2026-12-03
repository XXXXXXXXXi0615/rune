import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { resolveRuneOrbAvatarAsset } from '@/components/branding/runeBrandAssets';
import { QuickCheckInPanel } from '@/components/tidewatch/QuickCheckInPanel';
import { CheckInIsland } from '@/components/tidewatch/CheckInIsland';
import { UsageStatusContent } from '@/components/usage/UsageControlPanel';
import { AgentLivePanel } from '@/components/tidewatch/AgentLivePanel';
import { RuneDevelopmentRoadmap } from '@/components/tidewatch/RuneDevelopmentRoadmap';
import { TerminalFocusSection } from '@/components/tidewatch/TerminalFocusSection';
import { LifeOsToday } from '@/components/tidewatch/LifeOsToday';
import { buildLifeOsModel } from '@/features/tidewatch/lifeOs/lifeOsModel';
import { useQuestStore } from '@/store/useQuestStore';
import { useMoonLexStore, getMoonLexPersistenceStatus } from '@/store/useMoonLexStore';
import { useTidewatchPolicyStore } from '@/features/tidewatch/reviewPolicyStore';
import { TerminalTimeline } from '@/components/tidewatch/TerminalTimeline';
import type { ActivityTimelineRow, FocusTimelineFilter } from '@/features/focus/focusHistory';
import { HourChart, RoutineChart, WeekChart, WritingChart, terminalDuration, terminalTime } from '@/components/tidewatch/TerminalCharts';
import { loadActivityTraceSnapshot } from '@/features/tidewatch/repository';
import { projectTrace, type TraceSource } from '@/features/tidewatch/traceProjection';
import { useActivityLedgerStore } from '@/features/tidewatch/activityLedgerStore';
import { connectLiveTelemetry, liveTelemetry } from '@/features/tidewatch/liveTelemetry';
import { useCheckInStore } from '@/features/tideclock/useCheckInStore';
import { activityByHour } from '@/features/tidewatch/terminalProjection';
import {
  addTerminalNote, onTerminalEventsChanged, readTerminalEvents, readTerminalWallpaper, terminalPresence,
  type TerminalActor, type TerminalEvent,
} from '@/features/tidewatch/terminalEvents';
import { useNow } from '@/hooks/useNow';
import { selectAgentAvatar, useAppStore } from '@/store/useAppStore';
import { useUsageStore } from '@/store/useUsageStore';
import { useDailyMoodStore } from '@/store/useDailyMoodStore';
import { useHydrationStore } from '@/store/useHydrationStore';
import { resolveCurrentUserAvatar } from '@/utils/resolveCurrentUserAvatar';
import { countWritingGraphemes } from '@/utils/countWritingGraphemes';
import { toLocalDateString } from '@/utils/date';
import { t } from '@/i18n';
import { TerminalProfile, terminalShelves, type TerminalShelf } from '@/components/tidewatch/TerminalProfile';
import { TerminalWallpaperImage } from '@/components/tidewatch/TerminalWallpaperImage';
import type { TerminalWallpaper } from '@/features/tidewatch/terminalWallpaper';
import { TerminalCommand, type TerminalReply } from '@/components/tidewatch/TerminalCommand';
import { stageTerminalChatDraft } from '@/features/tidewatch/terminalChatDraft';
import { BUILTIN_LUNARIS_ID } from '@/store/useCharacterStore';
import { useCountdownStore, selectCountdownEvents } from '@/features/countdown/useCountdownStore';
import { selectAnniversaryProjection } from '@/features/anniversary/anniversarySelectors';
import './TidewatchPage.css';
import './TidewatchTerminal.css';

const emptyTrace: TraceSource = { events: [], aggregates: [], legacyCount: 0 };

function Metric({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return <div className="lg-surface terminal-metric"><dt>{label}</dt><dd>{value}</dd>{note && <dd className="terminal-note">{note}</dd>}</div>;
}

type TodayPanel = 'checkin' | 'routine';

function TodayMetricDialog({ panel, title, closeLabel, onClose, children }: {
  panel: TodayPanel;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog ref={dialogRef} id={`terminal-${panel}-dialog`}
    className="terminal-metric-dialog rp-surface dt-crystal-checkin"
    aria-labelledby="terminal-metric-dialog-title"
    data-routine-picker-host={panel === 'routine' ? '' : undefined}
    onCancel={event => {
      event.preventDefault();
      onClose();
    }}
    onPointerDown={event => { pressedBackdrop.current = event.target === event.currentTarget; }}
    onClick={event => {
      if (pressedBackdrop.current && event.target === event.currentTarget) onClose();
      pressedBackdrop.current = false;
    }}>
    <header className="rp-protocol-title">
      <h2 id="terminal-metric-dialog-title">{title}</h2>
      <button type="button" autoFocus data-boundary-action="close" aria-label={closeLabel} onClick={onClose}>×</button>
    </header>
    <div className="dt-dock-body">{children}</div>
  </dialog>;
}

export function TidewatchPage() {
  const [params, setParams] = useSearchParams();
  const view: TerminalActor = params.get('view') === 'agent' ? 'agent' : 'user';
  const setView = (next: TerminalActor) => setParams(previous => {
    const updated = new URLSearchParams(previous);
    if (next === 'agent') updated.set('view', next);
    else updated.delete('view');
    return updated;
  }, { replace: true });
  const navigate = useNavigate();
  const legacyHistory = params.get('focusView') === 'statistics';
  const requestedShelf = legacyHistory ? 'timeline' : params.get('shelf');
  useEffect(() => {
    if (!legacyHistory) return;
    setParams(previous => {
      const updated = new URLSearchParams(previous);
      updated.set('shelf', 'timeline'); updated.set('filter', 'focus');
      updated.delete('focusView'); updated.delete('panel');
      return updated;
    }, { replace: true });
  }, [legacyHistory, setParams]);
  const resolveShelf = (value: string | null): TerminalShelf | undefined => value === 'focus' ? 'more' : terminalShelves.find(item => item === value);
  const [shelf, setShelf] = useState<TerminalShelf>(() => resolveShelf(requestedShelf) ?? 'today');
  const [todayPanel, setTodayPanel] = useState<TodayPanel | null>(null);
  const moodLeaveGuard = useRef<(() => boolean) | null>(null);
  useEffect(() => {
    const next = resolveShelf(requestedShelf);
    if (!next) return;
    if (moodLeaveGuard.current?.() === false) {
      setParams(previous => {
        const updated = new URLSearchParams(previous);
        updated.delete('shelf'); updated.delete('focusView');
        return updated;
      }, { replace: true });
      return;
    }
    setShelf(next);
  }, [requestedShelf, setParams]);
  const selectShelf = (next: TerminalShelf, nextFilter?: FocusTimelineFilter) => {
    setShelf(next);
    setParams(previous => {
      const updated = new URLSearchParams(previous);
      updated.set('shelf', next === 'more' ? 'focus' : next);
      updated.delete('focusView');
      if (next !== 'timeline' || nextFilter === 'all') updated.delete('filter');
      else if (nextFilter) updated.set('filter', nextFilter);
      return updated;
    }, { replace: true });
  };
  const changeShelf = (next: TerminalShelf) => {
    if (next !== shelf && moodLeaveGuard.current?.() === false) return;
    selectShelf(next);
  };
  const changeView = (next: TerminalActor) => { if (next !== view && moodLeaveGuard.current?.() === false) return; setView(next); };
  useEffect(() => {
    if (view !== 'user' || params.get('panel') !== 'checkin') return;
    setShelf('today');
    setTodayPanel('checkin');
  }, [params, view]);
  const closeTodayPanel = () => {
    if (moodLeaveGuard.current?.() === false) return;
    setTodayPanel(null);
    if (params.get('panel') === 'checkin') {
      const next = new URLSearchParams(params);
      next.delete('panel');
      setParams(next, { replace: true });
    }
  };
  useEffect(() => {
    const guardLinks = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest('a[href]') as HTMLAnchorElement | null;
      if (!link || link.target === '_blank' || link.href === window.location.href) return;
      if (moodLeaveGuard.current?.() === false) { event.preventDefault(); event.stopPropagation(); }
    };
    document.addEventListener('click', guardLinks, true);
    return () => document.removeEventListener('click', guardLinks, true);
  }, []);
  const [dismissedDay, setDismissedDay] = useState('');
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const requestedFilter = legacyHistory ? 'focus' : params.get('filter');
  const filter: FocusTimelineFilter = requestedFilter === 'focus' || requestedFilter === 'user' || requestedFilter === 'agent' ? requestedFilter : 'all';
  const setFilter = (next: FocusTimelineFilter) => setParams(previous => {
    const updated = new URLSearchParams(previous);
    if (next === 'all') updated.delete('filter');
    else updated.set('filter', next);
    return updated;
  }, { replace: true });
  const reduceMotion = useReducedMotion();
  const language = useAppStore(state => state.language);
  const copy = (key: string) => t(`terminal.${key}`, language);
  const now = useNow('minute');
  const nowMs = now.getTime();
  const date = toLocalDateString(now);
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const records = useUsageStore(state => state.dailyRecords);
  const session = useUsageStore(state => state.currentSession);
  const sessions = useUsageStore(state => state.sessions);
  const tracking = useUsageStore(state => state.isTracking);
  const boundary = useUsageStore(state => state.boundary);
  const durability = useUsageStore(state => state.durability);
  const reliable = durability === 'ready' && boundary.clock.integrity === 'ok';
  const persistence = useActivityLedgerStore(state => state.semanticPersistence);
  const [source, setSource] = useState(emptyTrace);
  const [events, setEvents] = useState<TerminalEvent[]>([]);
  const [wallpaper, setWallpaper] = useState<TerminalWallpaper>();
  useEffect(() => {
    let active = true;
    void readTerminalWallpaper().then(value => { if (active) setWallpaper(value); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const [traceFailed, setTraceFailed] = useState(false);
  const [eventFailed, setEventFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void loadActivityTraceSnapshot().then(value => {
      if (active) { setSource(value); setTraceFailed(false); }
    }, () => { if (active) setTraceFailed(true); });
    return () => { active = false; };
  }, [persistence, nowMs]);

  useEffect(() => {
    let active = true;
    let generation = 0;
    const read = () => {
      const request = ++generation;
      void readTerminalEvents(weekStart).then(rows => {
        if (active && request === generation) { setEvents(rows); setEventFailed(false); }
      }, () => { if (active && request === generation) setEventFailed(true); });
    };
    read();
    const stop = onTerminalEventsChanged(read);
    document.addEventListener('visibilitychange', read);
    return () => { active = false; stop(); document.removeEventListener('visibilitychange', read); };
  }, [weekStart]);

  const telemetry = useSyncExternalStore(liveTelemetry.subscribe, liveTelemetry.getSnapshot);
  useEffect(() => { if (view === 'agent') return connectLiveTelemetry(); }, [view]);
  const countdowns = useCountdownStore(selectCountdownEvents);
  const calendar = useAppStore(state => state.customEvents);
  const profileId = useAppStore(state => state.auth.localIdentity?.profileId);
  const profile = useAppStore(state => state.profile);
  const name = useAppStore(state => state.userName);
  const partner = useAppStore(state => state.partner);
  const conversations = useAppStore(state => state.conversations);
  const runtimeLogs = useAppStore(state => state.agentRuntimeLogs);
  const sleep = useAppStore(state => state.sleepReceipts?.find(item => item.date === date));
  const checkins = useCheckInStore(state => state.records);
  const mood = useDailyMoodStore(state => state.moods[date]);
  const water = useHydrationStore(state => state.entries);
  const waterGoal = useHydrationStore(state => state.settings.dailyGoalMl);
  const lexiconEntries = useMoonLexStore(state => state.entries);
  const lexiconPractice = useMoonLexStore(state => state.practiceRecords);
  const focusLog = useAppStore(state => state.focusSessionLog);
  const quests = useQuestStore(state => state.quests);
  const mainQuestByDate = useQuestStore(state => state.mainQuestByDate);
  const reviews = useTidewatchPolicyStore(state => state.reviews);
  const consequences = useTidewatchPolicyStore(state => state.consequences);
  const policyPreferences = useTidewatchPolicyStore(state => state.preferences);
  const consequencePreferences = useTidewatchPolicyStore(state => state.consequencePreferences);
  const hydratePolicy = useTidewatchPolicyStore(state => state.hydrate);
  useEffect(() => { void hydratePolicy(); }, [hydratePolicy]);
  const userAvatar = resolveCurrentUserAvatar(profile, name);
  const agentAvatar = selectAgentAvatar(partner);
  const latestVisible = events.findLast(event => event.actor === 'user' && event.meta?.heartbeat !== 'hidden');
  const userState = terminalPresence(latestVisible?.ts, Math.max(nowMs, latestVisible?.ts ?? 0));
  const agentState = telemetry.connection === 'running' ? 'thinking' : telemetry.connection === 'ready' ? 'online'
    : telemetry.connection === 'completed' ? 'idle' : 'disconnected';
  const lastAgent = telemetry.connection === 'disconnected' ? undefined : telemetry.current?.updatedAt;

  const projection = projectTrace(source, records, session, now, tracking);
  const days = projection.range(7);
  const today = projection.today;
  const usage = days.map(day => reliable ? day.usage : undefined);
  const weekTotal = usage.some(value => value !== undefined) ? usage.reduce<number>((sum, value) => sum + (value ?? 0), 0) : undefined;
  const duration = (ms: number | undefined) => ms === undefined ? copy('missing') : terminalDuration(ms, copy);
  const characters = (count: number | undefined) => count === undefined ? copy('missing') : `${count.toLocaleString(language)} ${copy('characters')}`;
  const moduleLabel = (id: string) => copy(`module.${id}`);
  const userHours = useMemo(() => activityByHour(
    tracking && session ? [...sessions, session] : sessions, weekStart, nowMs,
  ), [sessions, session, tracking, weekStart, nowMs]);
  const modules = new Map<string, number>();
  if (reliable) for (const day of days) for (const [id, ms] of Object.entries(day.modules)) {
    if (ms > 0) modules.set(id, (modules.get(id) ?? 0) + ms);
  }
  const moduleTotal = [...modules.values()].reduce((a, b) => a + b, 0);

  const replies = useMemo(() => {
    const seen = new Set<string>();
    return conversations.flatMap(conversation => conversation.messages.flatMap(message => {
      if (message.sender !== 'assistant' || message.revoked || message.deletedAt || message.deletedForSelfAt
        || message.deletedForAllAt || message.ephemeral || seen.has(message.id)) return [];
      const ts = Date.parse(message.time);
      if (!(ts >= weekStart && ts <= Date.now())) return [];
      seen.add(message.id);
      const textLength = message.type === 'text' ? countWritingGraphemes(message.content) : undefined;
      return [{ id: message.id, ts, textLength }];
    }));
  }, [conversations, weekStart]);
  const todayReplies = replies.filter(reply => reply.ts >= dayStart);
  const average = (values: (number | undefined)[]) => {
    const available = values.filter((value): value is number => value !== undefined);
    return available.length ? available.reduce((a, b) => a + b, 0) / available.length : undefined;
  };
  const replyLength = average(todayReplies.map(reply => reply.textLength));
  const completedChatRuns = (runtimeLogs ?? []).filter(run => run.source === 'chat' && run.status === 'completed'
    && run.finishedAt !== undefined && run.finishedAt >= run.startedAt);
  const lastModel = completedChatRuns.reduce<typeof completedChatRuns[number] | undefined>(
    (latest, run) => !latest || run.finishedAt! > latest.finishedAt! ? run : latest, undefined,
  )?.model;
  const replyLatency = average(completedChatRuns.filter(run => run.finishedAt! >= dayStart && run.finishedAt! <= nowMs)
    .map(run => run.finishedAt! - run.startedAt));
  const replyHours = Array<number>(24).fill(0);
  for (const reply of replies) replyHours[new Date(reply.ts).getHours()]++;

  const completedCheckins = checkins.filter(record => record.kind === 'clock_in' && (record.status === 'completed' || record.status === 'late'));
  const checked = completedCheckins.find(record => record.date === date);
  const rows: ActivityTimelineRow[] = [
    ...events.flatMap(event => event.type === 'note' && event.meta?.note ? [{ ...event, label: event.meta.note }] : []),
    ...events.filter(event => !event.meta?.heartbeat && ['open', 'view', 'tool'].includes(event.type)).map(event => ({
      ...event, label: event.type === 'tool' ? copy('tool') : `${copy('open')} ${moduleLabel(event.target)}`,
    })),
    ...source.events.map(event => ({
      id: event.id, ts: event.occurredAt, actor: event.actor,
      label: copy(event.kind === 'text_committed' ? 'wrote' : event.kind === 'agent_started' ? 'started' : 'completed'),
    })),
    ...completedCheckins.filter(record => record.clockInAt).map(record => ({
      id: record.id, ts: Date.parse(record.clockInAt!), actor: 'user' as const, label: copy('checked'),
    })),
    ...replies.map(reply => ({ ...reply, actor: 'agent' as const, label: copy('replied') })),
  ];
  const lastAction = rows.filter(row => row.actor === 'agent').sort((a, b) => b.ts - a.ts)[0];

  const lifeOsModel = useMemo(() => buildLifeOsModel({
    now: nowMs,
    date,
    sleepReceipts: sleep ? [{ date: sleep.date, totalSleep: sleep.totalSleep, sleepScore: sleep.sleepScore }] : [],
    hydration: { entries: water.map(entry => ({ dateKey: entry.dateKey, amountMl: entry.amountMl })), goalMl: waterGoal },
    lexicon: {
      entries: lexiconEntries.map(entry => ({ id: entry.id, mastery: entry.mastery, favorite: entry.favorite, createdAt: entry.createdAt })),
      practiceRecords: lexiconPractice.map(record => ({ reviewedAt: record.reviewedAt })),
      blocked: getMoonLexPersistenceStatus().mode === 'blocked',
    },
    focus: {
      sessions: focusLog.map(session => ({
        id: session.id, date: session.date, startTime: session.startTime,
        actualFocusMinutes: session.actualFocusMinutes, status: session.status,
      })),
    },
    usage: { records: records.map(record => ({ dateKey: record.dateKey, totalDurationMs: record.totalDurationMs })), reliable },
    quests: {
      items: quests.map(quest => ({
        id: quest.id, title: quest.title, status: quest.status, dueAt: quest.dueAt,
        completedAt: quest.completedAt, focusedMinutes: quest.focusedMinutes,
      })),
      mainQuestByDate,
    },
    policy: {
      reviews: reviews.map(review => ({
        id: review.id, questTitle: review.questTitleSnapshot, decision: review.decision.decision, createdAt: review.createdAt,
      })),
      consequences: consequences.map(item => ({
        id: item.id, title: item.selectedItemSnapshot?.title ?? item.questTitleSnapshot,
        lifecycle: item.lifecycle, createdAt: item.createdAt, fulfilledAt: item.fulfilledAt,
      })),
      baseDifficulty: policyPreferences.baseDifficulty,
      intensity: consequencePreferences.intensity,
    },
    checkIn: {
      records: checkins.map(record => ({ date: record.date, kind: record.kind, status: record.status, clockInAt: record.clockInAt })),
    },
  }), [nowMs, date, sleep, water, waterGoal, lexiconEntries, lexiconPractice, focusLog, records, reliable,
    quests, mainQuestByDate, reviews, consequences, policyPreferences.baseDifficulty,
    consequencePreferences.intensity, checkins]);
  const actorAvatar = (actor: TerminalActor, size = 32) => (
    <span className="terminal-avatar" aria-hidden="true">
      <AvatarImage avatarConfig={actor === 'user' ? userAvatar.avatarImage : agentAvatar}
        canonicalSrc={actor === 'agent' ? resolveRuneOrbAvatarAsset() : undefined}
        initial={actor === 'user' ? userAvatar.initial : partner.avatarInitial || 'R'}
        color={actor === 'user' ? userAvatar.color : partner.avatarColor || 'char'} size={size} fallbackStyle="initial"
        frameFor={actor === 'user' ? 'user' : undefined} />
      <i data-state={actor === 'user' ? userState : agentState} />
    </span>
  );
  const pair = useMemo(() => selectAnniversaryProjection({ asOfDate: date, countdownEvents: countdowns, calendarEntries: calendar })
    .filter(item => item.kind === 'anniversary' && item.daysElapsed !== null && item.daysElapsed >= 0
      && item.identitySubjects.some(subject => subject.role === 'user' && subject.identityId === profileId)
      && item.identitySubjects.some(subject => subject.role === 'agent' && subject.identityId === partner.id))
    .sort((a, b) => Number(b.pinnedToHome) - Number(a.pinnedToHome) || a.originDate.localeCompare(b.originDate))[0],
  [date, countdowns, calendar, profileId, partner.id]);
  const moodValue = !mood ? copy('missing') : mood.valence !== undefined ? `${mood.valence} / 10` : copy(mood.legacyMood!);
  const todaySummary = `${copy('today')} · ${copy('active')} ${duration(reliable ? today.usage : undefined)} · ${copy('input')} ${characters(today.metrics.userCommittedGraphemes)} · ${copy(checked ? 'checked' : 'unchecked')}`;
  const weekSummary = `${copy('weekTotal')} · ${duration(weekTotal)}`;
  const submitCommand = async (text: string): Promise<TerminalReply> => {
    if (text === '/today') { selectShelf('today'); return { text: todaySummary, kind: 'summary' }; }
    if (text === '/week') { changeShelf('trends'); return { text: weekSummary, kind: 'summary' }; }
    if (text === '/mood') { selectShelf('today'); return { text: `${copy('mood')} · ${moodValue}`, kind: 'summary' }; }
    if (text.startsWith('/')) return { text: copy('commandHelp'), kind: 'short' };
    if (moodLeaveGuard.current?.() === false) return { text: '', kind: 'short' };
    await addTerminalNote(text);
    selectShelf('timeline', 'all');
    return { text: copy('noteSaved'), kind: 'short' };
  };
  const askRune = (text: string) => {
    if (moodLeaveGuard.current?.() === false) return '';
    const target = [...conversations].filter(conversation => !conversation.archived && conversation.kind !== 'group'
      && conversation.type !== 'group' && (!conversation.characterIds?.length
        || (conversation.characterIds.length === 1 && conversation.characterIds[0] === BUILTIN_LUNARIS_ID)))
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!target) return copy('askNoChat');
    stageTerminalChatDraft(target.id, [text || copy('askDefault'), todaySummary, weekSummary, `${copy('mood')} · ${moodValue}`].join('\n'));
    navigate(`/chat/${encodeURIComponent(target.id)}`);
  };

  return <section className="view tidewatch-page terminal-page lg-scroll" aria-labelledby="terminal-page-name" data-testid="tidewatch-page-root" data-wallpaper={wallpaper ? 'custom' : 'inherited'}>
    <h1 id="terminal-page-name" className="terminal-visually-hidden">{copy('name')}</h1>
    {wallpaper && <div className="terminal-wallpaper-layer" aria-hidden="true">
      <div className="terminal-wallpaper-viewport"><TerminalWallpaperImage wallpaper={wallpaper} className="terminal-wallpaper-image" alt="" /></div>
    </div>}
    <div className="terminal-shell">
      <TerminalProfile actor={view} avatar={actorAvatar} onActor={changeView} shelf={shelf} onShelf={changeShelf}
        copy={copy} reduce={Boolean(reduceMotion)}
        together={pair?.daysElapsed == null ? undefined : pair.daysElapsed + 1}
        status={copy(agentState)}
        hint={view === 'user' && !checked && dismissedDay !== date ? copy('unchecked') : undefined}
        dismissHint={() => setDismissedDay(date)}
        details={<>
          <span>{copy('last')} {terminalTime(lastAgent)}</span><span>{copy(lastModel ? 'lastModel' : 'model')} · {lastModel || copy('missing')}</span>
          {lastAction && <span>{copy('lastAction')} · {lastAction.label}</span>}
        </>} />
      <div hidden id={`tidewatch-${view === 'user' ? 'agent' : 'user'}-panel`} />
      <div role="tabpanel" id={`tidewatch-${view}-panel`} aria-labelledby={`tidewatch-${view}-tab`}
        data-testid={`tidewatch-${view}-view`} className="terminal-panel">
        <TerminalCommand copy={copy} onSubmit={submitCommand} onAsk={askRune} />
        <motion.div className="terminal-feed" key={shelf} initial={{ opacity: 0, x: reduceMotion ? 0 : 12 }} animate={{ opacity: 1, x: 0 }}
          transition={{ duration: reduceMotion ? .15 : .18 }}
          onTouchStart={event => {
            touchStart.current = null;
            if ((event.target as Element).closest('button, input, a, summary') || event.touches.length !== 1) return;
            const touch = event.touches[0];
            touchStart.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchCancel={() => { touchStart.current = null; }}
          onTouchEnd={event => {
            const start = touchStart.current;
            touchStart.current = null;
            if (!start || !event.changedTouches.length) return;
            const touch = event.changedTouches[0];
            const dx = touch.clientX - start.x;
            if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(touch.clientY - start.y) * 1.5) return;
            const next = terminalShelves[terminalShelves.indexOf(shelf) + (dx < 0 ? 1 : -1)];
            if (next) changeShelf(next);
          }}>
        {shelf === 'today' && <>
        {view === 'user' ? <LifeOsToday
          model={lifeOsModel}
          secondary={{
            input: characters(today.metrics.userCommittedGraphemes),
            week: duration(weekTotal),
            session: duration(reliable ? boundary.episode.accruedMs : undefined),
            usage: duration(reliable ? today.usage : undefined),
          }}
          onOpenCheckin={() => setTodayPanel('checkin')}
          onOpenRoutine={() => setTodayPanel('routine')}
          onOpenQuests={() => navigate('/quests', { state: { returnTo: '/tidewatch' } })}
          legacy={<>
            <details className="terminal-details" data-testid="terminal-legacy-operations">
              <summary>{copy('tasks')}</summary>
              <QuickCheckInPanel />
            </details>
            <p className="terminal-note">{copy('presenceHint')}</p>
          </>}
        /> : <section className="terminal-section">
          <header><h2>{copy('today')}</h2><time dateTime={date}>{date}</time></header>
          <dl className="terminal-metrics">
            <Metric label={copy('agentActive')} value={copy('missing')} />
            <Metric label={copy('input')} value={copy('missing')} />
            <Metric label={copy('checkin')} value={copy('missing')} />
            <Metric label={copy('mood')} value={copy('missing')} />
          </dl>
          <dl className="terminal-secondary">
            <div><dt>{copy('count')}</dt><dd>{todayReplies.length || copy('missing')}</dd></div>
            <div><dt>{copy('length')}</dt><dd>{characters(replyLength === undefined ? undefined : Math.round(replyLength))}</dd></div>
            <div><dt>{copy('latency')}</dt><dd>{replyLatency === undefined ? copy('missing') : `${(replyLatency / 1000).toFixed(1)} ${copy('seconds')}`}</dd></div>
          </dl>
        </section>}
        {view === 'agent' && agentState === 'disconnected' && <p className="terminal-note">{copy('roomHint')}</p>}
        </>}
        {shelf === 'timeline' && <TerminalTimeline key={filter} activities={rows} dayStart={dayStart}
          filter={filter} onFilter={setFilter} copy={copy} unavailable={traceFailed || eventFailed} />}

        {shelf === 'trends' && <>
        <section className="terminal-section">
          <h2>{copy('week')}</h2>
          <WeekChart key={view} days={days} values={view === 'user' ? usage : days.map(() => undefined)} copy={copy} />
        </section>
        <section className="terminal-section">
          <h2>{copy('hourly')}</h2>
          <HourChart key={view} values={view === 'user' ? userHours.hours : replyHours}
            observed={view === 'user' ? reliable && userHours.observed : replies.length > 0}
            format={view === 'user' ? duration : count => `${count}`} copy={copy} />
        </section>
        <section className="terminal-section">
          <h2>{copy('modules')}</h2>
          {view === 'user' && moduleTotal > 0 ? <ul className="terminal-distribution">
            {[...modules].sort((a, b) => b[1] - a[1]).map(([id, ms]) => <li key={id}>
              <span>{moduleLabel(id)}</span><meter aria-label={moduleLabel(id)} min={0} max={moduleTotal} value={ms} />
              <span>{Math.round(ms * 100 / moduleTotal)}%</span>
            </li>)}
          </ul> : <p>{copy('missing')}</p>}
        </section>
        <section className="terminal-section">
          <h2>{copy('writingTrend')}</h2>
          {view === 'user' ? <WritingChart days={days} copy={copy} /> : <p>{copy('missing')}</p>}
        </section>
        </>}
        {shelf === 'routine' && <section className="terminal-section"><h2>{copy('routine')}</h2>
          <p>{view === 'user' && sleep ? duration(sleep.totalSleep * 60_000) : copy('missing')}</p>
        </section>}
        {shelf === 'routine' && view === 'user' && <section className="terminal-section">
          <h2>{copy('estimate')}</h2><p className="terminal-note">{copy('estimateHint')}</p>
          {reliable && <RoutineChart days={days} intervals={userHours.daily} />}
          <ul className="terminal-estimates">{days.map(day => {
            const interval = reliable ? userHours.daily.get(day.date) : undefined;
            return <li key={day.date}><time>{day.date}</time><span>{interval ? `${terminalTime(interval.first)} – ${terminalTime(interval.last)}` : '—'}</span></li>;
          })}</ul>
        </section>}

        {shelf === 'more' && <TerminalFocusSection onClose={() => changeShelf('today')}>
          <details className="terminal-details" data-testid="terminal-engineering-info">
            <summary>{copy('engineering')}</summary>
            <h3>{copy('dataInfo')}</h3><p>{copy('coverage')}</p>
            {view === 'agent' && <AgentLivePanel />}
            <RuneDevelopmentRoadmap />
          </details>
        </TerminalFocusSection>}
        </motion.div>
      </div>
    </div>
    <AnimatePresence>
      {view === 'user' && shelf === 'today' && todayPanel === 'checkin' &&
        <CheckInIsland key="checkin" onClose={closeTodayPanel} leaveGuard={moodLeaveGuard} />}
    </AnimatePresence>
    {view === 'user' && shelf === 'today' && todayPanel === 'routine' && (
      <TodayMetricDialog key={todayPanel} panel={todayPanel} title={copy(todayPanel)} closeLabel={t('audio.close', language)}
        onClose={closeTodayPanel}>
        <UsageStatusContent />
      </TodayMetricDialog>
    )}
  </section>;
}

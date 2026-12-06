import { useMemo, useState } from 'react';
import { calculateFlowDayClock, calendarDateKey, calendarDateTimeParts, getFlowDayBoundaryKeys, solarToLunarDate, type FlowDayPillar } from '@/calendar/core';
import { CelestialClockSheet } from '@/components/celestial/CelestialClockSheet';
import { buildDailyCelestialBulletin } from '@/features/celestial/dailyTransit';
import { useNatalProfileStore } from '@/features/celestial/useNatalProfileStore';
import { useNow } from '@/hooks/useNow';
import { useAppStore } from '@/store/useAppStore';
import { useHomeClockStore } from '@/store/useHomeClockStore';
import '@/components/celestial/CelestialClock.css';

type PillarPriority = 'year' | 'month' | 'day' | 'hour';

/** Presentation-only pillar ordinal. The pillar values themselves are untouched. */
const PILLAR_LABELS: Record<PillarPriority, string> = { year: '年', month: '月', day: '日', hour: '時' };

function Pillar({ title, value, priority }: { title: string; value: FlowDayPillar; priority: PillarPriority }) {
  return (
    <div className="fdc-pillar-column" data-pillar={priority} aria-label={`${title}：${value.label}`}>
      <div className="fdc-glass-capsule">
        <div className="fdc-ganzhi-chars">
          <div className="fdc-char-box">
            <div className="fdc-char-text fdc-stem" data-element={value.stemElement} aria-hidden="true">{value.stem}</div>
          </div>
          <div className="fdc-capsule-divider" aria-hidden="true" />
          <div className="fdc-char-box">
            <div className="fdc-char-text fdc-branch" data-element={value.branchElement} aria-hidden="true">{value.branch}</div>
          </div>
        </div>
      </div>
      <span className="fdc-pillar-label" aria-hidden="true">{PILLAR_LABELS[priority]}</span>
    </div>
  );
}

const CN_NUMERALS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;
const CN_WEEKDAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'] as const;

/** 1–31 → Chinese numeral, e.g. 10 → 十, 21 → 二十一. Presentation only. */
function toChineseNumeral(value: number): string {
  if (value <= 0) return CN_NUMERALS[0];
  if (value < 10) return CN_NUMERALS[value];
  if (value === 10) return '十';
  if (value < 20) return `十${CN_NUMERALS[value - 10]}`;
  const tens = Math.floor(value / 10);
  const ones = value % 10;
  return `${CN_NUMERALS[tens]}十${ones > 0 ? CN_NUMERALS[ones] : ''}`;
}

/** Cozy date line, e.g. 十月十日 · 週六. Presentation only — no calendar math. */
function formatCozyDate(date: Date): string {
  return `${toChineseNumeral(date.getMonth() + 1)}月${toChineseNumeral(date.getDate())}日 · ${CN_WEEKDAYS[date.getDay()]}`;
}

export function MoonGlassClock({ compact = false }: { compact?: boolean }) {
  const now = useNow('second');
  const language = useAppStore((state) => state.language);
  const profileId = useAppStore((state) => state.auth.localIdentity?.profileId ?? 'local-profile');
  const settings = useHomeClockStore((state) => state.settings);
  const natalProfile = useNatalProfileStore((state) => state.profiles[profileId] ?? null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const keys = getFlowDayBoundaryKeys(now);
  const model = useMemo(
    () => calculateFlowDayClock(now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keys.year, keys.month, keys.day, keys.hour],
  );
  const date = language === 'en'
    ? new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
    : formatCozyDate(now);

  // Flow Day has one presentation contract in every locale: 00–23, no day period.
  const time = calendarDateTimeParts(now, model.timezone);
  const lunar = useMemo(() => solarToLunarDate(calendarDateKey(now, model.timezone)), [keys.day, model.timezone]);
  const bulletin = useMemo(
    () => buildDailyCelestialBulletin(now, model.timezone, natalProfile),
    // Daily public values change at calendar boundaries; the clock's second tick does not require rebuilding prose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keys.year, keys.month, keys.day, keys.hour, model.timezone, natalProfile],
  );
  const hourStr = String(time.hour).padStart(2, '0');
  const minuteStr = String(time.minute).padStart(2, '0');
  const secondStr = settings.showSeconds ? String(time.second).padStart(2, '0') : '';

  const shichen = `${model.hourPillar.branch}時`;
  const ariaLabel = `${model.yearPillar.label}年、${model.monthPillar.label}月、${model.dayPillar.label}日、${model.hourPillar.label}時。${date} ${hourStr}:${minuteStr}${secondStr ? `:${secondStr}` : ''}`;
  const context = [settings.showSolarTerm ? model.solarTerm : null, settings.showShichen ? shichen : null].filter(Boolean).join(' · ');

  const fullClock = (
    <div className="home-clock-zone is-center">
      <section className="moon-glass-clock flow-day-clock" data-testid="moon-glass-clock" data-display-mode="flowday-primary" data-home-clock-fixed data-pet-safe-region data-pet-perch-surface="home-flow-clock" data-timezone={model.timezone} aria-label={ariaLabel}>
        <div className="fdc-decorative-layer" aria-hidden="true">
          <img src={`${import.meta.env.BASE_URL}assets/home/flow-day-moon-orbit.png`} alt="" draggable="false" />
        </div>
        <div className="fdc-live-layer">
          <div className="fdc-digital-clock-wrapper" data-pet-safe-region>
            <time className="fdc-digital-clock" dateTime={now.toISOString()} data-testid="flow-day-digital-clock">
              <span className="fdc-time-hm">{hourStr}:{minuteStr}</span>
              {secondStr !== '' && <span className="fdc-time-secs">{secondStr}</span>}
            </time>
            <div className="fdc-date-line">{date}</div>
            <div className="fdc-lunar-line" data-testid="flow-day-lunar-date">農曆{lunar.label} · {lunar.yearGanzhi}年</div>
          </div>
          <div className="fdc-pillars-wrapper" data-pet-safe-region aria-label="四柱流日時鐘">
            <Pillar title="年柱" value={model.yearPillar} priority="year" />
            <Pillar title="月柱" value={model.monthPillar} priority="month" />
            <Pillar title="日柱" value={model.dayPillar} priority="day" />
            <Pillar title="時柱" value={model.hourPillar} priority="hour" />
          </div>
          <div className="fdc-context-row">
            {context && <div className="fdc-context-line">{context}</div>}
            <button type="button" className="fdc-transit-pill" onClick={() => setSheetOpen(true)} data-testid="daily-transit-entry">
              {bulletin.transit ? `今日 · ${bulletin.transit.tenGod}` : '今日天象'}
            </button>
          </div>
        </div>
        <button type="button" className="fdc-clock-open-hit" onClick={() => setSheetOpen(true)} aria-label="開啟詳細曆法" />
      </section>
      <CelestialClockSheet open={sheetOpen} onClose={() => setSheetOpen(false)} model={model} lunar={lunar} bulletin={bulletin} profile={natalProfile} profileId={profileId} />
    </div>
  );
  if (!compact) return fullClock;
  const worldDate = `${time.year}/${String(time.month).padStart(2, '0')}/${String(time.day).padStart(2, '0')}`;
  return <details className="world-time" data-testid="world-time" onKeyDown={(event) => {
    if (event.key === 'Escape') {
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary')?.focus();
    }
  }}>
    <summary className="world-time__hud" data-pet-safe-region="interactive" aria-label="世界時間，展開流日時鐘">
      <time dateTime={now.toISOString()}><span className="world-time__hm">{hourStr}:{minuteStr}</span>{secondStr && <small>{secondStr}</small>}</time>
      <span className="world-time__date">{worldDate}</span>
      <span className="world-time__context">{context}</span>
    </summary>
    <div className="world-time__detail" data-pet-safe-region="interactive">{fullClock}</div>
  </details>;
}

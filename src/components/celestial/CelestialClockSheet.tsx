import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { RuneSheet } from '@/components/ui/rune';
import type { FlowDayClockState, LunarDate } from '@/calendar/core';
import type { NatalProfile } from '@/features/celestial/natalProfile';
import type { DailyCelestialBulletin } from '@/features/celestial/dailyTransit';
import { useNatalProfileStore } from '@/features/celestial/useNatalProfileStore';

function formatTermTime(model: FlowDayClockState): string {
  const next = model.nextSolarTerm;
  if (!next) return '超出目前驗證範圍';
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: model.timezone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(next.instant);
}

export function CelestialClockSheet({
  open,
  onClose,
  model,
  lunar,
  bulletin,
  profile,
  profileId,
}: {
  open: boolean;
  onClose: () => void;
  model: FlowDayClockState;
  lunar: LunarDate;
  bulletin: DailyCelestialBulletin;
  profile: NatalProfile | null;
  profileId: string;
}) {
  const navigate = useNavigate();
  const markBulletinRead = useNatalProfileStore((state) => state.markBulletinRead);
  useEffect(() => {
    if (open) markBulletinRead(profileId, bulletin.key);
  }, [bulletin.key, markBulletinRead, open, profileId]);

  const openNatalSettings = () => {
    onClose();
    navigate('/settings/profile/natal');
  };

  return <RuneSheet open={open} onClose={onClose} title="今日天象">
    <div className="celestial-sheet" data-testid="celestial-clock-sheet">
      <button type="button" className="celestial-sheet__close" onClick={onClose} aria-label="關閉今日天象">×</button>
      <section className="celestial-sheet__section" aria-labelledby="celestial-public-title">
        <div className="celestial-sheet__eyebrow">PUBLIC CALENDAR</div>
        <h3 id="celestial-public-title">{bulletin.dateKey}</h3>
        <p className="celestial-sheet__lunar">農曆{lunar.label} · {lunar.yearGanzhi}年 · {lunar.zodiac}</p>
        <div className="celestial-sheet__pillars" aria-label="今日四柱">
          {Object.entries(bulletin.pillars).map(([key, value]) => <span key={key}>{value}</span>)}
        </div>
        <dl className="celestial-sheet__facts">
          <div><dt>當前節氣</dt><dd>{model.solarTerm}</dd></div>
          <div><dt>下一節氣</dt><dd>{model.nextSolarTerm?.name ?? '—'} · {formatTermTime(model)}</dd></div>
          <div><dt>民用時區</dt><dd>{model.timezone}</dd></div>
          <div><dt>流日換日</dt><dd>{(profile?.calculationConvention.dayBoundary ?? model.dayBoundary) === 'late-zi' ? '晚子時（23:00）' : '民用午夜（00:00）'}</dd></div>
        </dl>
      </section>

      <section className="celestial-sheet__section celestial-sheet__section--transit" aria-labelledby="celestial-transit-title">
        <div className="celestial-sheet__eyebrow">PERSONAL DAILY TRANSIT</div>
        <h3 id="celestial-transit-title">{profile ? `本命日主 ${profile.dayMaster} · ${bulletin.transit?.tenGod ?? '—'}` : '尚未建立本命命盤'}</h3>
        {bulletin.transit ? <>
          <p>{bulletin.reflection}</p>
          <blockquote>{bulletin.runeLine}</blockquote>
        </> : <p>目前只顯示公共曆法。Rune 不會替缺失的出生資料或四柱自行補全。</p>}
        <p className="celestial-sheet__scope">{bulletin.scopeNotice}</p>
        <button type="button" className="app-button app-button--secondary" onClick={openNatalSettings}>
          {profile ? '編輯本命命盤' : '建立本命命盤'}
        </button>
      </section>

      <footer className="celestial-sheet__disclaimer">
        命理解讀只作傳統文化與反思靈感，不構成健康、財務、感情或未來事件的確定預測。曆法計算在本機完成，不消耗 AI Token。
      </footer>
    </div>
  </RuneSheet>;
}

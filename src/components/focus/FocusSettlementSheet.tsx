import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { FOCUS_ACHIEVEMENTS, getFocusMilestoneProgress, getNextFocusMilestone, useFocusCareerStore } from '@/store/useFocusCareerStore';
import { useAppStore } from '@/store/useAppStore';
import { useQuestStore } from '@/store/useQuestStore';
import { COUNTUP_RECORD_ONLY_NOTE, formatCompactDuration } from '@/features/focus/focusTimerDisplay';
import { toLocalDateString } from '@/utils/date';
import './FocusSettlementSheet.css';

/**
 * Summary-first settlement card (~185px collapsed). Details sit behind an
 * accessible disclosure; expanded content scrolls inside a viewport cap.
 * Uses <div> rather than <header>/<footer> so global bare-element rules
 * (global.css `header { padding: 44px … }`) can never leak in.
 * The backdrop declares its own `data-mobile-overlay-layer` so a shell overlay
 * that is still open underneath (the TIDEBOUND capsule, `manageFocus`) does not
 * pull keyboard focus away from this card.
 */
export function FocusSettlementSheet() {
  const navigate = useNavigate();
  const detailsId = useId();
  const [expanded, setExpanded] = useState(false);
  const settlement = useFocusCareerStore((state) => state.pendingSettlement);
  const dismiss = useFocusCareerStore((state) => state.dismissSettlement);
  const quests = useQuestStore((state) => state.quests);
  const mainQuestId = useQuestStore((state) => state.mainQuestByDate[toLocalDateString()]);
  const sessionLog = useAppStore((state) => state.focusSessionLog);
  const mainQuest = quests.find((quest) => quest.id === mainQuestId);
  const doneRef = useRef<HTMLButtonElement>(null);
  const openSessionId = settlement?.outcome === 'completed' ? settlement.sessionId : null;

  // Modal dialog: move keyboard focus in on open so Enter/Space act on 完成,
  // not on whatever was focused underneath (e.g. the still-open capsule's close button).
  useEffect(() => {
    if (openSessionId) doneRef.current?.focus({ preventScroll: true });
  }, [openSessionId]);

  if (!settlement || settlement.outcome !== 'completed') return null;
  const record = (sessionLog || []).find((entry) => (entry.sessionId || entry.id) === settlement.sessionId);
  const isCountup = record?.timerMode === 'countup';
  const sessionSeconds = isCountup && typeof record?.actualFocusSeconds === 'number' ? record.actualFocusSeconds : settlement.sessionFocusSeconds;
  const next = getNextFocusMilestone(settlement.totalFocusSeconds);
  const progress = Math.round(next ? getFocusMilestoneProgress(settlement.totalFocusSeconds, next.seconds) : 100);
  const unlocked = settlement.achievementIds
    .map((id) => FOCUS_ACHIEVEMENTS.find((achievement) => achievement.id === id))
    .filter((item): item is (typeof FOCUS_ACHIEVEMENTS)[number] => Boolean(item));

  const close = () => dismiss(settlement.sessionId);
  const go = (route: string) => { close(); navigate(route); };

  return createPortal(
    <div className="focus-settlement-backdrop" role="presentation" data-mobile-overlay-layer="focus-settlement">
      <section
        className="focus-settlement-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="focus-settlement-title"
        data-testid="focus-settlement-sheet"
        data-expanded={expanded || undefined}
        data-timer-mode={isCountup ? 'countup' : 'countdown'}
      >
        <div className="focus-settlement-head">
          <h2 id="focus-settlement-title">{isCountup ? '正計時已記錄' : '這次航程已靠岸'}</h2>
          {isCountup
            ? <p className="focus-settlement-policy" data-testid="focus-settlement-policy">{COUNTUP_RECORD_ONLY_NOTE}</p>
            : <span className="focus-settlement-kicker">TIDEBOUND</span>}
        </div>

        <div className="focus-settlement-keyrow">
          <div className="focus-settlement-key">
            <span>本次</span>
            <strong data-testid="focus-settlement-session-time">{formatCompactDuration(sessionSeconds)}</strong>
          </div>
          <div className="focus-settlement-key">
            <span>今日</span>
            <strong>{formatCompactDuration(settlement.todayFocusSeconds)}</strong>
          </div>
          <button
            type="button"
            className="focus-settlement-toggle"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? '收起' : '詳細'}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
        </div>

        <div className="focus-settlement-progress-row">
          <span>{next ? `下一潮痕 · ${next.title}` : '目前里程碑已完成'}</span>
          <span>{progress}%</span>
          <div className="focus-settlement-progress" role="progressbar" aria-label="里程碑進度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><i style={{ width: `${progress}%` }} /></div>
        </div>

        <div id={detailsId} className="focus-settlement-details" hidden={!expanded} data-testid="focus-settlement-details">
          <dl className="focus-settlement-metrics">
            <div><dt>今日專注</dt><dd>{formatCompactDuration(settlement.todayFocusSeconds)}</dd></div>
            <div><dt>生涯專注</dt><dd>{formatCompactDuration(settlement.totalFocusSeconds)}</dd></div>
            <div><dt>航程總數</dt><dd>{settlement.focusSessionCount}</dd></div>
          </dl>
          {unlocked.length > 0 && (
            <div className="focus-settlement-unlocks" aria-label="本次解鎖成就">
              <span>本次新解鎖</span>
              {unlocked.map((achievement) => (
                <article key={achievement.id}>
                  <i aria-hidden="true">☾</i>
                  <div><strong>{achievement.title}</strong><small>{achievement.description}</small></div>
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="focus-settlement-actions">
          <button type="button" onClick={() => go('/quests')}>{mainQuest ? '回到主任務' : '前往 TIDEQUEST'}</button>
          <button ref={doneRef} type="button" className="focus-settlement-primary" onClick={close}>完成</button>
        </div>
      </section>
    </div>,
    document.body,
  );
}

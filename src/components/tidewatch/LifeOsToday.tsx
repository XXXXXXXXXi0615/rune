import { useState, type ReactNode } from 'react';
import type { LifeOsModel } from '@/features/tidewatch/lifeOs/lifeOsModel';
import './LifeOsToday.css';

/**
 * Terminal · Life OS Today (owner-approved "A · Pulse" + "C · 日脊" review).
 *
 * Presentation only: every number comes from the read-only Life OS projection and
 * every write stays with its original owner (TideQuest / Rulebook / MoonLex /
 * Focus / hydration / check-in). No store, key or schema lives here.
 */

type ContractTab = 'quests' | 'rules' | 'review';

export interface LifeOsTodayProps {
  model: LifeOsModel;
  secondary: { input: string; week: string; session: string; usage: string };
  onOpenCheckin: () => void;
  onOpenRoutine: () => void;
  onOpenQuests: () => void;
  /** Original task / rulebook / consequence operations, kept mounted. */
  legacy: ReactNode;
}

const pad = (value: number) => String(value).padStart(2, '0');

const CLOCK = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const ICONS: Record<string, string> = {
  sleep: 'M12 3a7 7 0 1 0 7 9 5.5 5.5 0 0 1-7-9Z',
  water: 'M12 3.5c3.2 4 5 6.2 5 8.6A5 5 0 0 1 7 12.1c0-2.4 1.8-4.6 5-8.6Z',
  language: 'M5 5h9M9.5 5v3c0 3.3-2 6-5 7.5M7 9c1 2.8 3.2 4.8 6 5.8M14 19l3.2-7 3.2 7M15.2 17h4',
  activity: 'M3 12h4l2.2-5 3.2 10L15 9l2 3h4',
  quest: 'M6 4h9l3 3v13H6zM9 9h6M9 13h6M9 17h4',
  rule: 'M12 3.5 4.5 6.8v5.4c0 4.2 3.1 7.2 7.5 8.3 4.4-1.1 7.5-4.1 7.5-8.3V6.8Z M9.5 12.2l1.8 1.9 3.4-3.6',
  review: 'M4 6h10M4 12h7M4 18h5M15 17.5l2 2 4-4.5',
};

function Icon({ name }: { name: string }) {
  return (
    <svg className="lo-t-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.activity} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const stars = (value: number) => `${'★'.repeat(Math.max(0, value))}${'☆'.repeat(Math.max(0, 5 - value))}`;

export function LifeOsToday({ model, secondary, onOpenCheckin, onOpenRoutine, onOpenQuests, legacy }: LifeOsTodayProps) {
  const [tab, setTab] = useState<ContractTab>('quests');
  const { quests, rulebook, review, checkIn } = model.contract;
  const checked = checkIn.state === 'value' && (checkIn.status === 'completed' || checkIn.status === 'late');

  return (
    <div className="lo-today" data-testid="life-os-today">
      <section className="lo-t-section" aria-labelledby="lo-t-status-title">
        <header className="lo-t-head">
          <h2 id="lo-t-status-title">今日狀態</h2>
          <span>{model.hasAnyStatus ? `${model.weekday} · 即時` : '尚未記錄'}</span>
        </header>
        <dl className="lo-t-status lg-surface">
          {model.status.map(metric => (
            <div className="lo-t-metric" key={metric.key} data-tone={metric.tone} data-state={metric.state}>
              <dt><Icon name={metric.key} /><span>{metric.label}</span></dt>
              <dd className="lo-t-value">
                {metric.value ? <><b>{metric.value}</b><i>{metric.unit}</i></> : <em>—</em>}
              </dd>
              <dd className="lo-t-detail">{metric.detail}</dd>
              {metric.ratio !== undefined && (
                <span className="lo-t-bar" role="img" aria-label={`${metric.label} ${metric.ratioLabel}`}>
                  <i style={{ width: `${Math.round(Math.min(1, Math.max(0, metric.ratio)) * 100)}%` }} />
                </span>
              )}
            </div>
          ))}
        </dl>
        <div className="lo-t-checkin-entry" data-testid="life-os-checkin-entry" data-state={checked ? 'done' : 'pending'}>
          <div>
            <strong>每日報備</strong>
            <span>{checked ? '今日已完成，可查看紀錄' : '尚未簽到 · 完成今天的報備'}</span>
          </div>
          <button type="button" className="lo-t-checkin-inline" data-testid="life-os-checkin-inline"
            aria-label={checked ? '查看今日報備' : '簽到／報備，未簽到'} aria-haspopup="dialog"
            onClick={onOpenCheckin}>
            {checked ? '查看報備' : '簽到／報備'}
          </button>
        </div>
      </section>

      <section className="lo-t-section" aria-labelledby="lo-t-skills-title">
        <header className="lo-t-head">
          <h2 id="lo-t-skills-title">技能成長</h2>
          <span>只顯示真實紀錄</span>
        </header>
        <ul className="lo-t-skills lg-surface">
          {model.skills.map(skill => (
            <li className="lo-t-skill" key={skill.key} data-state={skill.state}>
              <div className="lo-t-skill__head">
                <span className="lo-t-skill__label">{skill.label}</span>
                <span className="lo-t-value">
                  {skill.value ? <><b>{skill.value}</b><i>{skill.unit}</i></> : <em>—</em>}
                </span>
              </div>
              <div className="lo-t-detail">{skill.detail}</div>
              {/* Mastery and favourites overlap, so they are never stacked into one
                  composition: two independent rows, each with its own real denominator. */}
              {skill.ratioLabel && (
                <div className="lo-t-ratio-row">
                  <span className="lo-t-ratio-label">{skill.ratioLabel}</span>
                  <span className="lo-t-ratio-bar" data-kind="mastered" role="img" aria-label={skill.ratioLabel}>
                    <i style={{ width: `${Math.round(Math.min(1, Math.max(0, skill.ratio ?? 0)) * 100)}%` }} />
                  </span>
                </div>
              )}
              {skill.secondaryRatioLabel && (
                <div className="lo-t-ratio-row">
                  <span className="lo-t-ratio-label">{skill.secondaryRatioLabel}</span>
                  <span className="lo-t-ratio-bar" data-kind="favorite" role="img" aria-label={skill.secondaryRatioLabel}>
                    <i style={{ width: `${Math.round(Math.min(1, Math.max(0, skill.secondaryRatio ?? 0)) * 100)}%` }} />
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="lo-t-section" aria-labelledby="lo-t-contract-title">
        <header className="lo-t-head">
          <h2 id="lo-t-contract-title">每日契約</h2>
          <span>{tab === 'quests' ? (quests.total > 0 ? `${quests.done} / ${quests.total} 完成` : '今天沒有任務')
            : tab === 'rules' ? (rulebook.reviewsToday + rulebook.openConsequences > 0 ? `${rulebook.reviewsToday + rulebook.openConsequences} 則` : '今天沒有審核')
              : (review.rows.length > 0 ? `${review.rows.length} 則` : '今天沒有紀錄')}</span>
        </header>

        <div className="lo-t-tabs" role="tablist" aria-label="每日契約">
          {([['quests', '任務', 'quest'], ['rules', '規則簿', 'rule'], ['review', '復盤', 'review']] as const).map(([id, label, icon]) => (
            <button key={id} type="button" role="tab" id={`lo-t-tab-${id}`} aria-selected={tab === id}
              aria-controls={`lo-t-panel-${id}`} data-testid={`life-os-tab-${id}`} onClick={() => setTab(id)}>
              <Icon name={icon} /><span>{label}</span>
            </button>
          ))}
        </div>

        {tab === 'quests' && (
          <div className="lo-t-panel lg-surface" role="tabpanel" id="lo-t-panel-quests" aria-labelledby="lo-t-tab-quests" data-testid="life-os-panel-quests">
            {quests.state === 'empty' ? (
              <p className="lo-t-empty">今天沒有排定任務。任務仍由 TideQuest 管理。</p>
            ) : (
              <>
                <div className="lo-t-line">
                  <span>{quests.done} / {quests.total} 完成</span>
                  {quests.mainTitle && <span className="lo-t-main">主線 · {quests.mainTitle}</span>}
                </div>
                {quests.ratio !== undefined && (
                  <span className="lo-t-bar" role="img" aria-label={`任務 ${quests.done} / ${quests.total}`}>
                    <i style={{ width: `${Math.round(Math.min(1, quests.ratio) * 100)}%` }} />
                  </span>
                )}
                <ul className="lo-t-quests">
                  {quests.items.map(item => (
                    <li key={item.id} data-status={item.status}>
                      <span className="lo-t-dot" aria-hidden="true" />
                      <span className="lo-t-quest-title">{item.title}</span>
                      {item.main && <span className="lo-t-tag">主線</span>}
                      <span className="lo-t-quest-state">{item.status === 'completed' ? '完成' : item.status === 'in_progress' ? '進行中' : '待開始'}</span>
                    </li>
                  ))}
                </ul>
                {quests.total > quests.items.length && <p className="lo-t-more">另有 {quests.total - quests.items.length} 則任務</p>}
              </>
            )}
            <button type="button" className="lo-t-link" data-testid="life-os-open-quests" onClick={onOpenQuests}>前往 TIDEQUEST →</button>
          </div>
        )}

        {tab === 'rules' && (
          <div className="lo-t-panel lg-surface" role="tabpanel" id="lo-t-panel-rules" aria-labelledby="lo-t-tab-rules" data-testid="life-os-panel-rules">
            <div className="lo-t-rule-grid">
              <span><small>今日審核</small><b>{rulebook.reviewsToday}</b></span>
              <span><small>未結後果</small><b>{rulebook.openConsequences}</b></span>
              <span><small>今日完成</small><b>{rulebook.fulfilledToday}</b></span>
            </div>
            <div className="lo-t-rule-meta">
              <span>基礎難度 <span translate="no">{stars(rulebook.baseDifficulty)}</span></span>
              <span>後果強度 <span translate="no">{stars(rulebook.intensity)}</span></span>
            </div>
            <p className="lo-t-note">唯讀摘要。調整規則、審核與後果仍在下方「任務」操作區。</p>
          </div>
        )}

        {tab === 'review' && (
          <div className="lo-t-panel lg-surface" role="tabpanel" id="lo-t-panel-review" aria-labelledby="lo-t-tab-review" data-testid="life-os-panel-review">
            {review.state === 'empty' ? (
              <p className="lo-t-empty">今天還沒有可復盤的紀錄。</p>
            ) : (
              <ol className="lo-t-timeline">
                {review.rows.map(row => (
                  <li key={row.id} data-kind={row.kind}>
                    <time dateTime={new Date(row.at).toISOString()}>{CLOCK(row.at)}</time>
                    <span className="lo-t-timeline__label">{row.label}</span>
                    {row.detail ? <span className="lo-t-timeline__detail">{row.detail}</span> : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </section>

      <section className="lo-t-secondary" aria-label="其他今日紀錄">
        <div><span>輸入</span><b>{secondary.input}</b></div>
        <div><span>本週</span><b>{secondary.week}</b></div>
        <div><span>目前階段</span><b>{secondary.session}</b></div>
      </section>

      <div className="lo-t-actions">
        <button type="button" data-testid="life-os-checkin" aria-label={`簽到，${checked ? '已簽到' : '未簽到'}`}
          aria-haspopup="dialog" onClick={onOpenCheckin}>
          <Icon name="review" /><span>報備</span><i data-state={checked ? 'done' : 'pending'}>{checked ? '已簽到' : '未簽到'}</i>
        </button>
        <button type="button" data-testid="life-os-routine" aria-label="作息，使用明細"
          aria-haspopup="dialog" onClick={onOpenRoutine}>
          <Icon name="activity" /><span>使用明細</span><i>{secondary.usage}</i>
        </button>
      </div>

      {legacy}
    </div>
  );
}

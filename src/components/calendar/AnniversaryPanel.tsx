import { useEffect, useMemo, useState } from 'react';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { frameSubjectForPartner } from '@/features/stash/avatarFrameApply';
import type { AnniversaryProjection } from '@/features/anniversary/anniversaryProjection';
import type { AvatarImageMeta } from '@/types';
import { anniversaryOccursOnDate, anniversaryRecurrenceLabel, anniversaryTemporalPresentation, selectAnniversaryPanelPrimary } from './anniversaryPanelModel';
import './AnniversaryPanel.css';

export interface AnniversaryIdentityPresentation {
  user: { id: string; name: string; initial: string; color: string; avatar?: AvatarImageMeta };
  agent: { id: string; name: string; initial: string; color: string; avatar?: AvatarImageMeta };
}

const KIND_LABEL = { anniversary: '紀念日', birthday: '生日', 'important-date': '重要日期', unknown: '類型未確認' } as const;
const SOURCE_LABEL = { 'countdown-event': '倒數事件', 'calendar-entry': '日曆相容資料', 'legacy-countdown-item': '舊版倒數資料', 'legacy-anniversary': '舊版紀念資料' } as const;
function subjectLabel(item: AnniversaryProjection, identities: AnniversaryIdentityPresentation): string {
  if (item.identitySubjects.length === 0) return '未綁定身份';
  return item.identitySubjects.map((subject) => {
    const known = subject.resolution === 'resolved';
    const name = subject.role === 'user' ? identities.user.name : identities.agent.name;
    return known ? name : `${subject.role === 'user' ? '使用者' : '智能體'} · ${subject.resolution === 'deleted' ? '身份已刪除' : '身份未知'}`;
  }).join('、');
}

export function AnniversaryPanel({ projections, selectedDate, identities }: {
  projections: readonly AnniversaryProjection[];
  selectedDate: string;
  identities: AnniversaryIdentityPresentation;
}) {
  const selectedItems = projections.filter((item) => anniversaryOccursOnDate(item, selectedDate));
  const defaultPrimary = useMemo(() => selectAnniversaryPanelPrimary(projections, selectedDate), [projections, selectedDate]);
  const [activeProjectionId, setActiveProjectionId] = useState<string | null>(defaultPrimary?.projectionId ?? null);
  useEffect(() => setActiveProjectionId(defaultPrimary?.projectionId ?? null), [defaultPrimary?.projectionId, selectedDate]);
  const primary = projections.find((item) => item.projectionId === activeProjectionId) ?? defaultPrimary;

  if (!primary) return <section className="anniversary-panel anniversary-panel--empty" data-testid="anniversary-panel"><div className="anniversary-identities" aria-label="目前身份展示"><Identity identity={identities.user} role="使用者" /><span aria-hidden="true">✦</span><Identity identity={identities.agent} role="智能體" /></div><h3>還沒有重要日期</h3><p>紀念日會從既有倒數與日曆資料唯讀呈現。</p></section>;

  const temporal = anniversaryTemporalPresentation(primary);
  const recurrence = anniversaryRecurrenceLabel(primary);
  const otherItems = projections.filter((item) => item.projectionId !== primary.projectionId);
  const singleBirthday = primary.kind === 'birthday' && primary.recurrence === 'none';
  const singleAnniversary = primary.kind === 'anniversary' && primary.recurrence === 'none';

  return <section className="anniversary-panel" data-testid="anniversary-panel" data-selected-date={selectedDate}>
    <div className="anniversary-identities" aria-label="目前身份展示">
      <Identity identity={identities.user} role="使用者" />
      <span className="anniversary-identities__link" aria-hidden="true">✦</span>
      <Identity identity={identities.agent} role="智能體" />
    </div>
    <p className="anniversary-context">{selectedItems.length > 0 ? `${selectedDate} 有 ${selectedItems.length} 個重要日期` : `${selectedDate} 沒有已確認的週期事件`}</p>
    <article className="anniversary-hero" data-calculability={primary.calculability} data-temporal-state={temporal.state} data-event-id={primary.eventId}>
      <div className="anniversary-hero__eyebrow"><span>{KIND_LABEL[primary.kind]}</span><span>{recurrence}</span></div>
      <time className="anniversary-hero__date" dateTime={primary.originDate}>{primary.originDate}</time>
      <h3>{primary.title || '未命名重要日期'}</h3>
      <p className="anniversary-hero__identity">{subjectLabel(primary, identities)}</p>
      <div className="anniversary-status" aria-label={`${temporal.label}：${temporal.value}`}><span>{temporal.label}</span><strong>{temporal.value}</strong></div>
      {primary.recurrence !== 'none' && <dl className="anniversary-metrics">
        <div><dt>下次日期</dt><dd>{primary.nextOccurrenceDate ?? '無法確認'}</dd></div>
        <div><dt>距離下次</dt><dd>{primary.daysUntilNext == null ? '無法計算' : primary.daysUntilNext === 0 ? '今天' : `${primary.daysUntilNext} 天`}</dd></div>
      </dl>}
      {(singleBirthday || singleAnniversary) && <p className="anniversary-semantic-note" role="note">此{singleBirthday ? '生日' : '紀念日'}目前儲存為單次日期；未自動改為每年。</p>}
      {primary.calculability !== 'complete' && <p className="anniversary-partial" role="note">資料不完整：{primary.issues.includes('invalid-date') ? '日期無效' : primary.issues.includes('unknown-recurrence') || primary.issues.includes('legacy-recurrence-unknown') ? '重複規則尚未確認' : '部分欄位尚未確認'}。</p>}
      <details className="anniversary-details"><summary>其他詳細資料</summary><dl><div><dt>資料來源</dt><dd>{SOURCE_LABEL[primary.source]}</dd></div><div><dt>身份關聯</dt><dd>{subjectLabel(primary, identities)}</dd></div><div><dt>重複設定</dt><dd>{recurrence}</dd></div><div><dt>說明</dt><dd>未提供可顯示的說明</dd></div></dl></details>
    </article>
    {otherItems.length > 0 && <><div className="anniversary-list-head"><h3>其他重要日期</h3><span>{otherItems.length} 項</span></div>
    <div className="anniversary-list">
      {otherItems.map((item) => <button type="button" key={item.projectionId} className={`anniversary-list-item${anniversaryOccursOnDate(item, selectedDate) ? ' is-selected-date' : ''}`} onClick={() => setActiveProjectionId(item.projectionId)} aria-label={`查看 ${item.title || '未命名重要日期'}`}>
        <div><span>{KIND_LABEL[item.kind]} · {SOURCE_LABEL[item.source]}</span><strong>{item.title || '未命名重要日期'}</strong><small>{item.originDate} · {anniversaryRecurrenceLabel(item)}</small></div>
        <div className="anniversary-list-item__meta"><span>{item.daysUntilNext == null ? '日期待確認' : item.daysUntilNext === 0 ? '就是今天' : `${item.daysUntilNext} 天後`}</span>{item.duplicateStatus === 'possible' && <small>可能重複 · 保留原始紀錄</small>}</div>
      </button>)}
    </div></>}
  </section>;
}

function Identity({ identity, role }: { identity: AnniversaryIdentityPresentation['user']; role: string }) {
  return <div className="anniversary-identity"><AvatarImage avatarConfig={identity.avatar} fallbackInitial={identity.initial} initial={identity.initial} color={identity.color} size={42} label={`${role}：${identity.name}`} frameFor={role === '使用者' ? 'user' : frameSubjectForPartner({ id: identity.id })} /><span><small>{role}</small><strong>{identity.name}</strong></span></div>;
}


import { useState } from 'react';
import { useUsageStore } from '@/store/useUsageStore';
import { AppSwitch, AppAccordion } from '@/components/ui/AppPrimitives';
import type { BoundaryRuleInput } from '@/features/usage/usageBoundary';
import './BoundaryContent.css';
import { useAppStore } from '@/store/useAppStore';
import { t } from '@/i18n';
import { RoutineTimePicker, routineTime } from './RoutineTimePicker';
export const boundaryLabels: Record<string,string> = {normal:'勉強守著。',inform:'留意時間。',warn:'接近上限。',prepareToStop:'準備收尾。',safeStop:'安全收尾。',dailyLimitReached:'夠了。',breakRequired:'該停了。',lateNightRestricted:'深夜封控中。',durabilityUnavailable:'狀態暫不可確認。',integrityUnavailable:'狀態暫不可確認。'};
const duration=(n:number|null)=>n===null?'—':`${n} 分鐘`;
/* Cold countdown / overage copy. Used by the break timer and the ring's
   over-limit caption. Returns '' when far from the threshold so the UI
   stays quiet — only the last 15 minutes announce themselves. */
export const getCountdownCopy=(remainingMinutes:number):string=>{
  if(remainingMinutes>15) return '';
  if(remainingMinutes>5) return `還有 ${remainingMinutes} 分鐘。`;
  if(remainingMinutes>0) return `${remainingMinutes} 分鐘。`;
  return '到了。';
};
export const getExceededCopy=(overMinutes:number):string=>`超了 ${overMinutes} 分鐘。`;
const time = routineTime;
function Summary({rules}:{rules:BoundaryRuleInput}) {const language=useAppStore(s=>s.language);return <dl className="boundary-rules-list"><div><dt>每日上限</dt><dd>{duration(rules.dailyLimitMinutes)}</dd></div><div><dt>單次上限</dt><dd>{duration(rules.continuousLimitMinutes)}</dd></div><div><dt>{t('routine.quickBreak',language)}</dt><dd>{duration(rules.breakMinutes)}</dd></div><div><dt>{t('routine.quietHours',language)}</dt><dd>{rules.lateNightBoundary?`${time(rules.lateNightBoundary.startMinute)}–${time(rules.lateNightBoundary.endMinute)}`:'關閉'}</dd></div><div><dt>{t('routine.emergencyOverride',language)}</dt><dd>{rules.emergencyExtensionPolicy.enabled?'每日 1 次 · 15 分鐘':'關閉'}</dd></div></dl>;}
export function BoundaryExtension({now}:{now:number}) {
 const store=useUsageStore();const b=store.boundary;const snapshot=store.getEnforcement();const [error,setError]=useState('');
 const used=b.extension?.dateKey===b.clock.localDate;
 const eligible=snapshot.reason==='dailyLimitReached'&&snapshot.reliable&&b.rules.emergencyExtensionPolicy.enabled&&!used;
 const wait=b.extensionRequest?Math.max(0,Math.ceil((b.extensionRequest.confirmAfter-now)/1000)):0;
 if(used)return <p className="boundary-secondary">緊急延長 · 今日已使用</p>;
 if(!eligible)return null;
 return <div className="boundary-extension"><strong>緊急延長 15 分鐘</strong>{!b.extensionRequest?<div className="boundary-reasons">{(['save-submit','necessary-communication','emergency'] as const).map((reason,i)=><button type="button" data-boundary-action="inspect" key={reason} onClick={()=>{setError(store.beginEmergencyExtension(reason)?'':'目前無法申請延長。');}}>{['保存／提交','必要溝通','緊急處理'][i]}</button>)}</div>:<button type="button" data-boundary-action="inspect" aria-label={wait?`確認延長，剩餘 ${wait} 秒`:'確認延長 15 分鐘'} disabled={wait>0} onClick={async()=>{const result=await store.confirmEmergencyExtension(b.extensionRequest!.id);if(result.ok)useUsageStore.getState().resumeSession();else setError('延長未獲確認。');}}>{wait?`確認延長：${wait} 秒`:'確認延長 15 分鐘'}</button>}{error&&<p role="status">{error}</p>}</div>;
}
/* Break length is a choice, not a free number: the five canonical lengths stay
   one tap apart, and a legacy value outside the set is still offered verbatim. */
const REST_OPTIONS = [5, 10, 15, 20, 30] as const;
const restChoices = (current: number) => (REST_OPTIONS as readonly number[]).includes(current)
  ? [...REST_OPTIONS]
  : [...REST_OPTIONS, current].sort((a, b) => a - b);
function Editor({onClose}:{onClose:()=>void}) {
 const store=useUsageStore();const language=useAppStore(s=>s.language);const [draft,setDraft]=useState<BoundaryRuleInput>(()=>({...store.boundary.pendingRuleChange?.rules??store.boundary.rules}));const [rememberedNight,setRememberedNight]=useState(()=>draft.lateNightBoundary??store.boundary.rules.lateNightBoundary??{startMinute:1380,endMinute:420});const [picker,setPicker]=useState<{key:'startMinute'|'endMinute';anchor:HTMLElement}|null>(null);const [result,setResult]=useState('');
 const limitRow=(label:string,key:'dailyLimitMinutes'|'continuousLimitMinutes')=>{const enabled=draft[key]!==null;return <div className="boundary-field" key={key} data-boundary-action="inspect"><span className="boundary-field-label">{label}</span><span className="boundary-field-value"><AppSwitch checked={enabled} label={label} data-boundary-action="inspect" onChange={next=>setDraft(d=>({...d,[key]:next?d[key]??60:null}))}/>{enabled&&<span className="input-with-unit"><input className="limit-input" data-boundary-action="inspect" aria-label={label} type="number" min={1} max={1440} required disabled={!enabled} value={draft[key]??''} onChange={e=>setDraft(d=>({...d,[key]:Number(e.target.value)}))}/><span className="input-unit">分鐘</span></span>}</span></div>;};
 /* Collapsed groups still show their setting summary. The groups only change
    disclosure — every control, its semantics and the draft state are unchanged,
    and collapsing never submits or discards the draft. */
 const limitsSummary=`每日 ${duration(draft.dailyLimitMinutes)} · 單次 ${duration(draft.continuousLimitMinutes)}`;
 const breaksSummary=`${t('routine.quickBreak',language)} ${duration(draft.breakMinutes)} · ${t('routine.quietHours',language)} ${draft.lateNightBoundary?`${time(draft.lateNightBoundary.startMinute)}–${time(draft.lateNightBoundary.endMinute)}`:'關閉'} · ${t('routine.emergencyOverride',language)} ${draft.emergencyExtensionPolicy.enabled?'開':'關'}`;
 return <form className="boundary-editor" data-boundary-action="inspect" onSubmit={e=>{e.preventDefault();if(draft.lateNightBoundary?.startMinute===draft.lateNightBoundary?.endMinute&&draft.lateNightBoundary){setResult(t('routine.sameTime',language));return;}if(!store.requestBoundaryRules(draft)){setResult('變更未儲存，請確認數值或資料可靠性。');return;}const p=useUsageStore.getState().boundary.pendingRuleChange;setResult(p?`較寬鬆部分明日生效 · ${p.effectiveLocalDate}；目前規則請見上方`:'立即生效');}}>
 <p className="boundary-secondary">較嚴格的變更立即生效；較寬鬆的變更明日生效。</p>
 <AppAccordion className="boundary-editor-group" id="rule-limits" title="使用限制" summary={limitsSummary}>
 {limitRow('每日上限','dailyLimitMinutes')}{limitRow('單次上限','continuousLimitMinutes')}
 </AppAccordion>
 <AppAccordion className="boundary-editor-group" id="rule-breaks" title="休息與豁免" summary={breaksSummary}>
 <div className="boundary-field" data-boundary-action="inspect"><span className="boundary-field-label">{t('routine.quickBreak',language)}</span><div className="pill-group" role="group" aria-label="強制休息">{restChoices(draft.breakMinutes).map(mins=><button key={mins} type="button" data-boundary-action="inspect" aria-pressed={draft.breakMinutes===mins} className={`pill-option${draft.breakMinutes===mins?' selected':''}`} onClick={()=>setDraft(d=>({...d,breakMinutes:mins}))}>{mins}<span className="pill-unit">分</span></button>)}</div></div>
 <div className="boundary-field" data-boundary-action="inspect"><span className="boundary-field-label">{t('routine.quietHours',language)}</span><AppSwitch checked={!!draft.lateNightBoundary} label={t('routine.quietHours',language)} data-boundary-action="inspect" onChange={next=>{if(draft.lateNightBoundary)setRememberedNight(draft.lateNightBoundary);setDraft(d=>({...d,lateNightBoundary:next?rememberedNight:null}));}}/></div>
 {draft.lateNightBoundary&&<><div className="boundary-time-fields">{(['startMinute','endMinute'] as const).map((key,i)=><button type="button" data-boundary-action="inspect" key={key} aria-label={t(i===0?'routine.start':'routine.end',language)} aria-haspopup="dialog" aria-expanded={picker?.key===key} onClick={event=>setPicker({key,anchor:event.currentTarget})}>{t(i===0?'routine.start':'routine.end',language)} <span>{time(draft.lateNightBoundary![key])}</span></button>)}</div><small>{t('routine.localTime',language)}</small></>}
 <div className="boundary-field" data-boundary-action="inspect"><span className="boundary-field-label">{t('routine.emergencyOverride',language)}</span><AppSwitch checked={draft.emergencyExtensionPolicy.enabled} label={t('routine.emergencyOverride',language)} data-boundary-action="inspect" onChange={next=>setDraft(d=>({...d,emergencyExtensionPolicy:{...d.emergencyExtensionPolicy,enabled:next}}))}/></div>
 </AppAccordion>
 {/* The time picker stays outside the groups so an open picker survives a
     collapse and can always be cancelled or confirmed. */}
 {picker&&draft.lateNightBoundary&&<RoutineTimePicker value={draft.lateNightBoundary[picker.key]} label={t(picker.key==='startMinute'?'routine.start':'routine.end',language)} anchor={picker.anchor} onCancel={()=>setPicker(null)} onConfirm={value=>{setDraft(d=>({...d,lateNightBoundary:{...d.lateNightBoundary!,[picker.key]:value}}));setPicker(null);}}/>}
 <div className="boundary-reasons"><button type="submit" data-boundary-action="inspect">儲存</button><button type="button" data-boundary-action="close" onClick={onClose}>關閉</button></div><p role="status">{result}</p>
 </form>;
}
export function BoundaryRules({now}:{now:number}) {
 const language=useAppStore(s=>s.language);const store=useUsageStore();const b=store.boundary;const [editing,setEditing]=useState(false);const remaining=Math.max(0,Math.ceil(((b.breakState.until??now)-now)/1000));
 /* Collapsed the section still states the active rules, so the core summary is
    never hidden — only the full detail is disclosed on demand. */
 const ruleSummary=`每日 ${duration(b.rules.dailyLimitMinutes)} · 單次 ${duration(b.rules.continuousLimitMinutes)} · ${t('routine.quietHours',language)} ${b.rules.lateNightBoundary?`${time(b.rules.lateNightBoundary.startMinute)}–${time(b.rules.lateNightBoundary.endMinute)}`:'關閉'}`;
 return <div className="boundary-details"><section aria-label="連續使用" className="boundary-episode"><strong>{b.breakState.required?'休息中':'連續使用'}</strong><span>{b.breakState.required?getCountdownCopy(Math.ceil(remaining/60)):`${Math.floor(b.episode.accruedMs/60000)} 分 / ${duration(b.rules.continuousLimitMinutes)}`}</span></section>
 <AppAccordion className="boundary-rules-accordion" id="routine-rules" title={t('routine.title',language)} summary={ruleSummary}>
 <Summary rules={b.rules}/>{b.pendingRuleChange&&<section className="boundary-pending" aria-label="待生效規則"><strong>明日生效 · {b.pendingRuleChange.effectiveLocalDate}</strong><Summary rules={b.pendingRuleChange.rules}/><button data-boundary-action="inspect" type="button" onClick={()=>store.cancelPendingRuleChange()}>取消待生效變更</button></section>}
 {!editing&&<button data-boundary-action="inspect" type="button" onClick={()=>setEditing(true)}>編輯規則</button>}{editing&&<Editor onClose={()=>setEditing(false)}/>}
 </AppAccordion>{b.extension?.dateKey===b.clock.localDate&&<p className="boundary-secondary">緊急延長 · 今日已使用{b.extension.source==='boundary'&&b.extension.expiresAt>now?` · 剩餘 ${Math.ceil((b.extension.expiresAt-now)/60000)} 分鐘`:null}</p>}</div>;
}

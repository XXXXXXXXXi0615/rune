import { useEffect, useRef, useState, type ReactNode } from 'react';
import { loadActivityTraceSnapshot } from '@/features/tidewatch/repository';
import { projectTrace, type TraceSource } from '@/features/tidewatch/traceProjection';
import { useActivityLedgerStore } from '@/features/tidewatch/activityLedgerStore';
import { useUsageStore } from '@/store/useUsageStore';
import { useNow } from '@/hooks/useNow';
import { MODULE_LABELS_SHORT, type UsageModuleId } from '@/types/usage';
import { RuneGlassSurface } from '@/components/ui/rune';
import './UserTrace.css';
import './ActivityConsole.css';
const duration=(ms:number)=>`${Math.floor(ms/3600000)}h ${Math.floor(ms%3600000/60000)}m`;
const number=(n:number|undefined)=>n===undefined?'—':n.toLocaleString();

function ClockIcon() {
 return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5l3.3 1.9"/></svg>;
}

function ActivityMicroIsland({ label }: { label: string }) {
 const [expanded,setExpanded]=useState(false);
 const rootRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!expanded)return;
  const onPointerDown=(event:PointerEvent)=>{if(!rootRef.current?.contains(event.target as Node))setExpanded(false);};
  const onKeyDown=(event:KeyboardEvent)=>{if(event.key==='Escape')setExpanded(false);};
  document.addEventListener('pointerdown',onPointerDown);
  document.addEventListener('keydown',onKeyDown);
  return()=>{document.removeEventListener('pointerdown',onPointerDown);document.removeEventListener('keydown',onKeyDown);};
 },[expanded]);
 return <div className="home-activity-island-host" ref={rootRef}>
  <button
   type="button"
   className="home-activity-island"
   data-state={expanded?'expanded':'collapsed'}
   data-testid="activity-micro-island"
   aria-expanded={expanded}
   aria-label={`今日活動，${label}，${expanded?'收合':'展開'}`}
   onClick={()=>setExpanded(value=>!value)}
  >
   <span className="home-activity-island__icon"><ClockIcon/></span>
   <span className="home-activity-island__value" data-testid="activity-preview-usage">{label}</span>
  </button>
 </div>;
}

export function UserTrace({ preview = false, overview }: { preview?: boolean; overview?: ReactNode }) {
 const now=useNow('minute');
 const nowMs=now.getTime();
 const boundary=useUsageStore(s=>s.boundary), durability=useUsageStore(s=>s.durability);
 const reliable=durability==='ready' && boundary.clock.integrity==='ok';
 const records=useUsageStore(s=>s.dailyRecords), session=useUsageStore(s=>s.currentSession),tracking=useUsageStore(s=>s.isTracking);
 const persistence=useActivityLedgerStore(s=>s.semanticPersistence);
 const [source,setSource]=useState<TraceSource|null>(null),[failed,setFailed]=useState(false),[range,setRange]=useState(7);
 useEffect(()=>{let active=true; let generation=0; const read=()=>{const request=++generation;void loadActivityTraceSnapshot().then(value=>{if(active&&request===generation){setSource(value);setFailed(false);}}).catch(()=>{if(active&&request===generation)setFailed(true);});};read();document.addEventListener('visibilitychange',read);return()=>{active=false;document.removeEventListener('visibilitychange',read);};},[persistence,nowMs]);
 if(!source && preview) return <ActivityMicroIsland label={failed?'暫無法確認':'讀取中'}/>;
 if(!source) return <section className="tw-trace"><p role="status">{failed?'軌跡資料暫時無法讀取':'讀取軌跡…'}</p>{overview}</section>;
 const projection=projectTrace(source,records,session,now,tracking),today=projection.today,days=projection.range(range);
 const observedWeek=projection.range(7).filter(day=>day.observed).length;
 const max=Math.max(1,...days.map(d=>d.metrics.userCommittedGraphemes??0));
 const modules=new Map<UsageModuleId,number>();for(const d of days)for(const [key,value] of Object.entries(d.modules)) modules.set(key as UsageModuleId,(modules.get(key as UsageModuleId)??0)+(value??0));
 const total=[...modules.values()].reduce((a,b)=>a+b,0);
 const usageDays=projection.range(7);
 const maxUsage=Math.max(1,...usageDays.map(d=>d.usage??0));
 const usageTrend=(compact:boolean)=><div className={compact?'tw-usage-bars is-compact':'tw-usage-bars'} role="list" aria-label="最近 7 天活躍使用時間">{usageDays.map(d=>{
  const value=reliable?d.usage:undefined;
  return <div role="listitem" key={d.date} data-state={value===undefined?'missing':value===0?'zero':'value'} aria-label={`${d.date}：${value===undefined?'未記錄':duration(value)}`}>
   <span className="tw-usage-track"><i style={{height:value===undefined||value===0?'0':`${value/maxUsage*100}%`}}/></span>
   <small>{value===undefined?'—':value===0?'0':compact?'':`${Math.floor(value/60000)}分`}</small>{!compact&&<time>{d.date.slice(5)}</time>}
  </div>;
 })}</div>;
 if(preview) return <ActivityMicroIsland label={!reliable?'暫無法確認':today.usage!==undefined?`${Math.floor(today.usage/60000)} 分`:'未記錄'}/>;
 return <section className="tw-trace" aria-label="軌跡 TRACE" data-testid="user-trace">
 <nav className="tw-section-nav" aria-label="觀測站區域"><a href="#tw-overview">今日概覽</a><a href="#tw-history">歷史趨勢</a><a href="#tw-records">活動記錄</a></nav>
 <section id="tw-overview" className="tw-info-section"><header><h2>今日概覽</h2><time>{today.date}</time></header>
 {failed&&<p role="status">資料讀取失敗，以下為上次成功讀取的紀錄。</p>}
 {!reliable&&<p role="status">使用時間暫無法可靠確認，不以零值代替。</p>}
 <RuneGlassSurface variant="moon" scrim="local" className="tw-today-glass" data-testid="observatory-user-moon-glass">
  <dl className="tw-trace-summary">
   <div className="tw-trace-primary"><dt>Rune 活躍時間</dt><dd data-testid="trace-usage">{!reliable?'暫無法確認':today.usage===undefined?'未記錄':duration(today.usage)}</dd><small>前景活動 · 既有閒置判定</small></div>
   <div><dt>已記錄輸入</dt><dd data-testid="trace-text">{today.metrics.userCommittedGraphemes===undefined?'未記錄':<>{number(today.metrics.userCommittedGraphemes)}<small> 字</small></>}</dd><small>已驗證的文字提交量</small></div>
   <div><dt>本輪累計</dt><dd data-testid="trace-episode">{reliable?`${Math.floor(boundary.episode.accruedMs/60000)} 分`:'暫無法確認'}</dd><small>完成規定休息後重置 · 跨日不歸零</small></div>
   <div><dt>近 7 日紀錄</dt><dd>{observedWeek} / 7 日</dd><small>僅計已保留活動，不推算缺失日期</small></div>
  </dl>
 </RuneGlassSurface>
 {overview}
 </section>
 <section id="tw-history" className="tw-info-section"><div className="tw-history-heading"><h2>歷史趨勢</h2><div className="tw-trace-range" role="group" aria-label="趨勢範圍">{[7,30].map(n=><button type="button" key={n} aria-pressed={range===n} onClick={()=>setRange(n)}>{n} 日</button>)}</div></div>
 <h3>最近 7 天 · 活躍使用時間</h3>{usageTrend(false)}<p className="tw-trace-dim">按本地日期 · — 未記錄／涵蓋未知，0 才是已記錄零值。</p>
 {!today.observed&&<p>今日尚無已保留活動；未涵蓋的來源不視為零。</p>}
 <details className="tw-data-disclosure"><summary>文字輸入趨勢</summary><div className="tw-disclosure-body"><h3>已記錄輸入趨勢</h3>
 <div className="tw-trace-bars" role="list" style={{gridTemplateColumns:`repeat(${range},minmax(0,1fr))`}} aria-label={`${range} 日文字提交趨勢`}>
 {days.map(d=>{const value=d.metrics.userCommittedGraphemes;const state=value===undefined?(d.observed?'unrecorded':'missing'):value===0?'zero':'value';return <div key={d.date} className="tw-trace-day" role="listitem" data-state={state} aria-label={`${d.date}：${value===undefined?d.observed?'有其他活動，文字未記錄':'無活動紀錄，涵蓋未知':`${value} 字`}`}><span className="tw-trace-bar" style={{height:value===undefined?'0':`${Math.max(2,value/max*70)}px`}}/><span>{value===undefined?d.observed?'○':'—':value===0?'0':''}</span><small>{range===7||d===days[0]||d===days[days.length-1]?d.date.slice(5):''}</small></div>;})}
 </div>
 <p className="tw-trace-dim">— 無紀錄／涵蓋未知 · ○ 有其他活動、文字未記錄 · 0 實際零值</p>
 <p>{days.filter(d=>d.observed).length} / {range} 日有保留活動紀錄（非完整活動天數）</p>
 </div></details>
 <details className="tw-data-disclosure"><summary>功能使用分佈</summary><div className="tw-disclosure-body">{total>0?<section aria-label="功能使用分佈"><h3>{range} 日功能使用</h3>{[...modules].sort((a,b)=>b[1]-a[1]).map(([id,ms])=><div className="tw-trace-distribution" key={id}><span>{MODULE_LABELS_SHORT[id]??id}</span><meter min={0} max={total} value={ms} aria-label={`${MODULE_LABELS_SHORT[id]??id} ${Math.round(ms/total*100)}%`}/><span>{Math.round(ms/total*100)}%</span></div>)}</section>:<p>此期間尚無可顯示的功能使用時長。</p>}</div></details>
 <details className="tw-data-disclosure"><summary>資料說明</summary><div className="tw-disclosure-body">
  {source.events.length===0&&source.aggregates.length===0&&<p>尚無已保留語義歷史。文字提交與 Agent 完成紀錄尚未出現。</p>}
  {!projection.hasHistory&&<p>尚無已保留歷史。新提交與活躍使用會由既有來源記錄。</p>}
  <p>缺少數值表示未記錄，不表示零。工程活動 metadata 只保留在下方唯讀 Activity Console 與 AGENT 技術檢視。</p>
 </div></details>
 </section>
 <section id="tw-records" className="tw-info-section"><h2>活動記錄</h2>
 <details className="tw-activity-records tw-activity-console"><summary><span>Rune Activity Console</span><small>USER / AGENT · 唯讀 · 展開今日軌跡與資料涵蓋</small></summary><div className="tw-record-body">
 <header className="tw-console-header"><span>LOCAL RECORDS</span><span className="tw-console-status" data-status={failed?'unavailable':'recorded'}>{failed?'Unavailable · 上次成功讀取':'Recorded · 來源已讀取'}</span></header>
 <p className="tw-console-note">本機保留紀錄，不代表即時 Agent 連線。數值 0 表示已記錄零值。</p>
 <h3>今日軌跡 · {today.date}</h3>
 <dl><div><dt>USER · 已記錄輸入</dt><dd>{today.metrics.userCommittedGraphemes===undefined?'Not Recorded · 未記錄':`${number(today.metrics.userCommittedGraphemes)} 字`}</dd></div><div><dt>AGENT · 已完成執行</dt><dd>{today.metrics.agentDurationMs===undefined?'Not Recorded · 未記錄':duration(today.metrics.agentDurationMs)}</dd></div><div><dt>AGENT · 活動 metadata</dt><dd>{today.metrics.commandCount===undefined?'Not Recorded':number(today.metrics.commandCount)} commands · {today.metrics.changedFileCount===undefined?'Not Recorded':number(today.metrics.changedFileCount)} files</dd></div></dl>
 <footer><strong>部分資料涵蓋 · semantic v{projection.version}</strong><p>文字提交：{projection.textCoverage.join(' · ')}；修訂計完整提交量。Usage：活躍使用時間。Agent：已驗證完成紀錄。</p><p>Journal／Calendar／assistant 文字未涵蓋。缺少數值表示未記錄，不表示零。v{projection.version} 僅識別語義版本，並非整日完整量測。</p>{projection.legacy&&<p>另有舊版活動紀錄，未納入已驗證數值。</p>}</footer>
 </div></details></section>
 </section>;
}

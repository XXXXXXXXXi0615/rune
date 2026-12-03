import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RuneSegmentedControl } from '@/components/ui/rune';
import { AnniversaryPanel, type AnniversaryIdentityPresentation } from './AnniversaryPanel';
import { LifeWorkspace } from './LifeWorkspace';
import { CountdownSection } from '@/components/countdown/CountdownSection';
import type { CountdownEvent } from '@/features/countdown/countdownEngine';
import type { AnniversaryProjection } from '@/features/anniversary/anniversaryProjection';
import { periodCoversDate, periodDisplayRange, type PeriodRecord } from '@/utils/periodStorage';
export function CalendarLifeHub({date,records,projections,identities,onPeriod,onCountdown,initial='period'}:{date:string;records:PeriodRecord[];projections:readonly AnniversaryProjection[];identities:AnniversaryIdentityPresentation;onPeriod:(r?:PeriodRecord)=>void;onCountdown:(e:CountdownEvent|null)=>void;initial?:string}){
 const [tab,setTab]=useState(initial);
 return <div className="ct-life-hub"><RuneSegmentedControl label="生活工具" value={tab} onChange={setTab} items={[{value:'period',label:'Selene'},{value:'anniversary',label:'紀念日'},{value:'objects',label:'物品'}]}/>
 {tab==='period'&&<section className="ct-life-section"><h3>週期與紀錄</h3><p>記下當天的感受，資料只保存在本機。</p><button tabIndex={0} onClick={()=>onPeriod(records.find(r=>periodCoversDate(r,date,date)))}>＋ 記錄經期</button><Link to="/period">開啟 Selene</Link>{records.map(r=><button tabIndex={0} key={r.id} onClick={()=>onPeriod(r)}>{periodDisplayRange(r)}{r.notes?` · ${r.notes}`:''}</button>)}</section>}
 {tab==='anniversary'&&<><AnniversaryPanel projections={projections} selectedDate={date} identities={identities}/><button tabIndex={0} onClick={()=>onCountdown(null)}>＋ 新增重要日期</button><CountdownSection scopeDate={date} onCreate={()=>onCountdown(null)} onEdit={onCountdown} showCreateButton={false}/></>}
 {tab==='objects'&&<LifeWorkspace date={date}/>}
 </div>;
}

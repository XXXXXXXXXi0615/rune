import { useState } from 'react';
import { RuneSegmentedControl } from '@/components/ui/rune';
import { AnniversaryPanel, type AnniversaryIdentityPresentation } from './AnniversaryPanel';
import { LifeWorkspace } from './LifeWorkspace';
import { CountdownSection } from '@/components/countdown/CountdownSection';
import type { CountdownEvent } from '@/features/countdown/countdownEngine';
import type { AnniversaryProjection } from '@/features/anniversary/anniversaryProjection';

export function CalendarLifeHub({date,projections,identities,onCountdown,initial='anniversary'}:{date:string;projections:readonly AnniversaryProjection[];identities:AnniversaryIdentityPresentation;onCountdown:(e:CountdownEvent|null)=>void;initial?:string}){
 const tabStart = initial === 'objects' ? 'objects' : 'anniversary';
 const [tab,setTab]=useState(tabStart);
 return <div className="ct-life-hub"><RuneSegmentedControl label="生活工具" value={tab} onChange={setTab} items={[{value:'anniversary',label:'紀念日'},{value:'objects',label:'物品'}]}/>
 {tab==='anniversary'&&<><AnniversaryPanel projections={projections} selectedDate={date} identities={identities}/><button tabIndex={0} onClick={()=>onCountdown(null)}>＋ 新增重要日期</button><CountdownSection scopeDate={date} onCreate={()=>onCountdown(null)} onEdit={onCountdown} showCreateButton={false}/></>}
 {tab==='objects'&&<LifeWorkspace date={date}/>}
 </div>;
}

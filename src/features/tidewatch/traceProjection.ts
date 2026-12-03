import { addToDaily, ACTIVITY_COVERAGE_VERSION, type ActivityDailyAggregate, type SemanticActivityRecord } from './activityRetention';
import { projectUsageRecords } from '@/utils/usageSplit';
import { toLocalDateString } from '@/utils/date';
import type { DailyUsageRecord, UsageSession, UsageModuleId } from '@/types/usage';
export interface TraceSource { events: SemanticActivityRecord[]; aggregates: ActivityDailyAggregate[]; legacyCount: number }
// Presentation mapping of frozen v1 production commit producers, not all-Rune coverage.
const coverageByVersion = { 1: ['Chat', 'Rune Stash'] } as const;
export interface TraceDay { date: string; metrics: ActivityDailyAggregate['metrics']; usage?: number; modules: Partial<Record<UsageModuleId, number>>; observed: boolean }
/** Read model only; stored local days remain fixed. No source payload reaches UI. */
export function projectTrace(source: TraceSource, records: DailyUsageRecord[], session: UsageSession | null, now: Date, tracking = true) {
 const days = new Map<string, TraceDay>();
 const day = (date: string) => { if(!days.has(date)) days.set(date,{date,metrics:{},modules:{},observed:false}); return days.get(date)!; };
 for(const a of source.aggregates) if(a.coverageVersion===ACTIVITY_COVERAGE_VERSION) { const d=day(a.localDate); d.metrics={...a.metrics}; d.observed=true; }
 for(const event of source.events) if(event.coverageVersion===ACTIVITY_COVERAGE_VERSION) { const d=day(event.localDate); d.metrics=addToDaily({localDate:event.localDate,coverageVersion:1,updatedAt:0,metrics:d.metrics},event,0).metrics; d.observed=true; }
 for(const r of projectUsageRecords(records, tracking ? session : null, now.getTime())) { const d=day(r.dateKey); d.usage=r.totalDurationMs; d.modules={...r.moduleDurationsMs}; d.observed=true; }
 const today=toLocalDateString(now);
 const range=(count:number)=>Array.from({length:count},(_,i)=>{const date=new Date(now);date.setDate(date.getDate()-(count-1-i)); const key=toLocalDateString(date);return days.get(key)??{date:key,metrics:{},modules:{},observed:false};});
 return { today: days.get(today)??{date:today,metrics:{},modules:{},observed:false}, range, hasHistory:days.size>0, legacy:source.legacyCount>0, version:ACTIVITY_COVERAGE_VERSION, textCoverage:coverageByVersion[ACTIVITY_COVERAGE_VERSION] };
}

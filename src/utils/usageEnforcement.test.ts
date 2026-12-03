import { describe, expect, it } from 'vitest';
import { initialBoundary, reconcileBoundary } from '@/features/usage/usageBoundary';
import { deriveEnforcement, permitsBoundaryAction } from '@/features/usage/usageEnforcement';
import { createUsageStore } from '@/store/useUsageStore';
const now=+new Date(2026,9,6,12);
const make=()=>{const b=initialBoundary(now);b.rules.dailyLimitMinutes=100;b.rules.continuousLimitMinutes=100;return b;};
describe('Boundary enforcement and capabilities',()=>{
  it.each([[0,'normal'],[50,'inform'],[75,'warn'],[90,'prepareToStop'],[100,'dailyLimitReached']] as const)('confirmed daily %s maps to %s',(minutes, state)=>{expect(deriveEnforcement(make(),minutes*60000,now,'ready').state).toBe(state);});
  it('continuous exhaustion requires break, never daily quota exhaustion',()=>{const b=make();b.episode.accruedMs=100*60000;const s=deriveEnforcement(reconcileBoundary(b,now,0),0,now,'ready');expect(s.reason).toBe('breakRequired');expect(s.breakUntil).toBe(now+900000);});
  it('extension bypasses daily only, not late-night or break',()=>{const b=make();b.extension={dateKey:'2026-10-06',grantedAt:now,expiresAt:now+900000,reason:'emergency',source:'boundary',used:true};expect(deriveEnforcement(b,100*60000,now,'ready').blocked).toBe(false);b.rules.lateNightBoundary={startMinute:0,endMinute:1439};expect(deriveEnforcement(b,100*60000,now,'ready').reason).toBe('lateNightRestricted');b.breakState={required:true,startedAt:now,until:now+900000};expect(deriveEnforcement(b,100*60000,now,'ready').reason).toBe('breakRequired');});
  it('safe-stop permits only existing save/finalize plus explicit close/exit/inspect',()=>{const operation={id:'accepted',kind:'save',phase:'submitted' as const}, s=deriveEnforcement(make(),100*60000,now,'ready',[operation]);expect(s.state).toBe('safeStop');expect(permitsBoundaryAction(s,'new-work')).toBe(false);expect(permitsBoundaryAction(s,'save',operation)).toBe(true);expect(permitsBoundaryAction(s,'finalize',operation)).toBe(true);expect(permitsBoundaryAction(s,'save')).toBe(false);expect(permitsBoundaryAction(s,'exit')).toBe(true);expect(permitsBoundaryAction(s,'close')).toBe(true);expect(permitsBoundaryAction(s,'inspect')).toBe(true);});
  it('unreliable Boundary is explicit; safe existing work stays permitted',()=>{const b=make();expect(deriveEnforcement(b,0,now,'failed').state).toBe('durabilityUnavailable');b.clock.integrity='clock-anomaly';const s=deriveEnforcement(b,0,now,'ready');expect(s.state).toBe('integrityUnavailable');expect(s.reliable).toBe(false);expect(permitsBoundaryAction(s,'save',{id:'draft',kind:'draft',phase:'draft'})).toBe(true);expect(permitsBoundaryAction(s,'new-work')).toBe(false);});
  it('threshold events fire once from confirmed canonical mutation, never reads/renders',()=>{
    let time=now;const map=new Map<string,string>(),storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:()=>{}};
    const store=createUsageStore({storage,now:()=>time,monotonic:()=>time-now});
    const levels:number[]=[];const listen=(e:Event)=>{const d=(e as CustomEvent).detail;if(d.channel==='daily')levels.push(d.level);};window.addEventListener('rune:boundary-transition',listen);
    store.setState({isTracking:true});store.getState().requestBoundaryRules({...store.getState().boundary.rules,dailyLimitMinutes:100});
    for(const minute of [50,50,75,75,90,90,100,100]){store.setState({dailyRecords:[{dateKey:'2026-10-06',totalDurationMs:minute*60000,moduleDurationsMs:{home:minute*60000}}]});store.getState().reconcileUsage();store.getState().getEnforcement();}
    expect(levels).toEqual([50,75,90,100]);window.removeEventListener('rune:boundary-transition',listen);
    const reloaded=createUsageStore({storage,now:()=>time,monotonic:()=>time-now});expect(reloaded.getState().getEnforcement().reason).toBe('dailyLimitReached');
  });
});

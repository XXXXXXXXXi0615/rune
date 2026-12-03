import { beforeEach, describe, expect, it } from 'vitest';
import { createUsageStore, migrateUsageState } from '@/store/useUsageStore';
import { initialBoundary, changeRules, reconcileBoundary, localMidnightAfter, validBoundary, type BoundaryRuleInput } from '@/features/usage/usageBoundary';
import { toLocalDateString } from '@/utils/date';
function fixture(seed?: unknown, initialTime = +new Date(2026, 9, 6, 12)) {
  let time = initialTime, mono = 0;
  const values = new Map<string,string>();
  if (seed) values.set('lunartide-usage', JSON.stringify(seed));
  const storage = { getItem: (k:string) => values.get(k) ?? null, setItem:(k:string,v:string)=>{values.set(k,v);}, removeItem:(k:string)=>{values.delete(k);} };
  const make = () => createUsageStore({storage, now:()=>time, monotonic:()=>mono});
  const store = make();
  return { store, make, values, storage, now:()=>time, advance:(ms:number)=>{time+=ms;mono+=ms;}, wall:(ms:number)=>{time+=ms;} };
}
const rules = (s: ReturnType<typeof fixture>['store'], patch: Partial<BoundaryRuleInput> = {}) => ({...s.getState().boundary.rules, ...patch});
beforeEach(()=>{Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>true});Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});});
describe('Boundary v2 durable contract',()=>{
  it('preserves history and archives expired legacy escapes idempotently',()=>{
    const now=+new Date(2026,9,6,12), day=toLocalDateString(new Date(now));
    const input={sessions:[{id:'old',moduleId:'home',startedAt:now-1000,endedAt:now,dateKey:day}],dailyRecords:[{dateKey:day,totalDurationMs:1000,moduleDurationsMs:{home:1000}}],usageEvents:[],lockSettings:{enabled:true,dailyLimitMinutes:120,allowTemporaryExtension:true},temporaryExtensionMinutes:10,extensionExpiresAt:now+600000,passwordBypassExpiresAt:now+1000000};
    const v2=migrateUsageState(input,now);
    expect(v2.sessions).toEqual(input.sessions);expect(v2.dailyRecords).toEqual(input.dailyRecords);
    expect(v2.boundary.legacy?.passwordBypassExpiresAt).toBe(input.passwordBypassExpiresAt);
    expect(v2.boundary.extension?.source).toBe('legacy-retired');expect(migrateUsageState(v2,now+1000)).toEqual(v2);
    expect(validBoundary(v2.boundary)).toBe(true);
  });
  it.each([99,2])('quarantines unsupported/malformed envelope version %s without overwriting bytes',version=>{
    const f=fixture({version,state:{dailyRecords:[]}}), raw=f.values.get('lunartide-usage');
    f.store.getState().startTracking();f.store.getState().checkpointUsage();
    expect(f.store.getState().durability).toBe(version===99?'unsupported':'corrupt');expect(f.values.get('lunartide-usage')).toBe(raw);
  });
  it('reports storage failure and rejects commitment mutations while leaving work outside the store untouched',()=>{
    const f=fixture();f.store.getState().startTracking();f.storage.setItem=()=>{throw new Error('quota');};
    f.advance(15000);f.store.getState().checkpointUsage();expect(f.store.getState().durability).toBe('failed');expect(f.store.getState().getBoundaryDecision()).toBe('durability-unavailable');
    expect(f.store.getState().requestBoundaryRules(rules(f.store,{dailyLimitMinutes:30}))).toBe(false);
  });
  it('applies stricter now, queues relaxation, survives reload and activates next local day',()=>{
    const f=fixture();f.store.getState().startTracking();expect(f.store.getState().requestBoundaryRules(rules(f.store,{dailyLimitMinutes:60}))).toBe(true);
    f.store.getState().requestBoundaryRules(rules(f.store,{dailyLimitMinutes:120}));expect(f.store.getState().boundary.rules.dailyLimitMinutes).toBe(60);
    f.store.getState().stopTracking();const reloaded=f.make();expect(reloaded.getState().boundary.pendingRuleChange).not.toBeNull();expect(reloaded.getState().boundary.rules.dailyLimitMinutes).toBe(60);
    f.advance(86400000);reloaded.getState().startTracking();expect(reloaded.getState().boundary.rules.dailyLimitMinutes).toBe(120);
    reloaded.getState().requestBoundaryRules(rules(reloaded,{dailyLimitMinutes:null}));expect(reloaded.getState().cancelPendingRuleChange()).toBe(true);expect(reloaded.getState().boundary.pendingRuleChange).toBeNull();
  });
  it('non-owner cannot relax or overwrite checkpoint state',()=>{
    const f=fixture();f.store.getState().startTracking();f.advance(15000);f.store.getState().checkpointUsage();const raw=f.values.get('lunartide-usage');
    const other=f.make();expect(other.getState().requestBoundaryRules(rules(other,{dailyLimitMinutes:20}))).toBe(false);expect(f.values.get('lunartide-usage')).toBe(raw);
  });
  it('route changes preserve episode; pause excludes inactive time; checkpoint recovery does not invent tail',()=>{
    const f=fixture();f.store.getState().startTracking();const id=f.store.getState().boundary.episode.id;f.advance(15000);f.store.getState().checkpointUsage();
    f.advance(3000);const crash=f.make();expect(crash.getState().boundary.episode.accruedMs).toBe(15000);expect(crash.getState().boundary.checkpoint.unknownInterval).not.toBeNull();expect(crash.getState().getTodayTotalMs()).toBe(15000);
    f.store.getState().switchModule('calendar');expect(f.store.getState().boundary.episode.id).toBe(id);f.advance(2000);f.store.getState().pauseSession();expect(f.store.getState().boundary.episode.accruedMs).toBe(20000);
    f.advance(10000);f.store.getState().resumeSession();f.advance(5000);f.store.getState().pauseSession();expect(f.store.getState().boundary.episode.accruedMs).toBe(25000);expect(f.store.getState().getTodayTotalMs()).toBe(25000);
    expect(f.store.getState().sessions.reduce((n,s)=>n+s.endedAt!-s.startedAt,0)).toBe(25000);
  });
  it('break persists and only satisfied deadline resets episode',()=>{
    const f=fixture();f.store.getState().startTracking();f.store.getState().requestBoundaryRules(rules(f.store,{continuousLimitMinutes:1,breakMinutes:15}));f.advance(60000);f.store.getState().checkpointUsage();
    const b=f.store.getState().boundary;expect(b.breakState.required).toBe(true);expect(f.store.getState().currentSession).toBeNull();
    const reload=f.make();expect(reload.getState().boundary.breakState).toEqual(b.breakState);f.advance(899999);reload.getState().startTracking();expect(reload.getState().boundary.breakState.required).toBe(true);
    f.advance(1);reload.getState().reconcileUsage();expect(reload.getState().boundary.episode.accruedMs).toBe(0);expect(reload.getState().boundary.episode.id).not.toBe(b.episode.id);
  });
  it('midnight splits daily buckets but preserves episode and unfinished break',()=>{
    const at=+new Date(2026,9,6,23,59), b=initialBoundary(at);b.episode.accruedMs=1000;b.breakState={required:true,startedAt:at,until:at+900000};
    const next=reconcileBoundary(b,at+120000,0);expect(next.episode).toEqual(b.episode);expect(next.breakState).toEqual(b.breakState);
  });
  it('grants only after 30 seconds, once/day, 15 minutes, persists; old password cannot bypass',async()=>{
    const f=fixture({version:1,state:{dailyRecords:[],sessions:[],lockSettings:{enabled:true,dailyLimitMinutes:1,allowTemporaryExtension:true}}});
    f.store.getState().startTracking();f.advance(60000);f.store.getState().checkpointUsage();const id=f.store.getState().beginEmergencyExtension('save-submit')!;
    expect(id).toBeTruthy();expect((await f.store.getState().confirmEmergencyExtension(id)).ok).toBe(false);f.advance(30000);
    const result=await f.store.getState().confirmEmergencyExtension(id);expect(result).toEqual({ok:true,expiresAt:f.now()+900000});expect(f.make().getState().boundary.extension).toEqual(f.store.getState().boundary.extension);
    expect((await f.store.getState().confirmEmergencyExtension(id)).ok).toBe(false);f.store.getState().clearExtension();f.store.getState().grantPasswordBypass();expect(f.store.getState().isLocked()).toBe(true);expect(f.store.getState().beginEmergencyExtension('emergency')).toBeNull();
  });
  it('requires enum reason and truncates late grant at local midnight',async()=>{
    const at=+new Date(2026,9,6,23,58);const b=initialBoundary(at,{enabled:true,dailyLimitMinutes:1,allowTemporaryExtension:true});
    const f=fixture({version:2,state:{sessions:[],dailyRecords:[{dateKey:'2026-10-06',totalDurationMs:60000,moduleDurationsMs:{home:60000}}],usageEvents:[],boundary:b}}, at);
    f.store.getState().startTracking();expect(f.store.getState().beginEmergencyExtension('invalid' as any)).toBeNull();const id=f.store.getState().beginEmergencyExtension('emergency')!;f.advance(30000);expect(await f.store.getState().confirmEmergencyExtension(id)).toEqual({ok:true,expiresAt:localMidnightAfter('2026-10-06')});
  });
  it('clock rollback/jump never adds guessed time or grants more quota',()=>{
    const f=fixture();f.store.getState().startTracking();f.advance(15000);f.store.getState().checkpointUsage();f.wall(-5000);f.store.getState().checkpointUsage();expect(f.store.getState().boundary.clock.integrity).toBe('clock-anomaly');expect(f.store.getState().getTodayTotalMs()).toBe(15000);
    const g=fixture();g.store.getState().startTracking();g.wall(3600000);g.store.getState().checkpointUsage();expect(g.store.getState().boundary.clock.integrity).toBe('clock-anomaly');expect(g.store.getState().getTodayTotalMs()).toBe(0);
  });
  it('dedupes thresholds by day/version/episode without notifications',()=>{
    const at=+new Date(2026,9,6,12), b=initialBoundary(at);b.rules.dailyLimitMinutes=100;b.rules.continuousLimitMinutes=100;b.episode.accruedMs=75*60000;
    const a=reconcileBoundary(b,at,90*60000);expect(a.transitions.daily?.level).toBe(90);expect(a.transitions.continuous?.level).toBe(75);expect(reconcileBoundary(a,at,50*60000).transitions.daily?.level).toBe(90);
    const changed=changeRules(a,{...a.rules,dailyLimitMinutes:50},at);expect(reconcileBoundary(changed,at,90*60000).transitions.daily?.key).not.toBe(a.transitions.daily?.key);
  });
  it('mixed rules apply strict dimensions now; disabling night and shortening break wait',()=>{
    const at=+new Date(2026,9,6,12), b=initialBoundary(at);b.rules.dailyLimitMinutes=100;b.rules.continuousLimitMinutes=30;b.rules.lateNightBoundary={startMinute:1380,endMinute:360};
    const changed=changeRules(b,{...b.rules,dailyLimitMinutes:50,continuousLimitMinutes:60,breakMinutes:5,lateNightBoundary:null},at);
    expect(changed.rules.dailyLimitMinutes).toBe(50);expect(changed.rules.continuousLimitMinutes).toBe(30);expect(changed.rules.breakMinutes).toBe(15);expect(changed.rules.lateNightBoundary).toEqual(b.rules.lateNightBoundary);expect(changed.pendingRuleChange?.rules.breakMinutes).toBe(5);
    const next=reconcileBoundary(changed,localMidnightAfter('2026-10-06'),0);expect(next.rules.continuousLimitMinutes).toBe(60);expect(next.rules.lateNightBoundary).toBeNull();
  });
  it('enabling extension is a relaxation and reload cannot activate early',()=>{
    const f=fixture();f.store.getState().startTracking();f.store.getState().requestBoundaryRules(rules(f.store,{emergencyExtensionPolicy:{enabled:true,minutes:15,maxPerDay:1,confirmationSeconds:30}}));
    expect(f.store.getState().boundary.rules.emergencyExtensionPolicy.enabled).toBe(false);expect(f.make().getState().boundary.rules.emergencyExtensionPolicy.enabled).toBe(false);
  });
  it('new local day restores extension allowance without erasing audit history',async()=>{
    const at=+new Date(2026,9,6,23,58), b=initialBoundary(at,{enabled:true,dailyLimitMinutes:1,allowTemporaryExtension:true});
    const f=fixture({version:2,state:{sessions:[],dailyRecords:[{dateKey:'2026-10-06',totalDurationMs:60000,moduleDurationsMs:{home:60000}}],usageEvents:[],boundary:b}},at);
    f.store.getState().startTracking();const id=f.store.getState().beginEmergencyExtension('emergency')!;f.advance(30000);await f.store.getState().confirmEmergencyExtension(id);
    f.advance(90000);f.store.getState().reconcileUsage();expect(f.store.getState().getBoundaryDecision()).toBe('eligible');expect(f.store.getState().boundary.extensionHistory).toHaveLength(1);
    f.store.getState().resumeSession();f.advance(60000);f.store.getState().checkpointUsage();expect(f.store.getState().beginEmergencyExtension('necessary-communication')).toBeTruthy();
  });
  it('confirmed recovered time plus a new interval never includes the unknown crash tail',()=>{
    const f=fixture();f.store.getState().startTracking();f.advance(15000);f.store.getState().checkpointUsage();f.advance(9000);
    const restored=f.make();restored.getState().startTracking();f.advance(5000);restored.getState().pauseSession();expect(restored.getState().getTodayTotalMs()).toBe(20000);expect(restored.getState().boundary.episode.accruedMs).toBe(20000);
  });
  it('an actual midnight-crossing episode keeps its id and exact elapsed buckets',()=>{
    const at=+new Date(2026,9,6,23,50), f=fixture(undefined,at);f.store.getState().startTracking();const id=f.store.getState().boundary.episode.id;
    f.advance(1800000);f.store.getState().pauseSession();expect(f.store.getState().boundary.episode.id).toBe(id);expect(f.store.getState().boundary.episode.accruedMs).toBe(1800000);expect(f.store.getState().dailyRecords.map(r=>r.totalDurationMs)).toEqual([600000,1200000]);
  });

});

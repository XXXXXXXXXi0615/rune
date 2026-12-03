import { describe,it,expect } from 'vitest';
import { projectTrace } from './traceProjection';
import { semanticActivity,addToDaily } from './activityRetention';
const now=new Date(2026,9,5,12);
describe('TRACE readonly projections',()=>{
 it('combines disjoint raw/compacted values and preserves unknown versus explicit zero',()=>{
  const old=semanticActivity({actor:'user',surface:'chat',kind:'text_committed',sourceId:'a',occurredAt:new Date(2026,9,4,12).getTime(),counts:{committedGraphemes:5}});
  const raw=semanticActivity({actor:'user',surface:'stash',kind:'text_committed',sourceId:'b',occurredAt:old.occurredAt,counts:{committedGraphemes:6}});
  const zero=semanticActivity({actor:'agent',surface:'agent',kind:'agent_completed',sourceId:'z',occurredAt:now.getTime(),durationMs:0,counts:{commandCount:0}});
  const p=projectTrace({events:[raw,zero],aggregates:[addToDaily(undefined,old,0)],legacyCount:0},[],null,now);
  expect(p.range(7).at(-2)?.metrics.userCommittedGraphemes).toBe(11);expect(p.today.metrics.agentDurationMs).toBe(0);expect(p.today.metrics.commandCount).toBe(0);expect(p.today.metrics.changedFileCount).toBeUndefined();expect(p.range(7)[0].observed).toBe(false);
 });
 it('keeps stored local day and splits active usage across midnight without mutating source',()=>{
  const e=semanticActivity({actor:'user',surface:'chat',kind:'text_committed',sourceId:'midnight',occurredAt:new Date(2026,9,4,23,59).getTime(),counts:{committedGraphemes:2}});
  const session={id:'s',moduleId:'chat' as const,startedAt:new Date(2026,9,4,23,59).getTime(),dateKey:'2026-10-04'};
  const p=projectTrace({events:[e],aggregates:[],legacyCount:1},[],session,new Date(2026,9,5,0,1));
  expect(p.today.metrics.userCommittedGraphemes).toBeUndefined();expect(p.today.usage).toBe(60000);expect(p.range(7).at(-2)?.metrics.userCommittedGraphemes).toBe(2);expect(p.range(7).at(-2)?.usage).toBe(60000);expect(session).not.toHaveProperty('endedAt');expect(p.legacy).toBe(true);
 });
});

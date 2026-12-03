import { describe, expect, it } from 'vitest';
import { addDays, dayStart, isToday, weekDates, normalizeTimelineEvent, occurrences, layoutDay } from './timelineModel';
import { calendarBackupStorage } from './timelineStorage';
import type { CalendarEvent } from '@/types';
const old: CalendarEvent = { id: 'old', title: '舊日程', type: 'event', date: '2026-12-31', isAllDay: true, completed: false, description: '原備註' };
describe('timeline P0', () => {
 it('migrates losslessly and idempotently', () => { const e = normalizeTimelineEvent(old); expect(e).toMatchObject(old); expect(e.allDay).toBe(true); expect(e.start).toBe(+dayStart('2026-12-31')); expect(e.end).toBe(+dayStart('2027-01-01')); expect(normalizeTimelineEvent(e)).toEqual(e); });
 it('backs up exact raw bytes once before owner read; failure blocks writes', () => {
  const map = new Map<string,string>(); const raw = JSON.stringify({ version: 3, state: { customEvents: [old] } }); map.set('lunartide_data',raw);
  const storage = { getItem: (key:string) => map.get(key) ?? null, setItem: (key:string,value:string) => { map.set(key,value); }, removeItem:(key:string) => {map.delete(key);} };
  const original = globalThis.localStorage; Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true});
  try { const wrapped = calendarBackupStorage(storage); wrapped.getItem('lunartide_data'); wrapped.setItem('lunartide_data',raw + ' '); expect(map.get('lunartide_data_backup_v1')).toBe(raw); map.delete('lunartide_data_backup_v1'); storage.setItem = () => {throw Error('quota');}; expect(() => wrapped.setItem('lunartide_data','new')).toThrow('quota'); expect(map.get('lunartide_data')).toBe(raw + ' '); }
  finally { Object.defineProperty(globalThis,'localStorage',{value:original,configurable:true}); }
 });
 it.each([['2026-11-01',1,'2026-10-26','2026-11-01'],['2026-11-01',0,'2026-11-01','2026-11-07'],['2027-01-01',1,'2026-12-28','2027-01-03'],['2027-01-01',0,'2026-12-27','2027-01-02']] as const)('local week %s / %s', (date,start,first,last) => {const week=weekDates(date,start); expect(week[0]).toBe(first);expect(week[6]).toBe(last);});
 it('local today uses wall date and local month rollover',()=>{ expect(isToday('2026-11-05',new Date(2026,10,5,23,59))).toBe(true);expect(isToday('2026-11-06',new Date(2026,10,5,23,59))).toBe(false);expect(+addDays(dayStart('2026-10-31'),1)).toBe(+dayStart('2026-11-01')); });
 it('uses local midnight across DST',()=>{const previous=process.env.TZ;process.env.TZ='America/New_York';try{expect(+addDays(dayStart('2026-03-08'),1)-+dayStart('2026-03-08')).toBe(23*3600000);expect(+addDays(dayStart('2026-11-01'),1)-+dayStart('2026-11-01')).toBe(25*3600000);}finally{process.env.TZ=previous;}});
 it('expands all five rules only in range and skips missing month days',()=>{for(const repeat of ['daily','weekdays','weekly','monthly','yearly'] as const){const e=normalizeTimelineEvent({...old,date:'2026-01-31',repeat});const out=occurrences([e],+dayStart('2026-02-01'),+dayStart('2026-03-02')); expect(out.every(o=>o.start<+dayStart('2026-03-02')&&o.end>+dayStart('2026-02-01'))).toBe(true);if(repeat==='monthly'||repeat==='yearly')expect(out).toHaveLength(0);}});
 it('slices midnight and gives three overlapping events equal columns',()=>{const e=normalizeTimelineEvent({...old,isAllDay:false,start:+new Date(2026,11,31,23),end:+new Date(2027,0,1,1),allDay:false});const out=occurrences([e],+dayStart('2026-12-31'),+dayStart('2027-01-02'));expect(layoutDay(out,'2027-01-01')[0]).toMatchObject({top:0,minutes:60});const triple=occurrences([e,{...e,id:'b'},{...e,id:'c'}],+dayStart('2026-12-31'),+dayStart('2027-01-02'));expect(layoutDay(triple,'2026-12-31').map(s=>[s.column,s.columns])).toEqual([[0,3],[1,3],[2,3]]);});
});
describe('calendar compatibility and scale',()=>{
 it('lays out 500 events in visible week without persisted expansion',()=>{const events=Array.from({length:500},(_,i)=>normalizeTimelineEvent({...old,id:String(i),date:`2026-11-0${2+i%7}`,isAllDay:false,startTime:`${String(8+Math.floor(i/7)%12).padStart(2,'0')}:00`,endTime:`${String(9+Math.floor(i/7)%12).padStart(2,'0')}:00`}));const before=JSON.stringify(events);const start=performance.now();const out=occurrences(events,+dayStart('2026-11-02'),+dayStart('2026-11-09'));const days=weekDates('2026-11-05').map(date=>layoutDay(out,date));expect(days.flat()).toHaveLength(500);expect(performance.now()-start).toBeLessThan(200);expect(JSON.stringify(events)).toBe(before);});
});
describe('legacy update compatibility',()=>{
 it('keeps all-day local midnight while moving across DST',async()=>{const {shiftEventStart}=await import('./timelineModel');const previous=process.env.TZ;process.env.TZ='America/New_York';try{const e=normalizeTimelineEvent({...old,date:'2026-03-08'});const moved=shiftEventStart(e,+dayStart('2026-03-09'));expect(moved.end).toBe(+dayStart('2026-03-10'));}finally{process.env.TZ=previous;}});
 it('legacy date/time edit updates epochs while retaining duration',async()=>{const {applyTimelinePatch}=await import('./timelineModel');const e=normalizeTimelineEvent({...old,date:'2026-11-05',isAllDay:false,startTime:'09:00',endTime:'10:30'});const patched=applyTimelinePatch(e,{date:'2026-11-06',startTime:'11:00'});expect(patched.start).toBe(+new Date(2026,10,6,11));expect(patched.end-patched.start).toBe(90*60000);});
});

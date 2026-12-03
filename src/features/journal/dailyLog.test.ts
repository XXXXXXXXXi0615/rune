import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { JournalEntry } from '@/types';
import { createDefaultStore, normalizeStore, STORAGE_KEY } from '@/store/storage';
import { useAppStore } from '@/store/useAppStore';
import { useActivityLedgerStore } from '@/features/tidewatch/activityLedgerStore';
import { isOrdinaryShareableJournal, lookupDailyLog } from './dailyLog';
import { createDailyLog, updateDailyLog } from './dailyLogActions';
const day = '2026-10-09';
const record = (id = 'a', patch: Partial<JournalEntry> = {}): JournalEntry => ({ id, purpose: 'daily-log', kind:'diary', author:'user', origin:'user', source:'manual', access:'private', aiAccess:'private', occurredOn:day, createdAt:'2026-10-09T01:00:00Z', updatedAt:'2026-10-09T01:00:00Z', content:'private text', tags:[], attachments:[], favorite:false, pinned:false, archived:false, ...patch });
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026,9,9,12)); useAppStore.setState({ ...createDefaultStore(), aiTyping:false }); });
afterEach(() => vi.useRealTimers());
describe('Daily Log canonical foundation', () => {
 it('normalizes old records identically and never infers daily purpose from content/tags/date', () => {
  const ordinary = record('old', {purpose:undefined,title:'Daily Log',tags:['daily-log']});
  const once=normalizeStore({...createDefaultStore(),journalWorkspaceEntries:[ordinary],journalSchemaVersion:3});
  const twice=normalizeStore(once);
  expect(once.journalWorkspaceEntries).toEqual(twice.journalWorkspaceEntries);
  expect(once.journalWorkspaceEntries[0]).not.toHaveProperty('purpose'); expect(once.journalSchemaVersion).toBe(4);
  expect(lookupDailyLog(once.journalWorkspaceEntries,day).status).toBe('missing');
 });
 it('preserves purpose on actual persist rehydration with app version 3 and same key', async () => {
  expect(createDailyLog(day,{content:'durable'}).status).toBe('created');
  const raw=localStorage.getItem(STORAGE_KEY)!; expect(JSON.parse(raw).version).toBe(3);
  useAppStore.setState({journalWorkspaceEntries:[]}); localStorage.setItem(STORAGE_KEY,raw);
  await useAppStore.persist.rehydrate();
  const entry=useAppStore.getState().journalWorkspaceEntries[0]; expect(entry.purpose).toBe('daily-log'); expect(entry.content).toBe('durable'); expect(useAppStore.getState().journalSchemaVersion).toBe(4);
 });
 it('legacy Diary migration remains ordinary Journal with its explicit local date', () => {
  const data=normalizeStore({...createDefaultStore(),journalSchemaVersion:0,diaryEntries:[{id:'legacy-diary',author:'user',visibility:'private',title:'Daily Log',content:'legacy private text',date:'2026-10-08',createdAt:Date.now(),updatedAt:Date.now(),source:'manual'} as never]});
  expect(data.journalWorkspaceEntries[0]).toMatchObject({id:'journal-diary-legacy-diary',occurredOn:'2026-10-08',content:'legacy private text'});expect(data.journalWorkspaceEntries[0]).not.toHaveProperty('purpose');expect(data.journalSchemaVersion).toBe(4);
 });
 it('drops invalid purpose instead of granting Daily Log membership', () => {
  const normalized=normalizeStore({...createDefaultStore(),journalWorkspaceEntries:[record('bad',{purpose:'daily' as never})]});
  expect(normalized.journalWorkspaceEntries[0]).not.toHaveProperty('purpose');
 });
 it('validates dates, excludes ordinary and generated same-date records', () => {
  const entries=[record('ordinary',{purpose:undefined}),record('call',{source:'chat'}),record('generated',{origin:'system'}),record()];
  expect(lookupDailyLog(entries,'2026-02-30').status).toBe('invalid-date');
  const found=lookupDailyLog(entries,day); expect(found.status).toBe('active'); if(found.status==='active'){expect(found.primary.id).toBe('a');expect(found.duplicates).toBe(false);}
 });
 it('deterministically selects oldest then lexical ID without mutating candidates', () => {
  const entries=[record('z'),record('b',{createdAt:'2026-10-08T01:00:00Z'}),record('a',{createdAt:'2026-10-08T01:00:00Z'})]; const before=JSON.stringify(entries);
  const found=lookupDailyLog(entries,day); if(found.status!=='active')throw Error('missing'); expect(found.primary.id).toBe('a');expect(found.duplicates).toBe(true);expect(JSON.stringify(entries)).toBe(before);
 });
 it('archived identity prevents another create', () => {useAppStore.setState({journalWorkspaceEntries:[record('archived',{archived:true})]});expect(createDailyLog(day,{content:'other'})).toEqual({status:'already-exists',id:'archived'});});
 it('tombstones survive normalization and block creation until explicit canonical restore', () => {
  const normalized=normalizeStore({...createDefaultStore(),journalWorkspaceEntries:[record('deleted',{deletedAt:0,purgeAt:9999999999999})]}); useAppStore.setState(normalized);
  expect(lookupDailyLog(normalized.journalWorkspaceEntries,day).status).toBe('restore-required');expect(createDailyLog(day,{content:'other'}).status).toBe('restore-required');
  expect(useAppStore.getState().restoreJournalEntries(['deleted'])).toBe(1);expect(lookupDailyLog(useAppStore.getState().journalWorkspaceEntries,day).status).toBe('active');
 });
 it('active surviving duplicate wins over older deleted record', () => {const found=lookupDailyLog([record('deleted',{deletedAt:1,createdAt:'2020-01-01T00:00:00Z'}),record('active')],day);if(found.status!=='active')throw Error('missing');expect(found.primary.id).toBe('active');});
 it('today creates once through Journal, private and without linked Memory', () => {
  const created=createDailyLog(day,{content:'user body'});expect(created.status).toBe('created');expect(createDailyLog(day,{content:'second'}).status).toBe('already-exists');
  expect(useAppStore.getState().journalWorkspaceEntries).toHaveLength(1);expect(useAppStore.getState().journalWorkspaceEntries[0]).toMatchObject({purpose:'daily-log',author:'user',origin:'user',source:'manual',kind:'diary',aiAccess:'private',access:'private',occurredOn:day});expect(useAppStore.getState().memoryEntries).toHaveLength(0);
 });
 it('rejects missing past/future and invalid content creation', () => {expect(createDailyLog('2026-10-08',{content:'x'}).status).toBe('not-today');expect(createDailyLog('2026-10-10',{content:'x'}).status).toBe('not-today');expect(createDailyLog(day,{content:4 as never}).status).toBe('invalid-content');});
 it('updates primary text only, preserving date and ownership even with hostile extra fields', () => {
  useAppStore.setState({journalWorkspaceEntries:[record('old',{occurredOn:'2026-10-08'}),record('unrelated',{purpose:undefined})]});
  expect(updateDailyLog('old',{content:'revised',purpose:undefined,occurredOn:day,author:'lunaris',aiAccess:'reference'} as never).status).toBe('updated');
  expect(useAppStore.getState().journalWorkspaceEntries[0]).toMatchObject({purpose:'daily-log',occurredOn:'2026-10-08',author:'user',aiAccess:'private',content:'revised'});expect(useAppStore.getState().journalWorkspaceEntries[1].content).toBe('private text');
 });
 it('refuses update of future, deleted, ordinary or non-primary IDs', () => {
  useAppStore.setState({journalWorkspaceEntries:[record('future',{occurredOn:'2026-10-10'}),record('ordinary',{purpose:undefined}),record('z'),record('a')]});
  expect(updateDailyLog('future',{content:'x'}).status).toBe('future-date');expect(updateDailyLog('ordinary',{content:'x'}).status).toBe('not-canonical');expect(updateDailyLog('z',{content:'x'}).status).toBe('not-canonical');
  useAppStore.setState({journalWorkspaceEntries:[record('deleted',{deletedAt:1})]});expect(updateDailyLog('deleted',{content:'x'}).status).toBe('restore-required');
 });
 it('uses non-UTC local midnight, freezes entry date across midnight, and rejects yesterday creation', () => {
  expect(new Date().getTimezoneOffset()).not.toBe(0);
  vi.setSystemTime(new Date(2026,9,9,23,59,59));const result=createDailyLog(day,{content:'before midnight'});if(result.status!=='created')throw Error('not created');
  vi.setSystemTime(new Date(2026,9,10,0,0,1));expect(updateDailyLog(result.id,{content:'after midnight'}).status).toBe('updated');expect(useAppStore.getState().journalWorkspaceEntries[0].occurredOn).toBe(day);expect(createDailyLog(day,{content:'late'}).status).toBe('not-today');expect(createDailyLog('2026-10-10',{content:'next'}).status).toBe('created');
 });
 it('has no Ledger/TRACE ingestion or body leakage on create/update', () => {
  const before=JSON.stringify(useActivityLedgerStore.getState());const result=createDailyLog(day,{content:'sensitive journal text'});if(result.status!=='created')throw Error('not created');updateDailyLog(result.id,{content:'more private text'});
  expect(JSON.stringify(useActivityLedgerStore.getState())).toBe(before);expect(JSON.stringify(useActivityLedgerStore.getState())).not.toContain('private text');
 });
 it('private daily entries never enter the ordinary call picker while ordinary behavior remains', () => {
  expect(isOrdinaryShareableJournal(record())).toBe(false);expect(isOrdinaryShareableJournal(record('old',{purpose:undefined}))).toBe(true);expect(isOrdinaryShareableJournal(record('arch',{purpose:undefined,archived:true}))).toBe(false);
 });
});

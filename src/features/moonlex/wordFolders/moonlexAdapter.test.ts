import { describe, expect, it, vi } from 'vitest';
import { selectDueCount, selectTodayVocabulary } from '@/store/useMoonLexStore';
import type { VocabularyEntry, VocabularyPracticeRecord } from '../types';
import { createJudgmentBuffer, deriveStoreFolders, toPracticeInput, toWord } from './moonlexAdapter';
const now = Date.parse('2026-11-10T12:00:00+08:00');
const entries: VocabularyEntry[] = Array.from({ length: 6 }, (_, i) => ({ id: `v${i}`, language: i % 2 ? 'ja' : 'en', term: `term${i}`, reading: 'reading', phonetic: '/sound/', meanings: ['詞義一', '詞義二'], example: 'Example.', exampleTranslation: '例句。', tags: [], difficulty: 2, mastery: i === 2 ? 'mastered' : i === 3 ? 'familiar' : i === 1 || i === 4 ? 'learning' : 'new', favorite: i === 1 || i === 2, createdAt: i, updatedAt: i }));
const records: VocabularyPracticeRecord[] = [ { id: 'r1', vocabularyId: 'v4', result: 'again', mode: 'flip', reviewedAt: now - 1000 }, { id: 'future', vocabularyId: 'v5', result: 'good', mode: 'flip', reviewedAt: now + 1000 } ];
describe('canonical store adapter', () => {
  it('maps six collections without mutating data and matches actual due selector', () => {
    const before = JSON.stringify({ entries, records }), folders = deriveStoreFolders(entries, records, now);
    expect(folders.map(f => f.id)).toEqual(['today','starred','review','all','en','ja']);
    expect(folders[0].words.map(w => w.id)).toEqual(selectTodayVocabulary({ entries, practiceRecords: records }, now).map(e => e.id));
    expect(folders[1].words.map(w => w.id)).toEqual(['v1','v2']);
    expect(folders[2].words.map(w => w.id)).toEqual(['v0','v1','v5']);
    expect(folders[2].words.length).toBe(selectDueCount({ entries, practiceRecords: records }, now));
    expect(folders[3].words.map(w => w.id)).toEqual(entries.map(entry => entry.id));
    expect(folders[4].words.every(w => w.lang === 'en')).toBe(true);expect(folders[5].words.every(w => w.lang === 'ja')).toBe(true);
    expect(JSON.stringify({ entries, records })).toBe(before);
  });
  it('maps real card content and supplies safe missing optional values', () => {
    expect(toWord(entries[1])).toMatchObject({ word:'term1', reading:'reading', phonetic:'/sound/', meaning:'詞義一 · 詞義二', example:'Example.', exampleZh:'例句。', starred:true, status:'unknown' });
    expect(toWord({ ...entries[0], reading: undefined, phonetic: undefined, example: undefined, exampleTranslation: undefined })).toMatchObject({ reading:'', phonetic:'', example:'', exampleZh:'' });
  });
  it.each([['known','good'],['unknown','again']] as const)('maps %s to flip/%s with judgment time', (result, answer) => expect(toPracticeInput({ wordId:'v0',result,reviewedAt:now })).toEqual({ vocabularyId:'v0',result:answer,mode:'flip',reviewedAt:now }));
  it('favorites reflect actual toggles and today reviews leave the due collection', () => {
    const changed = entries.map(e => e.id === 'v0' ? { ...e, favorite:true } : e);
    expect(deriveStoreFolders(changed, records, now)[1].words).toHaveLength(3);
    expect(deriveStoreFolders(entries, [...records,{ id:'r2',vocabularyId:'v0',result:'again',mode:'flip',reviewedAt:now }],now)[2].words.map(w=>w.id)).not.toContain('v0');
  });
  it('empty store never invents demo words', () => expect(deriveStoreFolders([],[],now).map(f=>f.words.length)).toEqual([0,0,0,0,0,0]));
});
describe('one-slot append-only judgment buffer', () => {
  const setup = () => { const commit=vi.fn(()=>true),changed=vi.fn(),buffer=createJudgmentBuffer({canWrite:()=>true,commit,changed});return {commit,changed,buffer}; };
  it('holds latest, commits previous on next and never lets undo delete a committed result',()=>{const {buffer,commit}=setup();buffer.judge('a','unknown',10);expect(commit).not.toHaveBeenCalled();buffer.judge('b','known',20);expect(commit).toHaveBeenCalledExactlyOnceWith({vocabularyId:'a',result:'again',mode:'flip',reviewedAt:10});expect(buffer.undo('a')).toBe(false);expect(buffer.undo('b')).toBe(true);expect(buffer.undo('b')).toBe(false);buffer.flush();expect(commit).toHaveBeenCalledTimes(1);});
  it('undo discards pending without any store write; favorites are not coupled',()=>{const {buffer,commit}=setup();buffer.judge('a','known',10);expect(buffer.undo('a')).toBe(true);buffer.flush();expect(commit).not.toHaveBeenCalled();});
  it.each(['exit','unmount','finish','pagehide'])('flushes exactly once across %s/repeated lifecycle calls',()=>{const {buffer,commit}=setup();buffer.judge('a','known',10);expect(buffer.flush()).toBe(true);buffer.flush();buffer.flush();expect(commit).toHaveBeenCalledTimes(1);expect(buffer.pending).toBeNull();});
  it('blocks readonly queue and flush without writing, and retains failed pending work',()=>{let writable=true;const commit=vi.fn(()=>false),buffer=createJudgmentBuffer({canWrite:()=>writable,commit,changed:()=>{}});buffer.judge('a','known',10);expect(buffer.flush()).toBe(false);expect(buffer.pending?.wordId).toBe('a');writable=false;expect(buffer.judge('b','unknown',20)).toBe(false);expect(buffer.undo('a')).toBe(false);expect(buffer.flush()).toBe(false);expect(commit).toHaveBeenCalledTimes(1);});
  it('takes the slot before commit so reentrant lifecycle flush cannot duplicate it',()=>{const commit=vi.fn(()=>{buffer.flush();return true;}),buffer=createJudgmentBuffer({canWrite:()=>true,commit,changed:()=>{}});buffer.judge('a','known',10);buffer.flush();expect(commit).toHaveBeenCalledTimes(1);});
});

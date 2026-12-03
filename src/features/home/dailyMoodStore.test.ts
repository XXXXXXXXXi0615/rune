import { beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'lunartide-daily-mood-v1';
const TODAY = '2026-09-28';

async function freshStore() {
  vi.resetModules();
  return (await import('@/store/useDailyMoodStore')).useDailyMoodStore;
}

describe('Daily Mood canonical records', () => {
  beforeEach(() => localStorage.clear());

  it('sets, replaces and toggles the same mood off for one local date', async () => {
    const store = await freshStore();
    store.getState().setMood(TODAY, 'calm');
    expect(store.getState().getMood(TODAY)).toEqual({ legacyMood: 'calm' });
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ version: 2, moods: { [TODAY]: { legacyMood: 'calm' } } });
    store.getState().toggleMood(TODAY, 'sad');
    expect(store.getState().getMood(TODAY)).toEqual({ legacyMood: 'sad' });
    store.getState().toggleMood(TODAY, 'sad');
    expect(store.getState().getMood(TODAY)).toBeNull();
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ version: 2, moods: {} });
  });

  it('reloads persisted values and safely drops invalid entries', async () => {
    localStorage.setItem(KEY, JSON.stringify({ [TODAY]: 'good', '2026-02-30': 'sad', '2026-09-27': 'unknown' }));
    const store = await freshStore();
    expect(store.getState().moods).toEqual({ [TODAY]: { legacyMood: 'good' } });
    store.getState().setMood('2026-09-29', 'neutral');
    const reloaded = await freshStore();
    expect(reloaded.getState().moods).toEqual({ [TODAY]: { legacyMood: 'good' }, '2026-09-29': { legacyMood: 'neutral' } });
  });

  it('ignores invalid dates and unknown mood IDs without writing', async () => {
    const store = await freshStore();
    store.getState().setMood('2026-02-30', 'calm');
    store.getState().setMood(TODAY, 'alien' as 'calm');
    store.getState().toggleMood('bad-date', 'sad');
    store.getState().toggleMood(TODAY, 'alien' as 'calm');
    expect(store.getState().moods).toEqual({});
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('starts empty when storage is missing or malformed', async () => {
    expect((await freshStore()).getState().moods).toEqual({});
    localStorage.setItem(KEY, '{bad');
    expect((await freshStore()).getState().moods).toEqual({});
  });

  it('does not touch check-in or global todayMood persistence', async () => {
    const checkIn = '{"legacy":"unchanged"}';
    const app = '{"state":{"todayMood":"happy"},"version":3}';
    localStorage.setItem('lunartide-check-in', checkIn);
    localStorage.setItem('lunartide_data', app);
    const store = await freshStore();
    store.getState().toggleMood(TODAY, 'calm');
    store.getState().toggleMood(TODAY, 'calm');
    expect(localStorage.getItem('lunartide-check-in')).toBe(checkIn);
    expect(localStorage.getItem('lunartide_data')).toBe(app);
  });
});

describe('Mood Spectrum v2 persistence contract', () => {
  beforeEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

  it('preserves all six legacy IDs without write-on-read; first mutation writes the complete v2 envelope', async () => {
    const ids = ['calm','good','neutral','sad','angry','overwhelmed'];
    const legacy = Object.fromEntries(ids.map((id,i)=>[`2026-09-${20+i}`,id]));
    const bytes=JSON.stringify(legacy);localStorage.setItem(KEY,bytes);
    const writes=vi.spyOn(localStorage,'setItem');const store=await freshStore();
    expect(writes).not.toHaveBeenCalled();expect(localStorage.getItem(KEY)).toBe(bytes);
    const preserved=Object.fromEntries(Object.entries(legacy).map(([date,id])=>[date,{legacyMood:id}]));
    expect(store.getState().moods).toEqual(preserved);
    store.getState().setValence(TODAY,7);
    const expected={version:2,moods:{...preserved,[TODAY]:{valence:7}}};
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(expected);
    writes.mockClear();const reloaded=await freshStore();
    expect(reloaded.getState().moods).toEqual(expected.moods);expect(writes).not.toHaveBeenCalled();
    expect(reloaded.getState().getMood('2026-09-27')).toBeNull();
  });

  it.each([1,10])('accepts exact valence endpoint %i',async value=>{
    const store=await freshStore();store.getState().setValence(TODAY,value as 1);
    expect(store.getState().getMood(TODAY)).toEqual({valence:value});
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({version:2,moods:{[TODAY]:{valence:value}}});
  });
  it.each([0,11,1.5,NaN,Infinity,-1,'7',null])('rejects invalid valence %s without writes',async value=>{
    const store=await freshStore();store.getState().setValence(TODAY,value as 1);
    expect(store.getState().getMood(TODAY)).toBeNull();expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('explicit numeric choice replaces only that day, preserves history, and clear stays explicit',async()=>{
    localStorage.setItem(KEY,JSON.stringify({'2026-09-27':'calm',[TODAY]:'sad'}));const store=await freshStore();
    store.getState().setValence(TODAY,8);expect(store.getState().getMood(TODAY)).toEqual({valence:8});
    expect(store.getState().getMood('2026-09-27')).toEqual({legacyMood:'calm'});
    store.getState().setValence(TODAY,8);expect(store.getState().getMood(TODAY)).toEqual({valence:8});
    store.getState().clearMood(TODAY);expect(store.getState().getMood(TODAY)).toBeNull();
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({version:2,moods:{'2026-09-27':{legacyMood:'calm'}}});
  });

  it.each([3,1,'2',null])('future/unknown version %s is visible and all writes fail closed',async version=>{
    const bytes=JSON.stringify({version,moods:{[TODAY]:{valence:7}},future:'preserve'});localStorage.setItem(KEY,bytes);
    const store=await freshStore();expect(store.getState().loadStatus).toBe('unsupported');
    store.getState().setMood(TODAY,'good');store.getState().toggleMood(TODAY,'calm');store.getState().setValence(TODAY,7);store.getState().clearMood(TODAY);
    expect(localStorage.getItem(KEY)).toBe(bytes);expect(store.getState().writeStatus).toBe('idle');
  });

  it('strictly decodes mixed v2 records and rejects competing, decimal, and unknown values',async()=>{
    localStorage.setItem(KEY,JSON.stringify({version:2,moods:{
      [TODAY]:{valence:7},'2026-09-27':{legacyMood:'calm'},'2026-09-26':{legacyMood:'sad',valence:2},
      '2026-09-25':{valence:2.5},'2026-09-24':{legacyMood:'alien'},'2026-09-23':'good','2026-02-30':{valence:1},
    }}));const store=await freshStore();expect(store.getState().moods).toEqual({[TODAY]:{valence:7},'2026-09-27':{legacyMood:'calm'}});
  });

  it('protects corrupt payload bytes instead of automatically recovering by overwriting',async()=>{
    for(const bytes of ['{bad',JSON.stringify({version:2,moods:null})]){
      localStorage.setItem(KEY,bytes);const store=await freshStore();expect(store.getState().loadStatus).toBe('corrupt');
      store.getState().setValence(TODAY,7);expect(localStorage.getItem(KEY)).toBe(bytes);
    }
  });

  it('write failure changes memory only; reload reads old bytes; next mutation retries full snapshot',async()=>{
    const bytes=JSON.stringify({'2026-09-27':'calm'});localStorage.setItem(KEY,bytes);const store=await freshStore();
    const writes=vi.spyOn(localStorage,'setItem').mockImplementation(()=>{throw new Error('quota');});
    store.getState().setValence(TODAY,7);expect(store.getState().getMood(TODAY)).toEqual({valence:7});expect(store.getState().writeStatus).toBe('failed');
    expect(localStorage.getItem(KEY)).toBe(bytes);expect((await freshStore()).getState().getMood(TODAY)).toBeNull();
    writes.mockRestore();store.getState().setValence('2026-09-29',10);
    expect(store.getState().writeStatus).toBe('saved');expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({version:2,moods:{'2026-09-27':{legacyMood:'calm'},[TODAY]:{valence:7},'2026-09-29':{valence:10}}});
  });

  it('storage read failure is unavailable and does not risk replacing unread data',async()=>{
    const read=vi.spyOn(localStorage,'getItem').mockImplementation(()=>{throw new Error('unavailable');});
    const store=await freshStore();expect(store.getState().loadStatus).toBe('unavailable');
    const writes=vi.spyOn(localStorage,'setItem');store.getState().setValence(TODAY,7);expect(writes).not.toHaveBeenCalled();read.mockRestore();
  });
});

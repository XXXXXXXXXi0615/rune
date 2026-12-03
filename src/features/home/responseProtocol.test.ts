import { describe, expect, it } from 'vitest';
import { MOOD_TRAVEL, moodSnap, resistMoodPosition } from './responseProtocol';
describe('mood gesture physics',()=>{
  it('preserves in-range positions and applies increasing boundary resistance',()=>{
    expect(resistMoodPosition(80)).toBe(80);
    const a=resistMoodPosition(MOOD_TRAVEL+40)-MOOD_TRAVEL;
    const b=resistMoodPosition(MOOD_TRAVEL+80)-MOOD_TRAVEL;
    expect(a).toBeGreaterThan(0);expect(b-a).toBeLessThan(a);
    expect(resistMoodPosition(-1000)).toBeGreaterThan(-48);
  });
  it('uses release velocity and direction to select the two stable destinations',()=>{
    expect(moodSnap(30,0)).toBe(0);expect(moodSnap(130,0)).toBe(MOOD_TRAVEL);
    expect(moodSnap(30,600)).toBe(MOOD_TRAVEL);expect(moodSnap(130,-600)).toBe(0);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { useCountdownStore } from './useCountdownStore';

const KEY = 'lunartide_countdown_v1';

describe('Countdown persistence v2 anniversary contract', () => {
  beforeEach(() => {
    localStorage.removeItem(KEY);
    useCountdownStore.setState({
      events: [],
      schemaVersion: 2,
      widgetConfig: { size: 'medium', secondaryCount: 1, showBackgroundImage: false, hideElapsed: false },
      _hydrated: true,
    });
  });

  it('serializes and reloads kind and subjects', async () => {
    const id = useCountdownStore.getState().addEvent({
      title: 'Synthetic anniversary',
      targetAt: '2024-02-29',
      timezone: 'Asia/Shanghai',
      direction: 'since',
      recurrence: { type: 'yearly' },
      kind: 'anniversary',
      subjects: [{ role: 'user', identityId: 'profile-synthetic' }, { role: 'agent', identityId: 'agent-synthetic' }],
      includeTargetDay: false,
      showTime: false,
    });
    const persisted = localStorage.getItem(KEY);
    expect(persisted).toContain('profile-synthetic');
    useCountdownStore.setState({ events: [] });
    localStorage.setItem(KEY, persisted!);
    await useCountdownStore.persist.rehydrate();
    expect(useCountdownStore.getState().events.find((event) => event.id === id)).toMatchObject({
      kind: 'anniversary',
      subjects: [{ role: 'user', identityId: 'profile-synthetic' }, { role: 'agent', identityId: 'agent-synthetic' }],
    });
  });

  it('loads a v1 record without additive fields and keeps its id', async () => {
    localStorage.setItem(KEY, JSON.stringify({
      version: 1,
      state: {
        schemaVersion: 1,
        events: [{
          id: 'legacy-v1', title: 'Legacy', targetAt: '2026-12-31', timezone: 'Asia/Shanghai', direction: 'auto',
          recurrence: { type: 'none' }, includeTargetDay: false, showTime: false, pinnedToHome: false, createdAt: 1, updatedAt: 1,
        }],
        widgetConfig: { size: 'medium', secondaryCount: 1, showBackgroundImage: false, hideElapsed: false },
      },
    }));
    await useCountdownStore.persist.rehydrate();
    expect(useCountdownStore.getState()).toMatchObject({ schemaVersion: 2, events: [{ id: 'legacy-v1' }] });
    expect(useCountdownStore.getState().events[0].kind).toBeUndefined();
    expect(useCountdownStore.getState().events[0].subjects).toBeUndefined();
  });

  it('normalizes invalid subjects without inferring replacements', async () => {
    localStorage.setItem(KEY, JSON.stringify({
      version: 2,
      state: {
        events: [{
          id: 'subjects', title: 'Subjects', targetAt: '2026-01-01', timezone: 'Asia/Shanghai', direction: 'auto',
          recurrence: { type: 'yearly' }, kind: 'birthday', subjects: [
            { role: 'user', identityId: ' profile-a ' }, { role: 'user', identityId: 'profile-a' }, { role: 'other', identityId: 'bad' },
          ], includeTargetDay: false, showTime: false, pinnedToHome: false, createdAt: 1, updatedAt: 1,
        }],
        widgetConfig: { size: 'medium', secondaryCount: 1, showBackgroundImage: false, hideElapsed: false },
      },
    }));
    await useCountdownStore.persist.rehydrate();
    expect(useCountdownStore.getState().events[0].subjects).toEqual([{ role: 'user', identityId: 'profile-a' }]);
  });

  it('rejects new impossible dates instead of allowing JavaScript rollover', () => {
    expect(() => useCountdownStore.getState().addEvent({
      title: 'Invalid', targetAt: '2026-02-30', direction: 'auto', recurrence: { type: 'none' }, includeTargetDay: false, showTime: false,
    })).toThrow('Invalid calendar date');
    expect(useCountdownStore.getState().events).toEqual([]);
  });

  it('preserves an invalid legacy date verbatim for invalid projection reporting', async () => {
    localStorage.setItem(KEY, JSON.stringify({
      version: 1,
      state: {
        events: [{
          id: 'invalid-legacy', title: 'Invalid legacy', targetAt: '2026-02-30', timezone: 'Asia/Shanghai', direction: 'auto',
          recurrence: { type: 'none' }, includeTargetDay: false, showTime: false, pinnedToHome: false, createdAt: 1, updatedAt: 1,
        }],
        widgetConfig: { size: 'medium', secondaryCount: 1, showBackgroundImage: false, hideElapsed: false },
      },
    }));
    await useCountdownStore.persist.rehydrate();
    expect(useCountdownStore.getState().events[0].targetAt).toBe('2026-02-30');
  });
});

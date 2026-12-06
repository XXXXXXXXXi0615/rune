import { beforeEach, describe, expect, it } from 'vitest';
import { createDayMasterProfile } from './natalProfile';
import { CELESTIAL_STORE_KEY, DEFAULT_CELESTIAL_PREFERENCES, useNatalProfileStore } from './useNatalProfileStore';

describe('local natal profile persistence', () => {
  beforeEach(() => {
    localStorage.removeItem(CELESTIAL_STORE_KEY);
    useNatalProfileStore.setState({ profiles: {}, preferences: {}, lastReadBulletinKey: {} });
  });

  it('saves, rehydrates and deletes a profile by the canonical profile id', async () => {
    const profile = createDayMasterProfile('profile-fixture', '甲', 'Asia/Hong_Kong');
    useNatalProfileStore.getState().saveProfile(profile);
    const persisted = localStorage.getItem(CELESTIAL_STORE_KEY) ?? '';
    expect(JSON.parse(persisted).state.profiles['profile-fixture'].dayMaster).toBe('甲');

    useNatalProfileStore.setState({ profiles: {} });
    localStorage.setItem(CELESTIAL_STORE_KEY, persisted);
    await useNatalProfileStore.persist.rehydrate();
    expect(useNatalProfileStore.getState().profiles['profile-fixture'].dayMaster).toBe('甲');

    useNatalProfileStore.getState().deleteProfile('profile-fixture');
    expect(useNatalProfileStore.getState().profiles['profile-fixture']).toBeUndefined();
  });

  it('keeps AI extension and all notifications off by default', () => {
    expect(DEFAULT_CELESTIAL_PREFERENCES).toMatchObject({
      dailyBulletinEnabled: false,
      solarTermReminder: false,
      lunarMonthReminder: false,
      aiExtendedInterpretation: false,
    });
  });

  it('uses one stable daily key per profile for in-app read deduplication', () => {
    const store = useNatalProfileStore.getState();
    store.markBulletinRead('profile-fixture', 'profile-fixture:2026-12-05:Asia/Hong_Kong');
    store.markBulletinRead('profile-fixture', 'profile-fixture:2026-12-05:Asia/Hong_Kong');
    expect(useNatalProfileStore.getState().lastReadBulletinKey).toEqual({
      'profile-fixture': 'profile-fixture:2026-12-05:Asia/Hong_Kong',
    });
  });
});

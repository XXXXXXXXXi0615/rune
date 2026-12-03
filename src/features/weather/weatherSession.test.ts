import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getWeatherSession, resetWeatherSessionForTests, selectWeatherLocation, setRainReminderEnabled, subscribeWeatherSession } from './weatherSession';

const taipei = { name: '台北市', latitude: 25.05, longitude: 121.52, timezone: 'Asia/Taipei' };

describe('weatherSession', () => {
  beforeEach(() => resetWeatherSessionForTests());

  it('starts with no city and the reminder enabled; no storage is touched', () => {
    expect(getWeatherSession()).toEqual({ location: null, rainReminderEnabled: true });
  });

  it('stores the selected location and rain preference with notifications', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeWeatherSession(listener);
    selectWeatherLocation(taipei);
    setRainReminderEnabled(false);
    expect(getWeatherSession().location).toMatchObject({ name: '台北市', timezone: 'Asia/Taipei' });
    expect(getWeatherSession().rainReminderEnabled).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    selectWeatherLocation(null);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('resets for tests', () => {
    selectWeatherLocation(taipei);
    expect(getWeatherSession().location!.name).toBe('台北市');
    resetWeatherSessionForTests();
    expect(getWeatherSession().location).toBeNull();
  });
});

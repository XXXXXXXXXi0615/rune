import type { WeatherLocation } from './weatherTypes';

/**
 * Session-local weather preferences for the production Home strip.
 *
 * Deliberately NOT a Store and NOT persisted: no approved weather-preference
 * schema/key exists yet. A route change within the SPA keeps the selection; a
 * reload returns to "choose a city". The in-memory cache lives in
 * `weatherService` and follows the same page-session lifetime.
 */

export interface WeatherSessionState {
  location: WeatherLocation | null;
  rainReminderEnabled: boolean;
}

let state: WeatherSessionState = { location: null, rainReminderEnabled: true };
const listeners = new Set<() => void>();

function publish(next: WeatherSessionState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export function getWeatherSession(): WeatherSessionState {
  return state;
}

export function subscribeWeatherSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function selectWeatherLocation(location: WeatherLocation | null): void {
  publish({ ...state, location: location ? { ...location } : null });
}

export function setRainReminderEnabled(enabled: boolean): void {
  publish({ ...state, rainReminderEnabled: enabled });
}

/** Test helper only. */
export function resetWeatherSessionForTests(): void {
  state = { location: null, rainReminderEnabled: true };
  listeners.clear();
}

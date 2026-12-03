import { describe, expect, it } from 'vitest';
import { deriveRainAlert, nextHours, RAIN_SOON_PROBABILITY } from './rainRules';
import type { CurrentWeather, HourlyPoint } from './weatherTypes';

const current = (overrides: Partial<CurrentWeather> = {}): CurrentWeather => ({
  time: '2026-11-29T10:30',
  temperature: 24,
  apparentTemperature: 25,
  humidity: 70,
  precipitation: 0,
  windSpeed: 8,
  code: 2,
  isDay: true,
  ...overrides,
});

const point = (hour: number, probability: number, precipitation = 0): HourlyPoint => ({
  time: `2026-11-29T${String(hour).padStart(2, '0')}:00`,
  temperature: 24,
  precipitation,
  precipitationProbability: probability,
  code: 2,
});

describe('rain reminder rule', () => {
  it('reports rain now above the threshold', () => {
    expect(deriveRainAlert(current({ precipitation: 0.1 }), [point(11, 0)]).kind).toBe('now');
    expect(deriveRainAlert(current({ precipitation: 0.09 }), [point(11, 0)]).kind).toBe('none');
  });

  it('reports rain soon at the six-hour probability boundary', () => {
    const hourly = [point(10, 20), point(11, 40), point(12, 60), point(13, 10), point(14, 0), point(15, 0), point(16, 90)];
    const alert = deriveRainAlert(current(), hourly);
    expect(alert.kind).toBe('soon');
    expect(alert.peakProbability).toBe(RAIN_SOON_PROBABILITY);
    expect(alert.at).toBe('2026-11-29T12:00');
    expect(alert.detail).toContain('12:00');
  });

  it('only looks at the next six hours from the current hour', () => {
    const hourly = [point(9, 90), point(10, 10), point(11, 10), point(12, 10), point(13, 10), point(14, 10), point(15, 10), point(16, 90)];
    expect(deriveRainAlert(current(), hourly).kind).toBe('none');
    expect(nextHours(hourly, current().time).map((item) => item.time.slice(11, 13))).toEqual(['10', '11', '12', '13', '14', '15']);
  });

  it('returns no alert for low probabilities or an empty window', () => {
    expect(deriveRainAlert(current(), [point(10, 59)]).kind).toBe('none');
    expect(deriveRainAlert(current(), []).kind).toBe('none');
  });
});

import type { CurrentWeather, HourlyPoint } from './weatherTypes';

/**
 * Local-only rain reminder rule for the W1 prototype.
 *
 * - 現在有雨: current precipitation ≥ 0.1 mm.
 * - 6 小時內可能下雨: max precipitation probability in the next six hourly
 *   points ≥ 60%.
 * - otherwise none.
 *
 * No server, push, notification permission or MCP.
 */

export const RAIN_NOW_MM = 0.1;
export const RAIN_SOON_PROBABILITY = 60;
export const RAIN_LOOKAHEAD_HOURS = 6;

export interface RainAlert {
  kind: 'none' | 'now' | 'soon';
  title: string;
  detail: string;
  peakProbability?: number;
  at?: string;
}

export function nextHours(hourly: HourlyPoint[], currentTime: string, count = RAIN_LOOKAHEAD_HOURS): HourlyPoint[] {
  const currentHour = currentTime.slice(0, 13);
  const index = hourly.findIndex((point) => point.time.slice(0, 13) === currentHour);
  return hourly.slice(index >= 0 ? index : 0, (index >= 0 ? index : 0) + count);
}

export function deriveRainAlert(current: CurrentWeather, hourly: HourlyPoint[]): RainAlert {
  if (current.precipitation >= RAIN_NOW_MM) {
    return {
      kind: 'now',
      title: '現在有雨',
      detail: `目前降雨 ${current.precipitation.toFixed(1)} mm，外出記得帶傘。`,
    };
  }
  const window = nextHours(hourly, current.time);
  if (window.length === 0) {
    return { kind: 'none', title: '', detail: '' };
  }
  const peak = window.reduce((best, point) => (
    point.precipitationProbability > best.precipitationProbability ? point : best
  ), window[0]!);
  if (peak.precipitationProbability >= RAIN_SOON_PROBABILITY) {
    return {
      kind: 'soon',
      title: '6 小時內可能下雨',
      detail: `${peak.time.slice(11, 16)} 前後降雨機率 ${peak.precipitationProbability}%，可以先放把傘在門邊。`,
      peakProbability: peak.precipitationProbability,
      at: peak.time,
    };
  }
  return { kind: 'none', title: '', detail: '' };
}

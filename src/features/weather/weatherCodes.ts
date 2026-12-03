/** WMO weather-code labels and icon keys for the isolated weather prototype. */

export type WeatherIconKey = 'sun' | 'moon' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

export function weatherIconKey(code: number, isDay = true): WeatherIconKey {
  if (code === 0) return isDay ? 'sun' : 'moon';
  if (code === 1 || code === 2) return isDay ? 'partly' : 'moon';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloud';
}

export function weatherLabel(code: number): string {
  if (code === 0) return '晴';
  if (code === 1) return '多雲時晴';
  if (code === 2) return '多雲';
  if (code === 3) return '陰';
  if (code === 45 || code === 48) return '有霧';
  if (code >= 51 && code <= 57) return '毛毛雨';
  if (code === 61 || code === 63 || code === 65) return '雨';
  if (code === 66 || code === 67) return '凍雨';
  if (code >= 71 && code <= 77) return '雪';
  if (code === 80 || code === 81 || code === 82) return '陣雨';
  if (code === 85 || code === 86) return '陣雪';
  if (code >= 95) return '雷雨';
  return '未知';
}

export function formatHour(iso: string): string {
  return iso.length >= 16 ? iso.slice(11, 16) : iso;
}

export function formatWeekday(isoDate: string, locale = 'zh-TW'): string {
  const date = new Date(`${isoDate}T12:00:00`);
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date);
}

export function formatDateLabel(isoDate: string): string {
  return isoDate.slice(5).replace('-', '/');
}

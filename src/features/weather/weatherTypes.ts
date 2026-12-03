/** Isolated W1 Home Weather prototype types. No production store or route. */

export interface WeatherLocation {
  id?: number;
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface CurrentWeather {
  time: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  precipitation: number;
  windSpeed: number;
  code: number;
  isDay: boolean;
}

export interface HourlyPoint {
  time: string;
  temperature: number;
  precipitation: number;
  precipitationProbability: number;
  code: number;
}

export interface DailyPoint {
  date: string;
  code: number;
  min: number;
  max: number;
  precipitationProbability: number;
  sunrise: string;
  sunset: string;
}

export type WeatherSource = 'network' | 'cache' | 'fixture';
export type WeatherErrorCode = 'offline' | 'timeout' | 'network' | 'http' | 'schema';

export interface WeatherMeta {
  requestUrl?: string;
  httpStatus?: number;
  durationMs?: number;
  cacheHit: boolean;
}

export interface WeatherSnapshot {
  location: WeatherLocation;
  timezone: string;
  utcOffsetSeconds: number;
  fetchedAt: number;
  current: CurrentWeather;
  hourly: HourlyPoint[];
  daily: DailyPoint[];
  source: WeatherSource;
  stale: boolean;
  staleReason?: WeatherErrorCode;
  meta: WeatherMeta;
}

export class WeatherServiceError extends Error {
  readonly code: WeatherErrorCode;
  readonly status?: number;

  constructor(code: WeatherErrorCode, message?: string, status?: number) {
    super(message ?? code);
    this.name = 'WeatherServiceError';
    this.code = code;
    this.status = status;
  }
}

export const WEATHER_UI_ERROR: Record<WeatherErrorCode, string> = {
  offline: '目前離線，沒有可用的快取資料。',
  timeout: '天氣服務回應逾時。',
  network: '無法連線到天氣服務。',
  http: '天氣服務回傳錯誤。',
  schema: '天氣資料格式無法辨識。',
};

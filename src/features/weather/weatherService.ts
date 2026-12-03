import {
  WeatherServiceError,
  type CurrentWeather,
  type DailyPoint,
  type HourlyPoint,
  type WeatherErrorCode,
  type WeatherLocation,
  type WeatherSnapshot,
} from './weatherTypes';

/**
 * Single weather service for the W1 prototype.
 *
 * - Open-Meteo geocoding + forecast (no key).
 * - 10-minute in-memory cache keyed by rounded coordinates.
 * - In-flight request deduplication.
 * - 12-second timeout and offline/stale fallback.
 * - No production store, no storage key, no MCP/Gateway/Cloudflare.
 */

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const CACHE_TTL_MS = 10 * 60 * 1000;
const CITY_CACHE_TTL_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 12_000;

export const DEFAULT_LOCATION: WeatherLocation = {
  name: '台北',
  admin1: '臺北市',
  country: '台灣',
  latitude: 25.033,
  longitude: 121.5654,
  timezone: 'Asia/Taipei',
};

interface CacheEntry {
  at: number;
  snapshot: WeatherSnapshot;
}

interface CityCacheEntry {
  at: number;
  cities: WeatherLocation[];
}

export interface WeatherServiceOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  cacheTtlMs?: number;
  cityCacheTtlMs?: number;
  timeoutMs?: number;
}

const numberOr = (value: unknown, fallback = 0): number => (
  typeof value === 'number' && Number.isFinite(value) ? value : fallback
);

const textOr = (value: unknown, fallback = ''): string => (
  typeof value === 'string' ? value : fallback
);

function abortError(): Error {
  return typeof DOMException !== 'undefined'
    ? new DOMException('Aborted', 'AbortError')
    : Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

export class WeatherService {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly cacheTtlMs: number;
  private readonly cityCacheTtlMs: number;
  private readonly timeoutMs: number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<WeatherSnapshot>>();
  private readonly cityCache = new Map<string, CityCacheEntry>();
  private readonly cityInflight = new Map<string, Promise<WeatherLocation[]>>();

  constructor(options: WeatherServiceOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.now = options.now ?? (() => Date.now());
    this.cacheTtlMs = options.cacheTtlMs ?? CACHE_TTL_MS;
    this.cityCacheTtlMs = options.cityCacheTtlMs ?? CITY_CACHE_TTL_MS;
    this.timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
  }

  private async requestJson(url: string, signal?: AbortSignal): Promise<{ json: unknown; status: number; durationMs: number }> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    const forwardAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        throw abortError();
      }
      signal.addEventListener('abort', forwardAbort, { once: true });
    }
    const startedAt = this.now();
    try {
      const response = await this.fetchImpl(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      const durationMs = this.now() - startedAt;
      if (!response.ok) {
        throw new WeatherServiceError('http', `HTTP ${response.status}`, response.status);
      }
      const json = await response.json();
      return { json, status: response.status, durationMs };
    } catch (error) {
      if (error instanceof WeatherServiceError) throw error;
      if (timedOut) throw new WeatherServiceError('timeout', 'Weather request timed out');
      if (signal?.aborted) throw abortError();
      throw new WeatherServiceError('network', error instanceof Error ? error.message : 'Network error');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forwardAbort);
    }
  }

  async searchCities(query: string, signal?: AbortSignal): Promise<WeatherLocation[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const key = q.toLocaleLowerCase();
    const cached = this.cityCache.get(key);
    if (cached && this.now() - cached.at < this.cityCacheTtlMs) return cached.cities;
    const existing = this.cityInflight.get(key);
    if (existing) return existing;

    const url = `${GEOCODING_URL}?name=${encodeURIComponent(q)}&count=8&language=zh&format=json`;
    const task = (async () => {
      try {
        const { json } = await this.requestJson(url, signal);
        const results = (json as { results?: unknown })?.results;
        if (results != null && !Array.isArray(results)) throw new WeatherServiceError('schema');
        const cities = (Array.isArray(results) ? results : []).map((raw): WeatherLocation => {
          const item = raw as Record<string, unknown>;
          return {
            id: typeof item.id === 'number' ? item.id : undefined,
            name: textOr(item.name, '未知地點'),
            admin1: textOr(item.admin1) || undefined,
            country: textOr(item.country) || undefined,
            latitude: numberOr(item.latitude),
            longitude: numberOr(item.longitude),
            timezone: textOr(item.timezone) || undefined,
          };
        }).filter((city) => city.latitude !== 0 || city.longitude !== 0);
        this.cityCache.set(key, { at: this.now(), cities });
        return cities;
      } finally {
        this.cityInflight.delete(key);
      }
    })();
    this.cityInflight.set(key, task);
    return task;
  }

  private cloneWith(source: WeatherSnapshot, patch: Partial<WeatherSnapshot>): WeatherSnapshot {
    return {
      ...source,
      ...patch,
      meta: { ...source.meta, ...(patch.meta ?? {}) },
    };
  }

  async load(
    location: WeatherLocation,
    options: { force?: boolean; signal?: AbortSignal; online?: boolean } = {},
  ): Promise<WeatherSnapshot> {
    const key = `${location.latitude.toFixed(4)},${location.longitude.toFixed(4)}`;
    const cached = this.cache.get(key);
    const online = options.online ?? true;

    if (!online) {
      if (!cached) throw new WeatherServiceError('offline');
      return this.cloneWith(cached.snapshot, {
        source: 'cache',
        stale: true,
        staleReason: 'offline',
        meta: { cacheHit: true },
      });
    }

    if (!options.force && cached && this.now() - cached.at < this.cacheTtlMs) {
      return this.cloneWith(cached.snapshot, {
        source: 'cache',
        stale: false,
        staleReason: undefined,
        meta: { cacheHit: true },
      });
    }

    const existing = this.inflight.get(key);
    if (existing) return existing;

    const url = new URL(FORECAST_URL);
    url.searchParams.set('latitude', String(location.latitude));
    url.searchParams.set('longitude', String(location.longitude));
    url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m');
    url.searchParams.set('hourly', 'temperature_2m,precipitation_probability,precipitation,weather_code');
    url.searchParams.set('daily', 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset');
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('forecast_days', '7');
    const requestUrl = url.toString();

    const task = (async (): Promise<WeatherSnapshot> => {
      try {
        const { json, status, durationMs } = await this.requestJson(requestUrl, options.signal);
        const snapshot = this.parseSnapshot(location, json, requestUrl, status, durationMs);
        this.cache.set(key, { at: this.now(), snapshot });
        return snapshot;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') throw error;
        const code: WeatherErrorCode = error instanceof WeatherServiceError ? error.code : 'network';
        if (cached) {
          return this.cloneWith(cached.snapshot, {
            source: 'cache',
            stale: true,
            staleReason: code,
            meta: { cacheHit: true },
          });
        }
        throw error;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, task);
    return task;
  }

  private parseSnapshot(
    location: WeatherLocation,
    raw: unknown,
    requestUrl: string,
    httpStatus: number,
    durationMs: number,
  ): WeatherSnapshot {
    const json = raw as {
      timezone?: unknown;
      utc_offset_seconds?: unknown;
      current?: Record<string, unknown>;
      hourly?: Record<string, unknown>;
      daily?: Record<string, unknown>;
    };
    const currentRaw = json?.current;
    const hourlyRaw = json?.hourly;
    const dailyRaw = json?.daily;
    if (!currentRaw || !hourlyRaw || !dailyRaw
      || !Array.isArray(hourlyRaw.time) || !Array.isArray(dailyRaw.time)) {
      throw new WeatherServiceError('schema');
    }

    const timezone = textOr(json.timezone, location.timezone ?? 'UTC');
    const utcOffsetSeconds = numberOr(json.utc_offset_seconds);
    const current: CurrentWeather = {
      time: textOr(currentRaw.time),
      temperature: numberOr(currentRaw.temperature_2m),
      apparentTemperature: numberOr(currentRaw.apparent_temperature, numberOr(currentRaw.temperature_2m)),
      humidity: numberOr(currentRaw.relative_humidity_2m),
      precipitation: numberOr(currentRaw.precipitation),
      windSpeed: numberOr(currentRaw.wind_speed_10m),
      code: numberOr(currentRaw.weather_code),
      isDay: numberOr(currentRaw.is_day, 1) === 1,
    };

    const hourlyTimes = hourlyRaw.time as unknown[];
    const hourlyTemp = (hourlyRaw.temperature_2m as unknown[]) ?? [];
    const hourlyProb = (hourlyRaw.precipitation_probability as unknown[]) ?? [];
    const hourlyPrecip = (hourlyRaw.precipitation as unknown[]) ?? [];
    const hourlyCode = (hourlyRaw.weather_code as unknown[]) ?? [];
    const allHourly: HourlyPoint[] = hourlyTimes.map((time, index) => ({
      time: textOr(time),
      temperature: numberOr(hourlyTemp[index]),
      precipitationProbability: numberOr(hourlyProb[index]),
      precipitation: numberOr(hourlyPrecip[index]),
      code: numberOr(hourlyCode[index]),
    }));
    const currentHour = current.time.slice(0, 13);
    const startIndex = Math.max(0, allHourly.findIndex((point) => point.time.slice(0, 13) === currentHour));

    const dailyTimes = dailyRaw.time as unknown[];
    const dailyCode = (dailyRaw.weather_code as unknown[]) ?? [];
    const dailyMax = (dailyRaw.temperature_2m_max as unknown[]) ?? [];
    const dailyMin = (dailyRaw.temperature_2m_min as unknown[]) ?? [];
    const dailyProb = (dailyRaw.precipitation_probability_max as unknown[]) ?? [];
    const dailySunrise = (dailyRaw.sunrise as unknown[]) ?? [];
    const dailySunset = (dailyRaw.sunset as unknown[]) ?? [];
    const daily: DailyPoint[] = dailyTimes.slice(0, 7).map((date, index) => ({
      date: textOr(date),
      code: numberOr(dailyCode[index]),
      min: numberOr(dailyMin[index]),
      max: numberOr(dailyMax[index]),
      precipitationProbability: numberOr(dailyProb[index]),
      sunrise: textOr(dailySunrise[index]),
      sunset: textOr(dailySunset[index]),
    }));

    return {
      location: { ...location, timezone },
      timezone,
      utcOffsetSeconds,
      fetchedAt: this.now(),
      current,
      hourly: allHourly.slice(startIndex, startIndex + 48),
      daily,
      source: 'network',
      stale: false,
      meta: { requestUrl, httpStatus, durationMs, cacheHit: false },
    };
  }

  /** Test helper: drop in-memory caches. */
  clearCache(): void {
    this.cache.clear();
    this.cityCache.clear();
    this.inflight.clear();
    this.cityInflight.clear();
  }
}

export const weatherService = new WeatherService();

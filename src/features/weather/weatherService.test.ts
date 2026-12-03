import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOCATION, WeatherService } from './weatherService';
import { WeatherServiceError } from './weatherTypes';

const FORECAST_PAYLOAD = {
  timezone: 'Asia/Taipei',
  utc_offset_seconds: 28800,
  current: {
    time: '2026-11-29T10:30',
    temperature_2m: 24.2,
    relative_humidity_2m: 72,
    apparent_temperature: 25.1,
    is_day: 1,
    precipitation: 0.2,
    weather_code: 61,
    wind_speed_10m: 9.4,
  },
  hourly: {
    time: ['2026-11-29T09:00', '2026-11-29T10:00', '2026-11-29T11:00'],
    temperature_2m: [23, 24, 25],
    precipitation_probability: [30, 55, 70],
    precipitation: [0, 0.2, 1.1],
    weather_code: [2, 61, 61],
  },
  daily: {
    time: ['2026-11-29', '2026-11-30'],
    weather_code: [61, 2],
    temperature_2m_max: [26, 27],
    temperature_2m_min: [19, 20],
    precipitation_probability_max: [80, 30],
    sunrise: ['2026-11-29T06:15', '2026-11-30T06:16'],
    sunset: ['2026-11-29T17:02', '2026-11-30T17:02'],
  },
};

const GEOCODING_PAYLOAD = {
  results: [
    {
      id: 1668341,
      name: '台北',
      latitude: 25.033,
      longitude: 121.5654,
      country: '台灣',
      admin1: '臺北市',
      timezone: 'Asia/Taipei',
    },
  ],
};

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response;
}

function serviceWith(fetchImpl: typeof fetch, timeoutMs?: number) {
  return new WeatherService({ fetchImpl, now: () => 1_800_000_000_000, timeoutMs });
}

describe('WeatherService', () => {
  it('maps Open-Meteo geocoding results', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toContain('geocoding-api.open-meteo.com');
      return jsonResponse(GEOCODING_PAYLOAD);
    }) as unknown as typeof fetch;
    const cities = await serviceWith(fetchImpl).searchCities('台北');
    expect(cities).toHaveLength(1);
    expect(cities[0]).toMatchObject({ name: '台北', latitude: 25.033, timezone: 'Asia/Taipei' });
  });

  it('deduplicates concurrent searches', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      await Promise.resolve();
      return jsonResponse(GEOCODING_PAYLOAD);
    }) as unknown as typeof fetch;
    const service = serviceWith(fetchImpl);
    const [a, b] = await Promise.all([service.searchCities('台北'), service.searchCities('台北')]);
    expect(calls).toBe(1);
    expect(a).toEqual(b);
  });

  it('parses current/hourly/daily and starts hourly at the current hour', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(FORECAST_PAYLOAD)) as unknown as typeof fetch;
    const snapshot = await serviceWith(fetchImpl).load(DEFAULT_LOCATION);
    expect(snapshot.current).toMatchObject({ temperature: 24.2, humidity: 72, code: 61, isDay: true });
    expect(snapshot.hourly).toHaveLength(2);
    expect(snapshot.hourly[0]!.time).toBe('2026-11-29T10:00');
    expect(snapshot.hourly[0]!.precipitationProbability).toBe(55);
    expect(snapshot.daily).toHaveLength(2);
    expect(snapshot.timezone).toBe('Asia/Taipei');
    expect(snapshot.source).toBe('network');
    expect(snapshot.stale).toBe(false);
    expect(snapshot.meta.requestUrl).toContain('api.open-meteo.com');
  });

  it('deduplicates concurrent forecast loads and caches the result', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      await Promise.resolve();
      return jsonResponse(FORECAST_PAYLOAD);
    }) as unknown as typeof fetch;
    const service = serviceWith(fetchImpl);
    const [a, b] = await Promise.all([service.load(DEFAULT_LOCATION, { force: true }), service.load(DEFAULT_LOCATION, { force: true })]);
    expect(calls).toBe(1);
    expect(a).toEqual(b);
    const cached = await service.load(DEFAULT_LOCATION);
    expect(calls).toBe(1);
    expect(cached.source).toBe('cache');
    expect(cached.meta.cacheHit).toBe(true);
  });

  it('falls back to a stale cache when the network fails', async () => {
    let fail = false;
    const fetchImpl = (async () => {
      if (fail) throw new Error('offline');
      return jsonResponse(FORECAST_PAYLOAD);
    }) as unknown as typeof fetch;
    const service = serviceWith(fetchImpl);
    await service.load(DEFAULT_LOCATION);
    fail = true;
    const stale = await service.load(DEFAULT_LOCATION, { force: true });
    expect(stale.stale).toBe(true);
    expect(stale.staleReason).toBe('network');
    expect(stale.source).toBe('cache');
  });

  it('throws offline when there is no cache', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const service = serviceWith(fetchImpl);
    await expect(service.load(DEFAULT_LOCATION, { online: false })).rejects.toMatchObject({ code: 'offline' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reports HTTP and schema failures', async () => {
    const http = serviceWith((async () => jsonResponse({}, 503)) as unknown as typeof fetch);
    await expect(http.load(DEFAULT_LOCATION)).rejects.toMatchObject({ code: 'http', status: 503 });
    const schema = serviceWith((async () => jsonResponse({ current: {} })) as unknown as typeof fetch);
    await expect(schema.load(DEFAULT_LOCATION)).rejects.toMatchObject({ code: 'schema' });
  });

  it('times out a hanging request', async () => {
    const hanging = ((_input: RequestInfo | URL, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })) as unknown as typeof fetch;
    const service = serviceWith(hanging, 15);
    await expect(service.load(DEFAULT_LOCATION)).rejects.toBeInstanceOf(WeatherServiceError);
    await expect(service.load(DEFAULT_LOCATION)).rejects.toMatchObject({ code: 'timeout' });
  });
});

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * W1 real Open-Meteo API proof.
 * Writes request URLs, HTTP status, latency, payload SHA-256 and the parsed
 * fields the prototype depends on. No API key is used.
 */

const OUT = path.resolve('docs/reports/evidence/rune-home-weather-w1');
mkdirSync(OUT, { recursive: true });

const GEO = 'https://geocoding-api.open-meteo.com/v1/search?name=%E5%8F%B0%E5%8C%97%E5%B8%82&count=5&language=zh&format=json';
const forecastUrl = (lat, lon) => {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lon));
  url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m');
  url.searchParams.set('hourly', 'temperature_2m,precipitation_probability,precipitation,weather_code');
  url.searchParams.set('daily', 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset');
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '7');
  return url.toString();
};

async function call(url) {
  const started = performance.now();
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  const text = await response.text();
  const durationMs = Math.round(performance.now() - started);
  const sha256 = createHash('sha256').update(text).digest('hex');
  return {
    url,
    status: response.status,
    ok: response.ok,
    durationMs,
    sha256,
    bytes: Buffer.byteLength(text),
    json: JSON.parse(text),
  };
}

function rainRule(current, hourly) {
  if (current.precipitation >= 0.1) return { kind: 'now', detail: `目前降雨 ${current.precipitation} mm` };
  const currentHour = String(current.time).slice(0, 13);
  const index = hourly.time.findIndex((time) => time.slice(0, 13) === currentHour);
  const points = hourly.time.slice(index, index + 6).map((time, offset) => ({
    time,
    probability: hourly.precipitation_probability[index + offset],
  }));
  const peak = points.reduce((best, point) => (point.probability > best.probability ? point : best), points[0] ?? { time: null, probability: 0 });
  return peak.probability >= 60
    ? { kind: 'soon', at: peak.time, probability: peak.probability, detail: `${peak.time?.slice(11, 16)} 前後降雨機率 ${peak.probability}%` }
    : { kind: 'none' };
}

const geocoding = await call(GEO);
const taipei = geocoding.json.results?.[0];
if (!taipei) throw new Error('geocoding returned no Taipei result');

const [taipeiForecast, tokyoForecast] = await Promise.all([
  call(forecastUrl(taipei.latitude, taipei.longitude)),
  call(forecastUrl(35.6895, 139.6917)),
]);

const summarize = (forecast) => ({
  timezone: forecast.json.timezone,
  utcOffsetSeconds: forecast.json.utc_offset_seconds,
  current: {
    time: forecast.json.current.time,
    temperature: forecast.json.current.temperature_2m,
    apparentTemperature: forecast.json.current.apparent_temperature,
    humidity: forecast.json.current.relative_humidity_2m,
    precipitation: forecast.json.current.precipitation,
    weatherCode: forecast.json.current.weather_code,
    windSpeed: forecast.json.current.wind_speed_10m,
    isDay: forecast.json.current.is_day === 1,
  },
  hourlyPoints: forecast.json.hourly.time.length,
  dailyPoints: forecast.json.daily.time.length,
  days: forecast.json.daily.time,
  rainRule: rainRule(forecast.json.current, forecast.json.hourly),
});

const proof = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  provider: 'Open-Meteo',
  licence: 'CC BY 4.0 (Open-Meteo forecast; geocoding attribution required)',
  apiKeyUsed: false,
  geocoding: {
    url: GEO,
    status: geocoding.status,
    durationMs: geocoding.durationMs,
    sha256: geocoding.sha256,
    result: {
      name: taipei.name,
      admin1: taipei.admin1,
      country: taipei.country,
      latitude: taipei.latitude,
      longitude: taipei.longitude,
      timezone: taipei.timezone,
    },
  },
  forecastTaipei: {
    status: taipeiForecast.status,
    durationMs: taipeiForecast.durationMs,
    sha256: taipeiForecast.sha256,
    bytes: taipeiForecast.bytes,
    ...summarize(taipeiForecast),
  },
  forecastTokyo: {
    status: tokyoForecast.status,
    durationMs: tokyoForecast.durationMs,
    sha256: tokyoForecast.sha256,
    bytes: tokyoForecast.bytes,
    ...summarize(tokyoForecast),
  },
};

writeFileSync(path.join(OUT, 'api-proof.json'), JSON.stringify(proof, null, 2) + '\n');
console.log(JSON.stringify({
  ok: geocoding.ok && taipeiForecast.ok && tokyoForecast.ok,
  taipei: summarize(taipeiForecast),
  tokyo: summarize(tokyoForecast),
  file: path.join(OUT, 'api-proof.json'),
}, null, 2));

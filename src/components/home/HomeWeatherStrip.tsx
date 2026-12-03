import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { RuneSheet } from '@/components/ui/rune';
import { WeatherIcon } from '@/features/weather/WeatherIcon';
import { weatherLabel, weatherIconKey, formatHour, formatWeekday } from '@/features/weather/weatherCodes';
import { deriveRainAlert, nextHours } from '@/features/weather/rainRules';
import { weatherService } from '@/features/weather/weatherService';
import { getWeatherSession, selectWeatherLocation, setRainReminderEnabled, subscribeWeatherSession } from '@/features/weather/weatherSession';
import { WEATHER_UI_ERROR, type WeatherErrorCode, type WeatherLocation, type WeatherSnapshot } from '@/features/weather/weatherTypes';
import './HomeWeatherStrip.css';

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';
type SearchStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'error';

function clockLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function localTimeFor(timezone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timezone }).format(now);
  } catch {
    return '—';
  }
}

function placeLabel(location: WeatherLocation): string {
  const admin = location.admin1?.trim();
  const keepAdmin = admin && !/ or /i.test(admin) && !admin.startsWith(location.name) ? admin : null;
  return [location.name, keepAdmin, location.country].filter(Boolean).join(' · ');
}

export function HomeWeatherStrip() {
  const session = useSyncExternalStore(subscribeWeatherSession, getWeatherSession, getWeatherSession);
  const location = session.location;
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<LoadStatus>(location ? 'loading' : 'idle');
  const [refreshing, setRefreshing] = useState(false);
  const [snapshot, setSnapshot] = useState<WeatherSnapshot | null>(null);
  const [error, setError] = useState<WeatherErrorCode | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WeatherLocation[]>([]);
  const [searchStatus, setSearchStatus] = useState<SearchStatus>('idle');
  const [now, setNow] = useState(() => new Date());

  const requestId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(tick);
  }, []);

  const load = useCallback((force = false, reset = false) => {
    if (!location) {
      setStatus('idle');
      setSnapshot(null);
      setError(null);
      return;
    }
    const id = ++requestId.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    if (reset) { setSnapshot(null); setStatus('loading'); setRefreshing(false); }
    else if (snapshot) setRefreshing(true);
    else setStatus('loading');
    setError(null);
    weatherService.load(location, { force, online: navigator.onLine, signal: controller.signal })
      .then((next) => {
        if (id !== requestId.current) return;
        setSnapshot(next);
        setStatus('ready');
        setRefreshing(false);
      })
      .catch((cause: { name?: string; code?: WeatherErrorCode }) => {
        if (controller.signal.aborted || cause?.name === 'AbortError') return;
        if (id !== requestId.current) return;
        setError(cause?.code ?? 'network');
        setStatus(reset || !snapshot ? 'error' : 'ready');
        setRefreshing(false);
      });
  }, [location, snapshot]);

  useEffect(() => {
    // Defer one tick so the effect never sets state synchronously.
    const handle = window.setTimeout(() => {
      if (!location) {
        setStatus('idle');
        setSnapshot(null);
        setError(null);
        return;
      }
      load(false, true);
    }, 0);
    return () => {
      window.clearTimeout(handle);
      abortRef.current?.abort();
    };
    // `load` intentionally excluded: it changes with the snapshot and would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);

  useEffect(() => {
    const onOnline = () => load(true);
    const onOffline = () => load(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [load]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !location) return;
      if (!snapshot || Date.now() - snapshot.fetchedAt >= 10 * 60 * 1000) load(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load, location, snapshot]);

  useEffect(() => {
    const q = query.trim();
    const controller = new AbortController();
    const handle = window.setTimeout(async () => {
      if (!open || q.length < 2) {
        setResults([]);
        setSearchStatus('idle');
        return;
      }
      setSearchStatus('loading');
      try {
        let cities = await weatherService.searchCities(q, controller.signal);
        if (!cities.length && /[\u4e00-\u9fff]/.test(q) && !q.endsWith('市')) {
          cities = await weatherService.searchCities(`${q}市`, controller.signal);
        }
        if (controller.signal.aborted) return;
        setResults(cities);
        setSearchStatus(cities.length ? 'ready' : 'empty');
      } catch {
        if (controller.signal.aborted) return;
        setSearchStatus('error');
      }
    }, q.length < 2 ? 0 : 300);
    return () => {
      window.clearTimeout(handle);
      controller.abort();
    };
  }, [open, query]);

  const chooseCity = (city: WeatherLocation) => {
    selectWeatherLocation(city);
    setQuery('');
    setResults([]);
    setSearchStatus('idle');
  };

  const alert = (!snapshot || snapshot.stale || !session.rainReminderEnabled)
    ? { kind: 'none' as const, title: '', detail: '' }
    : deriveRainAlert(snapshot.current, snapshot.hourly);

  const rainPoints = snapshot ? nextHours(snapshot.hourly, snapshot.current.time, 6) : [];
  const rainWindow = rainPoints.length ? Math.max(...rainPoints.map((point) => point.precipitationProbability)) : null;

  const cityName = snapshot?.location.name ?? location?.name ?? '';
  const updated = snapshot ? clockLabel(snapshot.fetchedAt) : null;
  const alertText = alert.kind === 'now' ? '現在有雨' : alert.kind === 'soon' ? '可能下雨' : '';

  return (
    <div className="home-weather-strip" data-testid="home-weather-strip" data-pet-safe-region="interactive"
      data-weather-state={snapshot ? (snapshot.stale ? 'stale' : 'ready') : status}
      data-weather-stale={snapshot?.stale ? 'true' : 'false'}
      data-weather-source={snapshot?.source ?? ''}
      data-weather-request-url={snapshot?.meta.requestUrl ?? ''}
      data-weather-fetch-ms={snapshot?.meta.durationMs ?? ''}
      data-weather-timezone={snapshot?.timezone ?? ''}>
      {!location ? (
        <button type="button" className="hws-compact hws-compact--empty" data-testid="home-weather-empty"
          aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          <WeatherIcon icon="partly" size={22} />
          <span className="hws-compact__copy"><strong>選擇城市以查看天氣</strong><small>手動搜尋城市 · 未啟用定位</small></span>
          <span className="hws-chevron" aria-hidden="true">›</span>
        </button>
      ) : status === 'loading' && !snapshot ? (
        <div className="hws-compact hws-compact--loading" aria-busy="true"><span className="hws-skeleton" /><span className="hws-skeleton hws-skeleton--short" /></div>
      ) : status === 'error' && !snapshot ? (
        <button type="button" className="hws-compact hws-compact--error" data-testid="home-weather-error"
          aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          <WeatherIcon icon="cloud" size={22} />
          <span className="hws-compact__copy"><strong>天氣暫時不可用</strong><small>{error ? WEATHER_UI_ERROR[error] : '點此查看'}</small></span>
          <span className="hws-chevron" aria-hidden="true">›</span>
        </button>
      ) : snapshot ? (
        <button type="button" className="hws-compact" data-testid="home-weather-compact"
          aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
          aria-label={`${cityName} ${weatherLabel(snapshot.current.code)} ${Math.round(snapshot.current.temperature)} 度，展開天氣`}>
          <WeatherIcon icon={weatherIconKey(snapshot.current.code, snapshot.current.isDay)} size={24} />
          <span className="hws-compact__temp">{Math.round(snapshot.current.temperature)}°</span>
          <span className="hws-compact__copy">
            <strong>{weatherLabel(snapshot.current.code)} <i>· {cityName}</i></strong>
            <small>
              {snapshot.stale ? `資料可能過期 · ${updated}` : `${updated} · 雨 ${rainWindow ?? 0}%`}
              {alertText && ` · ${alertText}`}
            </small>
          </span>
          {snapshot.stale && <span className="hws-badge">過期</span>}
          {!snapshot.stale && alert.kind !== 'none' && <span className="hws-rain-dot" aria-hidden="true" />}
          <span className="hws-chevron" aria-hidden="true">›</span>
        </button>
      ) : null}

      <RuneSheet open={open} onClose={() => setOpen(false)} title="天氣">
        <div className="hws-sheet" data-testid="home-weather-sheet" data-state={status} data-stale={snapshot?.stale ? 'true' : 'false'}>
          <div className="hws-sheet__head">
            <div>
              <strong>{snapshot ? placeLabel(snapshot.location) : location ? placeLabel(location) : '選擇城市'}</strong>
              <small>
                {snapshot ? `${localTimeFor(snapshot.timezone, now)} · ${snapshot.timezone}` : '手動搜尋城市 · 不使用 GPS'}
              </small>
            </div>
            <div className="hws-sheet__actions">
              {location && <button type="button" onClick={() => load(true)} disabled={refreshing} data-testid="home-weather-refresh">{refreshing ? '更新中…' : '重新整理'}</button>}
              <button type="button" onClick={() => setOpen(false)} aria-label="關閉天氣" className="hws-close">×</button>
            </div>
          </div>

          <div className="hws-search">
            <label>
              <span>城市</span>
              <input type="search" value={query} placeholder="搜尋城市，例如 台北市、東京、London"
                aria-controls="hws-city-results" aria-expanded={results.length > 0 || searchStatus === 'loading'}
                data-testid="home-weather-city-input" onChange={(event) => setQuery(event.target.value)} />
            </label>
            {searchStatus === 'loading' && <p role="status">搜尋中…</p>}
            {searchStatus === 'empty' && <p role="status">找不到符合的城市。</p>}
            {searchStatus === 'error' && <p role="status">城市搜尋暫時不可用。</p>}
            {results.length > 0 && (
              <ul id="hws-city-results" role="listbox" aria-label="城市搜尋結果" data-testid="home-weather-city-results">
                {results.map((city) => (
                  <li key={`${city.id ?? city.name}-${city.latitude}`} role="option" aria-selected={city.name === cityName}>
                    <button type="button" onClick={() => chooseCity(city)} data-testid={`home-weather-city-${city.name}`}>
                      <strong>{city.name}</strong><span>{[city.admin1, city.country].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!location && <p className="hws-hint">尚未選擇城市。天氣資料只會在選定城市後載入。</p>}
          </div>

          {status === 'loading' && !snapshot && <div className="hws-sheet__skeleton" aria-busy="true"><span /><span /><span /></div>}
          {status === 'error' && !snapshot && (
            <div className="hws-error" role="alert" data-testid="home-weather-sheet-error">
              <strong>天氣暫時不可用</strong><p>{error ? WEATHER_UI_ERROR[error] : '請再試一次。'}</p>
              <button type="button" onClick={() => load(true)}>再試一次</button>
            </div>
          )}

          {snapshot && (
            <>
              {snapshot.stale && (
                <div className="hws-stale" data-testid="home-weather-stale">
                  {snapshot.staleReason === 'offline' ? '目前離線' : '資料可能過期'} · 顯示 {updated} 的快取
                </div>
              )}
              <div className="hws-now">
                <WeatherIcon icon={weatherIconKey(snapshot.current.code, snapshot.current.isDay)} size={48} />
                <div className="hws-now__temp">{Math.round(snapshot.current.temperature)}°</div>
                <div className="hws-now__copy">
                  <strong>{weatherLabel(snapshot.current.code)}</strong>
                  <span>體感 {Math.round(snapshot.current.apparentTemperature)}° · 濕度 {Math.round(snapshot.current.humidity)}% · 風 {snapshot.current.windSpeed.toFixed(1)} km/h</span>
                </div>
              </div>

              {alert.kind !== 'none' && (
                <div className={`hws-alert hws-alert--${alert.kind}`} data-testid="home-weather-alert">
                  <strong>{alert.title}</strong><p>{alert.detail}</p>
                </div>
              )}

              <div className="hws-metrics">
                <div><span>降雨機率</span><strong>{rainWindow ?? 0}%</strong><small>未來 6 小時</small></div>
                <div><span>目前預報雨量</span><strong>{snapshot.current.precipitation.toFixed(1)} mm</strong><small>非實地觀測</small></div>
                <div><span>日出 / 日落</span><strong>{snapshot.daily[0] ? `${formatHour(snapshot.daily[0].sunrise)} / ${formatHour(snapshot.daily[0].sunset)}` : '—'}</strong><small>{snapshot.daily[0]?.date ?? ''}</small></div>
                <div><span>預報時間</span><strong>{formatHour(snapshot.current.time)}</strong><small>更新 {updated}</small></div>
              </div>

              <div className="hws-section">
                <div className="hws-section__title"><h3>逐小時</h3><span>未來 12 小時</span></div>
                <div className="hws-hourly" data-testid="home-weather-hourly">
                  {snapshot.hourly.slice(0, 12).map((point) => (
                    <article key={point.time} className="hws-hour">
                      <time>{formatHour(point.time)}</time>
                      <WeatherIcon icon={weatherIconKey(point.code, true)} size={20} />
                      <strong>{Math.round(point.temperature)}°</strong>
                      <small>{point.precipitationProbability}%</small>
                    </article>
                  ))}
                </div>
              </div>

              <div className="hws-section">
                <div className="hws-section__title"><h3>每日預報</h3><span>7 天</span></div>
                <div className="hws-daily" data-testid="home-weather-daily">
                  {snapshot.daily.map((day) => {
                    const weekMin = Math.min(...snapshot.daily.map((item) => item.min));
                    const weekMax = Math.max(...snapshot.daily.map((item) => item.max));
                    const range = Math.max(1, weekMax - weekMin);
                    const left = ((day.min - weekMin) / range) * 100;
                    const width = Math.max(6, ((day.max - day.min) / range) * 100);
                    return (
                      <article key={day.date} className="hws-day">
                        <div><strong>{formatWeekday(day.date)}</strong><small>{day.date.slice(5).replace('-', '/')}</small></div>
                        <WeatherIcon icon={weatherIconKey(day.code, true)} size={20} />
                        <span className="hws-day__prob">{day.precipitationProbability}%</span>
                        <div className="hws-day__bar" aria-hidden="true"><span style={{ left: `${left}%`, width: `${width}%` }} /></div>
                        <div className="hws-day__range"><span>{Math.round(day.min)}°</span><strong>{Math.round(day.max)}°</strong></div>
                      </article>
                    );
                  })}
                </div>
              </div>

              <label className="hws-toggle">
                <input type="checkbox" checked={session.rainReminderEnabled}
                  data-testid="home-weather-rain-toggle"
                  onChange={(event) => setRainReminderEnabled(event.target.checked)} />
                <span>顯示本地降雨提示</span>
                <small>目前預報 ≥0.1mm 或未來 6 小時 ≥60%；不發送通知</small>
              </label>

              <p className="hws-source">
                資料：Open-Meteo（CC BY 4.0）· 預報非實地觀測 · 更新 {updated}{snapshot.stale ? ' · 過期快取不產生新提醒' : ''}
              </p>
              <p className="hws-session-note">城市與提示偏好只保留本次工作階段；重新整理後需重新選擇。</p>
            </>
          )}
        </div>
      </RuneSheet>
    </div>
  );
}

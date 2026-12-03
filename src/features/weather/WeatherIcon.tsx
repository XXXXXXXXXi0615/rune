import type { WeatherIconKey } from '@/features/weather/weatherCodes';

const CLOUD = 'M7 18h9.1a3.4 3.4 0 0 0 .4-6.8A5.2 5.2 0 0 0 6.9 9.4 4.3 4.3 0 0 0 7 18Z';

export function WeatherIcon({ icon, size = 24 }: { icon: WeatherIconKey; size?: number }) {
  return (
    <svg
      className={`hw-icon hw-icon--${icon}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {icon === 'sun' && (
        <>
          <circle cx="12" cy="12" r="3.6" />
          <path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M18.5 5.5l-1.4 1.4M6.9 17.1l-1.4 1.4" />
        </>
      )}
      {icon === 'moon' && <path d="M15.6 3.4a7.8 7.8 0 1 0 5 12.4 8.7 8.7 0 0 1-5-12.4Z" />}
      {icon === 'partly' && (
        <>
          <circle cx="8.6" cy="8.6" r="2.8" />
          <path d="M8.6 2.8v1.5M2.8 8.6h1.5M4.5 4.5l1 1M12.7 4.5l-1 1" />
          <path d="M8 18h9.1a3.4 3.4 0 0 0 .4-6.8A5.2 5.2 0 0 0 7.9 9.4 4.3 4.3 0 0 0 8 18Z" />
        </>
      )}
      {icon === 'cloud' && <path d={CLOUD} />}
      {icon === 'fog' && (
        <>
          <path d="M7 15.5h9a3.4 3.4 0 0 0 .4-6.8A5.2 5.2 0 0 0 6.9 6.9 4.3 4.3 0 0 0 7 15.5Z" />
          <path d="M5 19h14M7.5 21.5h9" />
        </>
      )}
      {icon === 'drizzle' && (
        <>
          <path d={CLOUD} />
          <path d="M8.5 20.5v.6M12 20.5v.6M15.5 20.5v.6" />
        </>
      )}
      {icon === 'rain' && (
        <>
          <path d={CLOUD} />
          <path d="M8.5 20.3 7.7 22M12 20.3 11.2 22M15.5 20.3 14.7 22" />
        </>
      )}
      {icon === 'snow' && (
        <>
          <path d={CLOUD} />
          <path d="M8.5 20.5h.01M12 21.6h.01M15.5 20.5h.01" strokeWidth="2.4" />
        </>
      )}
      {icon === 'storm' && (
        <>
          <path d={CLOUD} />
          <path d="m12.6 19-1.7 3h2.4l-1.4 2.2" />
        </>
      )}
    </svg>
  );
}

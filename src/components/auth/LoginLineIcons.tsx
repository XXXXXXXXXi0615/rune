/** Bare 24px line icons for the login gate chrome. No fill, no container. */
const iconProps = {
  viewBox: '0 0 24 24',
  width: 24,
  height: 24,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
  className: 'rlg-line-icon',
};

export function LoginPawIcon() {
  return (
    <svg {...iconProps}>
      <ellipse cx="12" cy="16.2" rx="5.4" ry="4.3" />
      <circle cx="5.6" cy="10.2" r="2.05" />
      <circle cx="9.1" cy="6.7" r="2.15" />
      <circle cx="14.9" cy="6.7" r="2.15" />
      <circle cx="18.4" cy="10.2" r="2.05" />
    </svg>
  );
}

export function LoginSpeakerMutedIcon() {
  return (
    <svg {...iconProps}>
      <path d="M4.5 9.7v4.6h3.3L12 18.7V5.3L7.8 9.7H4.5Z" />
      <path d="m16 9 5 5M21 9l-5 5" />
    </svg>
  );
}

export function LoginSpeakerWavesIcon() {
  return (
    <svg {...iconProps}>
      <path d="M4.5 9.7v4.6h3.3L12 18.7V5.3L7.8 9.7H4.5Z" />
      <path d="M15.3 9.2a4.3 4.3 0 0 1 0 5.6" />
      <path d="M17.7 7a7 7 0 0 1 0 10" />
    </svg>
  );
}

export function LoginDiscIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2.2" />
    </svg>
  );
}

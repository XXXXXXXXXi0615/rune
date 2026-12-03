import type { SVGProps } from 'react';
import type { DrinkId } from '@/features/home/hydrationDrinks';

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
};

export function ClockGlyph(props: IconProps) {
  return (
    <svg width="18" height="18" {...base} {...props}>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 7.5V12l3.2 1.8" />
    </svg>
  );
}

export function DropGlyph(props: IconProps) {
  return (
    <svg width="18" height="18" {...base} {...props}>
      <path d="M12 3c3.1 3.8 6 7.2 6 10.3a6 6 0 1 1-12 0C6 10.2 8.9 6.8 12 3Z" />
    </svg>
  );
}

export function MoonGlyph(props: IconProps) {
  return (
    <svg width="18" height="18" {...base} {...props}>
      <path d="M13.2 4.2A7.3 7.3 0 1 0 19 14.6 5.8 5.8 0 0 1 13.2 4.2Z" />
    </svg>
  );
}

export function DrinkGlyph({ drinkId, ...props }: IconProps & { drinkId: DrinkId | string }) {
  if (drinkId === 'tea') {
    return (
      <svg width="20" height="20" {...base} {...props}>
        <path d="M5 10h10v4.2A3.8 3.8 0 0 1 11.2 18H8.8A3.8 3.8 0 0 1 5 14.2V10Z" />
        <path d="M15 11h1.6A2.2 2.2 0 0 1 18.8 13.2 2.2 2.2 0 0 1 16.6 15H15" />
        <path d="M9 5.5c.4 1 .2 1.8 0 2.4M12 5.2c.5 1 .3 1.9 0 2.6" />
      </svg>
    );
  }
  if (drinkId === 'coffee') {
    return (
      <svg width="20" height="20" {...base} {...props}>
        <path d="M6 9h9v5.2A3.3 3.3 0 0 1 11.7 17.5H9.3A3.3 3.3 0 0 1 6 14.2V9Z" />
        <path d="M15 10.4h1.7A2 2 0 0 1 18.6 12.4 2 2 0 0 1 16.7 14.4H15" />
        <path d="M9 5.4c.3 1 .1 1.7-.2 2.3M12 5.1c.4 1 .2 1.8 0 2.5" />
      </svg>
    );
  }
  if (drinkId === 'milk') {
    return (
      <svg width="20" height="20" {...base} {...props}>
        <path d="M9 4h6l1.4 3.2V18a1.5 1.5 0 0 1-1.5 1.5H9.1A1.5 1.5 0 0 1 7.6 18V7.2Z" />
        <path d="M8.2 7.4h8.6" />
      </svg>
    );
  }
  if (drinkId === 'yogurt') {
    return (
      <svg width="20" height="20" {...base} {...props}>
        <ellipse cx="12" cy="8.5" rx="6" ry="2.2" />
        <path d="M6 8.5v6.2A3.8 3.8 0 0 0 9.6 18h4.8A3.8 3.8 0 0 0 18 14.7V8.5" />
      </svg>
    );
  }
  if (drinkId === 'juice') {
    return (
      <svg width="20" height="20" {...base} {...props}>
        <path d="M8 5h8l-1.1 13H9.1Z" />
        <path d="M8.4 9h7.2" />
        <circle cx="7" cy="5.5" r="2.1" />
      </svg>
    );
  }
  if (drinkId === 'beer') {
    return (
      <svg width="20" height="20" {...base} {...props}>
        <path d="M6 9h9v6.2A3.4 3.4 0 0 1 11.6 18.6H8.4A3.4 3.4 0 0 1 5 15.2V9h1Z" />
        <path d="M15 10.5h2.2A1.8 1.8 0 0 1 19 12.3v2.2A1.8 1.8 0 0 1 17.2 16.3H15" />
        <path d="M7 6.5c.8-.9 1.8-1.4 3-.9 1 .4 1.4-.5 2.4-.5 1.3 0 2.2.9 2.6 1.8" />
      </svg>
    );
  }
  if (String(drinkId).startsWith('custom:')) {
    return <PlusGlyph width={20} height={20} {...props} />;
  }
  return <DropGlyph width={20} height={20} {...props} />;
}

export function PlusGlyph(props: IconProps) {
  return (
    <svg width="20" height="20" {...base} {...props}>
      <path d="M12 6.5v11M6.5 12h11" />
    </svg>
  );
}

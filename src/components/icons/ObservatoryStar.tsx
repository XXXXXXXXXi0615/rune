interface ObservatoryStarProps {
  size?: number;
  color?: string;
  className?: string;
}

export function ObservatoryStar({
  size = 14,
  color = 'currentColor',
  className,
}: ObservatoryStarProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M7 0.5L7.85 6.15L13.5 7L7.85 7.85L7 13.5L6.15 7.85L0.5 7L6.15 6.15L7 0.5Z"
        fill={color}
      />
    </svg>
  );
}

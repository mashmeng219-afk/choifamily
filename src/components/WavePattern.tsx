interface WavePatternProps {
  className?: string;
  strokeColor?: string;
}

export function WavePattern({
  className = '',
  strokeColor = 'rgba(130, 160, 208, 0.24)',
}: WavePatternProps) {
  return (
    <div className={`pointer-events-none select-none overflow-hidden ${className}`} aria-hidden="true">
      <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern
            id="korean-wave-pattern"
            width="64"
            height="32"
            patternUnits="userSpaceOnUse"
          >
            {/* Row 1 concentric arcs */}
            <circle cx="0" cy="32" r="28" fill="none" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="0" cy="32" r="21" fill="none" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="0" cy="32" r="14" fill="none" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="0" cy="32" r="7" fill="none" stroke={strokeColor} strokeWidth="1.2" />

            <circle cx="64" cy="32" r="28" fill="none" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="64" cy="32" r="21" fill="none" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="64" cy="32" r="14" fill="none" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="64" cy="32" r="7" fill="none" stroke={strokeColor} strokeWidth="1.2" />

            {/* Offset center row */}
            <circle cx="32" cy="16" r="28" fill="#192A51" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="32" cy="16" r="21" fill="none" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="32" cy="16" r="14" fill="none" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="32" cy="16" r="7" fill="none" stroke={strokeColor} strokeWidth="1.2" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#korean-wave-pattern)" />
      </svg>
    </div>
  );
}

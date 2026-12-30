import type { ReactNode } from 'react';

const SCALLOP_12_PATH =
  'M50 3 C56 3 60 11 66 13 C72 15 80 11 85 15 C89 20 85 28 87 34 C89 40 97 44 97 50 C97 56 89 60 87 66 C85 72 89 80 85 85 C80 89 72 85 66 87 C60 89 56 97 50 97 C44 97 40 89 34 87 C28 85 20 89 15 85 C11 80 15 72 13 66 C11 60 3 56 3 50 C3 44 11 40 13 34 C15 28 11 20 15 15 C20 11 28 15 34 13 C40 11 44 3 50 3 Z';

/**
 * Material 3 Expressive 12-petal scalloped container for Play, Dice, Stopwatch, and Time Dial badges.
 */
export function ScallopedBadge({
  bg = 'var(--accent-brand)',
  color = '#14171C',
  size = 52,
  className = '',
  children,
}: {
  bg?: string;
  color?: string;
  size?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      style={{ width: size, height: size, color }}
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
    >
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full drop-shadow-md"
      >
        <path d={SCALLOP_12_PATH} fill={bg} />
      </svg>
      <div className="relative z-10 flex items-center justify-center">{children}</div>
    </div>
  );
}

/**
 * Expressive wavy squiggle progress bar (`∿∿∿`) with flat remaining track.
 * Motion automatically pauses under `prefers-reduced-motion: reduce`.
 */
export function WavyProgressBar({
  percent,
  color = 'var(--accent-brand)',
  trackColor = 'rgba(255,255,255,0.18)',
  height = 10,
  className = '',
  animate = true,
}: {
  percent: number;
  color?: string;
  trackColor?: string;
  height?: number;
  className?: string;
  animate?: boolean;
}) {
  const clamped = Math.min(100, Math.max(2, Number.isFinite(percent) ? percent : 0));
  const wavePath =
    'M0 5 Q6 0.5 12 5 T24 5 T36 5 T48 5 T60 5 T72 5 T84 5 T96 5 T108 5 T120 5 T132 5 T144 5 T156 5 T168 5 T180 5 T192 5 T204 5 T216 5 T228 5 T240 5 T252 5 T264 5 T276 5 T288 5 T300 5 T312 5 T324 5';

  return (
    <div
      style={{ height }}
      className={`relative flex w-full items-center overflow-hidden ${className}`}
    >
      {/* Flat remaining track */}
      <div
        style={{ backgroundColor: trackColor }}
        className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full"
      />
      {/* Clipped wavy filled segment */}
      <div
        style={{ width: `${clamped}%`, height }}
        className="relative z-10 overflow-hidden"
      >
        <svg
          width="324"
          height={height}
          viewBox="0 0 324 10"
          preserveAspectRatio="none"
          aria-hidden="true"
          className={`block h-full w-[324px] max-w-none ${animate ? 'cs-wavy-flow' : ''}`}
        >
          <path
            d={wavePath}
            fill="none"
            stroke={color}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {/* End cap dot */}
      <span
        style={{ backgroundColor: color }}
        className="absolute right-0 top-1/2 h-[4px] w-[4px] -translate-y-1/2 rounded-full opacity-75"
      />
    </div>
  );
}

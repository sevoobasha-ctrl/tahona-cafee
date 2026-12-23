import React from 'react';

// Ultra-light, subtle snowfall (5 tiny flakes strictly in background behind data)
const SNOWFLAKES = [
  { left: '8%', size: 2.5, delay: '0s', duration: '18s' },
  { left: '26%', size: 2, delay: '4s', duration: '22s' },
  { left: '52%', size: 2.5, delay: '8s', duration: '20s' },
  { left: '76%', size: 2, delay: '2s', duration: '24s' },
  { left: '92%', size: 2.5, delay: '10s', duration: '19s' },
];

// Minimal faint gold stars in far corners
const STARS = [
  { top: '6%', left: '6%', size: 8, delay: '0s' },
  { top: '12%', left: '82%', size: 7, delay: '1.6s' },
  { top: '76%', left: '4%', size: 7, delay: '2.4s' },
];

export function ChristmasBackdrop({ enabled = true }: { enabled?: boolean }) {
  if (!enabled) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden no-print" aria-hidden="true">
      {SNOWFLAKES.map((f, idx) => (
        <span
          key={idx}
          className="snowflake"
          style={{
            left: f.left,
            width: f.size,
            height: f.size,
            animationDelay: f.delay,
            animationDuration: f.duration,
          }}
        />
      ))}
      {STARS.map((s, idx) => (
        <svg
          key={idx}
          className="xmas-star absolute opacity-50"
          style={{
            top: s.top,
            left: s.left,
            width: s.size,
            height: s.size,
            animationDelay: s.delay,
          }}
          viewBox="0 0 24 24"
          fill="#F5C76A"
        >
          <path d="M12 0L14.4 9.6L24 12L14.4 14.4L12 24L9.6 14.4L0 12L9.6 9.6L12 0Z" />
        </svg>
      ))}
    </div>
  );
}

/**
 * Small, restrained pine sprig strictly for outer hero edge.
 */
export function PineBranchCorner({
  className = '',
  flip = false,
}: {
  className?: string;
  flip?: boolean;
}) {
  return (
    <svg
      className={`pointer-events-none select-none opacity-65 ${className}`}
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
      width="82"
      height="40"
      viewBox="0 0 82 40"
      fill="none"
      aria-hidden="true"
    >
      <path d="M80 3C60 8 38 14 14 26" stroke="#1E5C42" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M70 6L64 2M60 9L54 4M49 12L43 8M38 16L32 12M68 8L63 14M56 11L51 18M44 15L39 22" stroke="#174B36" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="71" cy="9" r="2.2" fill="#8F2028" />
      <circle cx="74.5" cy="11" r="1.9" fill="#B52B36" />
    </svg>
  );
}

export function ChristmasOrnament({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`ornament-swing pointer-events-none shrink-0 ${className}`}
      width="13"
      height="20"
      viewBox="0 0 16 26"
      fill="none"
      aria-hidden="true"
    >
      <line x1="8" y1="0" x2="8" y2="8" stroke="#D6AD55" strokeWidth="0.9" />
      <rect x="6" y="7.5" width="4" height="2" rx="0.6" fill="#F5C76A" />
      <circle cx="8" cy="15" r="5" fill="#8F2028" stroke="#F5C76A" strokeWidth="0.7" />
      <circle cx="6.3" cy="13.4" r="1.2" fill="#FFFFFF" opacity="0.4" />
    </svg>
  );
}

export function WarmLogoLights() {
  const dots = [
    { top: '-2px', right: '7px', color: '#F5C76A', delay: '0s' },
    { bottom: '-2px', left: '7px', color: '#E04D57', delay: '1.2s' },
  ];
  return (
    <>
      {dots.map((d, i) => (
        <span
          key={i}
          className="xmas-light pointer-events-none absolute h-1.5 w-1.5 rounded-full"
          style={{
            top: d.top,
            right: d.right,
            bottom: d.bottom,
            left: d.left,
            backgroundColor: d.color,
            boxShadow: `0 0 5px ${d.color}`,
            animationDelay: d.delay,
          }}
          aria-hidden="true"
        />
      ))}
    </>
  );
}

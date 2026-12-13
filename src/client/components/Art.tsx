/* Original vector illustrations: championship trophy, golden toilet, icons. */
import { useId } from 'react';

export function Trophy({ size = 120, glow = true }: { size?: number; glow?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 100 120" role="img" aria-label="Championship trophy" style={glow ? { filter: 'drop-shadow(0 0 14px rgba(244,195,74,.45))' } : undefined}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#7a4d06" /><stop offset=".25" stopColor="#f9d873" /><stop offset=".45" stopColor="#fff6cf" />
          <stop offset=".6" stopColor="#e1a92e" /><stop offset="1" stopColor="#6e4404" />
        </linearGradient>
        <linearGradient id={`b${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3a3d44" /><stop offset="1" stopColor="#0d0e11" /></linearGradient>
        <radialGradient id={`s${id}`} cx=".35" cy=".3" r=".5"><stop offset="0" stopColor="#fff" stopOpacity=".9" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <path d="M22 14 C8 14 6 34 24 42" fill="none" stroke={`url(#g${id})`} strokeWidth="5" />
      <path d="M78 14 C92 14 94 34 76 42" fill="none" stroke={`url(#g${id})`} strokeWidth="5" />
      <path d="M20 8 H80 C80 40 68 56 50 60 C32 56 20 40 20 8 Z" fill={`url(#g${id})`} />
      <ellipse cx="50" cy="8.5" rx="30" ry="3.5" fill="#fff3c0" opacity=".85" />
      <path d="M44 60 H56 L54 76 H46 Z" fill={`url(#g${id})`} />
      <ellipse cx="50" cy="78" rx="14" ry="4" fill={`url(#g${id})`} />
      <path d="M33 82 H67 L70 100 H30 Z" fill={`url(#b${id})`} stroke={`url(#g${id})`} strokeWidth="1.5" />
      <rect x="26" y="100" width="48" height="10" rx="2" fill={`url(#g${id})`} />
      <rect x="38" y="87" width="24" height="8" rx="1" fill={`url(#g${id})`} opacity=".9" />
      <path d="M50 18 l3 7 7 .6-5.4 4.6 1.7 7-6.3-3.8-6.3 3.8 1.7-7L40 25.6l7-.6z" fill="#fff8dc" opacity=".85" />
      <ellipse cx="38" cy="26" rx="8" ry="14" fill={`url(#s${id})`} opacity=".55" />
    </svg>
  );
}

export function GoldenToilet({ size = 120, glow = true }: { size?: number; glow?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 100 120" role="img" aria-label="Golden toilet trophy" style={glow ? { filter: 'drop-shadow(0 0 14px rgba(255,60,40,.45)) drop-shadow(0 0 6px rgba(244,195,74,.5))' } : undefined}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#6e4404" /><stop offset=".25" stopColor="#f2c64f" /><stop offset=".45" stopColor="#fff4c6" />
          <stop offset=".62" stopColor="#d79b22" /><stop offset="1" stopColor="#5d3903" />
        </linearGradient>
        <linearGradient id={`w${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5fd2ff" /><stop offset="1" stopColor="#1167a8" /></linearGradient>
      </defs>
      {/* crown */}
      <path d="M30 6 l6 8 6-10 8 10 8-10 6 10 6-8 -2 14 H32 Z" fill={`url(#g${id})`} />
      {/* tank */}
      <rect x="28" y="22" width="44" height="30" rx="5" fill={`url(#g${id})`} />
      <rect x="25" y="19" width="50" height="6" rx="3" fill={`url(#g${id})`} />
      <circle cx="64" cy="31" r="3" fill="#fff6d2" />
      {/* seat + bowl */}
      <path d="M16 56 H84 C84 74 70 84 50 84 C30 84 16 74 16 56 Z" fill={`url(#g${id})`} />
      <ellipse cx="50" cy="56" rx="34" ry="7" fill="#fff1bd" />
      <ellipse cx="50" cy="56.5" rx="26" ry="4.5" fill={`url(#w${id})`} />
      <path d="M38 84 H62 L66 104 H34 Z" fill={`url(#g${id})`} />
      <rect x="26" y="104" width="48" height="10" rx="2" fill="#181a1f" stroke={`url(#g${id})`} strokeWidth="1.5" />
      <text x="50" y="112" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="7" fill="#f4c34a">THE THRONE</text>
      <ellipse cx="36" cy="66" rx="6" ry="9" fill="#fff" opacity=".25" />
    </svg>
  );
}

const ICONS: Record<string, string> = {
  home: 'M3 11 12 3l9 8v10h-6v-6H9v6H3z',
  redzone: 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm-5.6-3.4 1.4 1.4a6 6 0 0 0 0 8L6.4 17.4a8 8 0 0 1 0-10.8zm11.2 0a8 8 0 0 1 0 10.8L16.2 16a6 6 0 0 0 0-8zM3.5 3.7 5 5.1a11 11 0 0 0 0 13.8l-1.5 1.4a13 13 0 0 1 0-16.6zm17 0a13 13 0 0 1 0 16.6L19 18.9a11 11 0 0 0 0-13.8z',
  trophy: 'M7 3h10v2h4v3a5 5 0 0 1-4.5 5A5 5 0 0 1 13 16v3h4v2H7v-2h4v-3a5 5 0 0 1-3.5-3A5 5 0 0 1 3 8V5h4zm-2 4v1a3 3 0 0 0 2 2.8V7zm14 0h-2v3.8A3 3 0 0 0 19 8z',
  vs: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM6 9h2l1.3 4L10.6 9h2l-2.4 6H8.4zm9.4 0c1.2 0 2 .5 2.4 1.3l-1.5.8c-.2-.4-.5-.6-.9-.6s-.6.2-.6.4c0 .8 3.1.6 3.1 2.6 0 1.2-1 2-2.5 2-1.3 0-2.2-.6-2.6-1.5l1.5-.8c.2.5.6.8 1.1.8s.7-.2.7-.5c0-.9-3.1-.6-3.1-2.6 0-1.1 1-1.9 2.4-1.9z',
  teams: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 19c0-3 3-5 6-5s6 2 6 5zm12.5 0c0-1.6-.6-3-1.6-4 .9-.6 2-1 3.1-1 3 0 6 2 6 5z',
  standings: 'M4 20V10h4v10zm6 0V4h4v16zm6 0v-7h4v7z',
  awards: 'M12 2 14.9 8.3 22 9.2l-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.2l7.1-.9z',
  history: 'M13 3a9 9 0 0 0-9 9H1l4 4 4-4H6a7 7 0 1 1 2.1 5l-1.4 1.4A9 9 0 1 0 13 3zm-1 5v5l4.3 2.5.8-1.3-3.6-2.1V8z',
  gear: 'M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7 7 0 0 0-1.7-1L15 3h-4l-.4 2.9a7 7 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7 7 0 0 0 1.7 1L11 21h4l.4-2.9a7 7 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z',
  menu: 'M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z',
  bell: 'M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.8V3h-3v1.2A7 7 0 0 0 5 11v5l-2 2v1h18v-1z',
  bolt: 'M13 2 4 14h6l-1 8 9-12h-6z',
  fire: 'M13.5 1s1 3-1.5 6.5C10 10.3 8 12 8 15a4 4 0 0 0 8 0c0-1.6-.6-2.6-1.2-3.5 2.7 1 4.2 3.4 4.2 6 0 3.6-3.1 6.5-7 6.5S5 21.1 5 17.5C5 10 13.5 7.5 13.5 1z',
  target: 'M12 2a10 10 0 1 0 10 10h-2a8 8 0 1 1-8-8zm0 4a6 6 0 1 0 6 6h-2a4 4 0 1 1-4-4zm8.6-3.4-1.4 1.4-1.4-1.4L16 4.4V7l-3.7 3.7a2 2 0 1 0 1.4 1.4L17.4 8.4H20l1.8-1.8-1.4-1.4 1.4-1.4z',
  up: 'M12 4 20 16H4z', down: 'M12 20 4 8h16z', dash: 'M4 10h16v4H4z',
  warn: 'M12 2 1 21h22zm-1 6h2v7h-2zm0 9h2v2h-2z', skull: 'M12 2a9 9 0 0 0-9 9c0 3 1.5 5.4 4 6.9V21h3v-2h4v2h3v-3.1c2.5-1.5 4-3.9 4-6.9a9 9 0 0 0-9-9zm-3.5 8a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  tv: 'M3 5h18v12H3zm5 14h8v2H8z', chevron: 'M9 5 16 12 9 19 7.6 17.6 13.2 12 7.6 6.4z', back: 'M15 5 8 12l7 7 1.4-1.4L10.8 12l5.6-5.6z',
  football: 'M20.5 3.5C17 2.3 10.6 2.8 6.7 6.7S2.3 17 3.5 20.5C7 21.7 13.4 21.2 17.3 17.3s4.4-10.3 3.2-13.8zM9.5 15.9l-1.4-1.4 1.4-1.4-1.2-1.2 1.4-1.4 1.2 1.2 1.4-1.4-1.2-1.2 1.4-1.4 1.2 1.2 1.4-1.4 1.4 1.4-1.4 1.4 1.2 1.2-1.4 1.4-1.2-1.2-1.4 1.4 1.2 1.2-1.4 1.4-1.2-1.2z',
  shield: 'M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5z',
};
export function Icon({ name, size = 20, className }: { name: keyof typeof ICONS | string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d={ICONS[name] ?? ICONS.dash} />
    </svg>
  );
}

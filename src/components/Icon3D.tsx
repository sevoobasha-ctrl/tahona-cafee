import React, { useId } from 'react';

export type Icon3DName =
  | 'home'
  | 'box'
  | 'invoice'
  | 'cart'
  | 'clipboard'
  | 'trash'
  | 'chart'
  | 'clock'
  | 'ai_import'
  | 'gear'
  | 'bulb'
  | 'ai_chip'
  | 'recipes'
  | 'sales'
  | 'transfer'
  | 'shifts'
  | 'alerts'
  | 'backup'
  | 'plus'
  | 'warning'
  | 'warehouse'
  | 'growth';

interface Icon3DProps {
  name: Icon3DName;
  size?: number;
  className?: string;
  tone?: 'gold' | 'dark' | 'green' | 'red' | 'blue' | 'purple';
}

/**
 * Cohesive 3D Premium Metallic Gold & Subtle Glass Icon System.
 * All icons share unified perspective, warm golden rim lighting, ambient occlusion shadows,
 * and dedicated micro-interaction CSS classes.
 */
export function Icon3D({ name, size = 24, className = '', tone = 'gold' }: Icon3DProps) {
  const uid = useId().replace(/:/g, '');
  const gMain = `gMain-${uid}`;
  const gDark = `gDark-${uid}`;
  const gLight = `gLight-${uid}`;
  const gGlass = `gGlass-${uid}`;
  const gRed = `gRed-${uid}`;
  const gGreen = `gGreen-${uid}`;
  const gBlue = `gBlue-${uid}`;
  const gPurple = `gPurple-${uid}`;
  const gShadow = `gSh-${uid}`;

  // Palette shifts only when explicitly placed on dark/active metallic buttons
  const primaryStops =
    tone === 'dark'
      ? ['#2D2016', '#160E09', '#0B0B0B']
      : tone === 'green'
        ? ['#9BF0BF', '#2EAD70', '#135939']
        : tone === 'red'
          ? ['#FFADB2', '#D4424D', '#6E141C']
          : tone === 'blue'
            ? ['#AEE0FF', '#3A9AE8', '#154D85']
            : tone === 'purple'
              ? ['#E2D4FF', '#9774F5', '#49309B']
              : ['#FCE2A0', '#D6AD55', '#8C6220'];

  const defs = (
    <defs>
      <linearGradient id={gMain} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor={primaryStops[0]} />
        <stop offset="52%" stopColor={primaryStops[1]} />
        <stop offset="100%" stopColor={primaryStops[2]} />
      </linearGradient>
      <linearGradient id={gDark} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#6E4C1B" />
        <stop offset="100%" stopColor="#2A1B0C" />
      </linearGradient>
      <linearGradient id={gLight} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#FFF6D6" stopOpacity="0.9" />
        <stop offset="100%" stopColor="#F5C76A" stopOpacity="0.15" />
      </linearGradient>
      <linearGradient id={gGlass} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.38" />
        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.04" />
      </linearGradient>
      <linearGradient id={gRed} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FF969C" />
        <stop offset="55%" stopColor="#B82934" />
        <stop offset="100%" stopColor="#601017" />
      </linearGradient>
      <linearGradient id={gGreen} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#8CF0BE" />
        <stop offset="55%" stopColor="#229963" />
        <stop offset="100%" stopColor="#0E4A30" />
      </linearGradient>
      <linearGradient id={gBlue} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#9BD4FF" />
        <stop offset="50%" stopColor="#2B7BFF" />
        <stop offset="100%" stopColor="#0E2E7A" />
      </linearGradient>
      <linearGradient id={gPurple} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#D6C7FF" />
        <stop offset="55%" stopColor="#7C5CE6" />
        <stop offset="100%" stopColor="#382385" />
      </linearGradient>
      <radialGradient id={gShadow} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#000000" stopOpacity="0.45" />
        <stop offset="100%" stopColor="#000000" stopOpacity="0" />
      </radialGradient>
    </defs>
  );

  const renderGlyph = () => {
    switch (name) {
      case 'home':
        return (
          <>
            <ellipse cx="16" cy="27.5" rx="10" ry="2.2" fill={`url(#${gShadow})`} />
            <path
              d="M7 14.5L16 7.5L25 14.5V25C25 26.1 24.1 27 23 27H9C7.9 27 7 26.1 7 25V14.5Z"
              fill={`url(#${gMain})`}
              stroke="#FFF2C6"
              strokeWidth="0.6"
              strokeOpacity="0.55"
            />
            <path d="M5 15L16 5.5L27 15L25.4 16.8L16 8.8L6.6 16.8L5 15Z" fill={`url(#${gLight})`} />
            <path d="M5 15L16 5.5L27 15" stroke={tone === 'dark' ? '#F5C76A' : '#FFF4CF'} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <rect x="13.2" y="18.2" width="5.6" height="8.8" rx="1.2" fill={tone === 'dark' ? '#F5C76A' : '#3B2511'} />
            <rect x="14.1" y="19.2" width="3.8" height="3" rx="0.6" fill="#FFE8A3" opacity="0.9" />
          </>
        );

      case 'box':
        return (
          <>
            <ellipse cx="16" cy="27.8" rx="10.5" ry="2.2" fill={`url(#${gShadow})`} />
            <polygon points="16,15 26,10.5 26,22.5 16,27" fill={`url(#${gDark})`} />
            <polygon points="16,15 6,10.5 6,22.5 16,27" fill={`url(#${gMain})`} />
            <polygon points="16,6 26,10.5 16,15 6,10.5" fill="#2A1C12" stroke="#F5C76A" strokeWidth="0.7" />
            {/* Tiny raw material jars inside open box */}
            <rect x="12" y="9" width="3.2" height="4.2" rx="0.7" fill={`url(#${gRed})`} />
            <rect x="16.4" y="8.2" width="3.2" height="5" rx="0.7" fill={`url(#${gGreen})`} />
            {/* Animated lid */}
            <g className="box-lid">
              <path d="M6 10.5L16 6L26 10.5L16 15Z" fill={`url(#${gMain})`} fillOpacity="0.88" stroke="#FFF1C2" strokeWidth="0.7" />
              <path d="M11 8.2L21 12.7" stroke="#FFF5D6" strokeWidth="0.9" strokeOpacity="0.6" />
            </g>
          </>
        );

      case 'warehouse':
        return (
          <>
            <ellipse cx="16" cy="27.8" rx="11" ry="2.2" fill={`url(#${gShadow})`} />
            <polygon points="16,4.5 27,10.5 16,16.5 5,10.5" fill={`url(#${gPurple})`} stroke="#E8DEFF" strokeWidth="0.7" />
            <polygon points="5,10.5 16,16.5 16,27 5,21" fill="#5D42C7" />
            <polygon points="27,10.5 16,16.5 16,27 27,21" fill="#3B278C" />
            <path d="M10.5 7.5L21.5 13.5V19" stroke="#FFFFFF" strokeWidth="1.6" strokeOpacity="0.45" fill="none" strokeLinecap="round" />
          </>
        );

      case 'invoice':
        return (
          <>
            <ellipse cx="16" cy="28" rx="10" ry="2" fill={`url(#${gShadow})`} />
            <g className="invoice-sheet">
              <rect x="6" y="4.5" width="14.5" height="20.5" rx="2.2" fill={`url(#${gMain})`} stroke="#FFF1C4" strokeWidth="0.7" />
              <rect x="8.8" y="8.5" width="8.8" height="1.8" rx="0.9" fill={tone === 'dark' ? '#F5C76A' : '#3B2511'} opacity="0.8" />
              <rect x="8.8" y="12.2" width="6.4" height="1.6" rx="0.8" fill={tone === 'dark' ? '#F5C76A' : '#3B2511'} opacity="0.65" />
              <rect x="8.8" y="15.8" width="8.8" height="1.6" rx="0.8" fill={tone === 'dark' ? '#F5C76A' : '#3B2511'} opacity="0.65" />
              <rect x="8.8" y="19.6" width="5" height="1.8" rx="0.9" fill={`url(#${gGreen})`} />
            </g>
            {/* Tiny 3D Calculator */}
            <rect x="17" y="14.5" width="10.2" height="12.5" rx="2" fill="#1E140E" stroke="#F5C76A" strokeWidth="0.9" />
            <rect x="19" y="16.5" width="6.2" height="2.7" rx="0.5" fill="#9DE3FF" opacity="0.85" />
            <circle cx="20.2" cy="21.5" r="0.9" fill="#F5C76A" />
            <circle cx="23.8" cy="21.5" r="0.9" fill="#F5C76A" />
            <circle cx="20.2" cy="24.2" r="0.9" fill="#F5C76A" />
            <circle cx="23.8" cy="24.2" r="0.9" fill="#7BE8B4" />
          </>
        );

      case 'cart':
        return (
          <>
            <ellipse cx="16.5" cy="27.6" rx="10" ry="2" fill={`url(#${gShadow})`} />
            {/* Storage boxes inside cart */}
            <rect x="11" y="7.5" width="6" height="6" rx="1" fill={`url(#${gMain})`} stroke="#FFF3CC" strokeWidth="0.6" />
            <rect x="16.5" y="9" width="5.5" height="4.8" rx="1" fill={`url(#${gBlue})`} stroke="#D6EEFF" strokeWidth="0.6" />
            <path
              d="M4.5 7.5H7.8L10.2 19.5H23.5L26.5 11.5H9.2"
              fill={tone === 'dark' ? '#1A110C' : `url(#${gMain})`}
              fillOpacity="0.32"
              stroke={`url(#${gMain})`}
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="24.2" r="2.5" fill={`url(#${gMain})`} stroke="#FFF2C6" strokeWidth="0.6" />
            <circle cx="22.2" cy="24.2" r="2.5" fill={`url(#${gMain})`} stroke="#FFF2C6" strokeWidth="0.6" />
          </>
        );

      case 'clipboard':
        return (
          <>
            <ellipse cx="16" cy="28" rx="9.5" ry="2" fill={`url(#${gShadow})`} />
            <rect x="6.5" y="6.5" width="19" height="20.5" rx="2.6" fill={`url(#${gMain})`} stroke="#FFF2C6" strokeWidth="0.7" />
            <rect x="9" y="10" width="14" height="14.5" rx="1.4" fill={tone === 'dark' ? '#24160F' : '#1E140E'} />
            <rect x="11.5" y="4" width="9" height="4.6" rx="1.5" fill={`url(#${gLight})`} stroke="#8C6220" strokeWidth="0.7" />
            <g className="clip-check">
              <path d="M12 15.2L14.5 17.7L19.8 12.4" stroke="#62E8A2" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <path d="M12 20.6H19.5" stroke="#F5C76A" strokeWidth="1.5" strokeLinecap="round" />
            </g>
          </>
        );

      case 'trash':
        return (
          <>
            <ellipse cx="16" cy="28" rx="9" ry="2" fill={`url(#${gShadow})`} />
            <path d="M8.5 10.5H23.5L22 25.5C21.9 26.4 21.1 27 20.2 27H11.8C10.9 27 10.1 26.4 10 25.5L8.5 10.5Z" fill={`url(#${gMain})`} stroke="#FFF1C2" strokeWidth="0.6" />
            <rect x="6.5" y="7.5" width="19" height="3.2" rx="1.4" fill={`url(#${gLight})`} stroke="#7D561C" strokeWidth="0.6" />
            <rect x="12.5" y="4.8" width="7" height="3" rx="1.1" fill={`url(#${gMain})`} />
            <line x1="13" y1="14" x2="13.5" y2="23" stroke={tone === 'dark' ? '#F5C76A' : '#3B2511'} strokeWidth="1.4" strokeLinecap="round" opacity="0.65" />
            <line x1="19" y1="14" x2="18.5" y2="23" stroke={tone === 'dark' ? '#F5C76A' : '#3B2511'} strokeWidth="1.4" strokeLinecap="round" opacity="0.65" />
            {/* Small alert dot */}
            <circle cx="23.5" cy="8.5" r="4" fill={`url(#${gRed})`} stroke="#FFE2E4" strokeWidth="0.7" />
            <path d="M23.5 6.8V8.8M23.5 10.2V10.4" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round" />
          </>
        );

      case 'chart':
        return (
          <>
            <ellipse cx="16" cy="27.8" rx="11" ry="2.1" fill={`url(#${gShadow})`} />
            <rect x="6" y="17" width="5.2" height="9.2" rx="1.4" fill={`url(#${gMain})`} className="chart-bar bar-1" />
            <rect x="13.4" y="12" width="5.2" height="14.2" rx="1.4" fill={`url(#${gMain})`} className="chart-bar bar-2" />
            <rect x="20.8" y="6.8" width="5.2" height="19.4" rx="1.4" fill={`url(#${gGreen})`} className="chart-bar bar-3" />
            <path d="M6.5 13.5L13.5 8.5L18.5 10.8L25 4.8" stroke="#FFF4CF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </>
        );

      case 'growth':
        return (
          <>
            <ellipse cx="16" cy="27.8" rx="10.5" ry="2" fill={`url(#${gShadow})`} />
            <rect x="6.5" y="18.5" width="4.4" height="7.5" rx="1.2" fill={`url(#${gGreen})`} className="chart-bar bar-1" />
            <rect x="13.2" y="14" width="4.4" height="12" rx="1.2" fill={`url(#${gGreen})`} className="chart-bar bar-2" />
            <rect x="19.9" y="9.5" width="4.4" height="16.5" rx="1.2" fill={`url(#${gGreen})`} className="chart-bar bar-3" />
            <path d="M6 15.5L14 10.5L18.5 12L25.5 5.8M25.5 5.8H21.2M25.5 5.8V10" stroke="#C8FFE1" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </>
        );

      case 'clock':
        return (
          <>
            <ellipse cx="16" cy="28" rx="9.5" ry="2" fill={`url(#${gShadow})`} />
            <circle cx="16" cy="16" r="10.8" fill={`url(#${gMain})`} stroke="#FFF2C6" strokeWidth="0.9" />
            <circle cx="16" cy="16" r="8" fill={tone === 'dark' ? '#24160F' : '#18110C'} />
            <g className="clock-hand">
              <line x1="16" y1="16" x2="16" y2="10.2" stroke="#F5C76A" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="16" y1="16" x2="20.2" y2="17.8" stroke="#FCE2A0" strokeWidth="1.5" strokeLinecap="round" />
            </g>
            <circle cx="16" cy="16" r="1.4" fill="#F5C76A" />
            <path d="M25.5 8.5A12.2 12.2 0 0 1 28 16" stroke="#F5C76A" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            <path d="M24.2 7.5L26 9L24.5 10.8" stroke="#F5C76A" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </>
        );

      case 'ai_import':
        return (
          <>
            <ellipse cx="16" cy="28" rx="11.5" ry="2" fill={`url(#${gShadow})`} />
            {/* Sleek Robot */}
            <rect x="4.5" y="10.5" width="12.5" height="10.5" rx="3.2" fill={`url(#${gMain})`} stroke="#FFF4CF" strokeWidth="0.8" />
            <rect x="6.8" y="13.2" width="7.9" height="4.8" rx="1.6" fill="#0B192C" />
            <circle cx="9.2" cy="15.6" r="1.2" fill="#63C5FF" />
            <circle cx="12.4" cy="15.6" r="1.2" fill="#63C5FF" />
            <line x1="10.7" y1="10.5" x2="10.7" y2="7.2" stroke="#F5C76A" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="10.7" cy="6.2" r="1.6" fill="#63C5FF" />
            <rect x="6.8" y="21.5" width="8" height="4.5" rx="1.5" fill={`url(#${gDark})`} stroke="#D6AD55" strokeWidth="0.6" />
            {/* Glowing Excel Sheet */}
            <g className="ai-paper">
              <rect x="17.5" y="7" width="10.5" height="14.5" rx="2" fill={`url(#${gGreen})`} stroke="#B8FFE0" strokeWidth="0.8" />
              <path d="M20.2 12L24.8 16.6M24.8 12L20.2 16.6" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" />
              <circle cx="19" cy="24" r="1.1" fill="#F5C76A" />
              <circle cx="22.8" cy="24" r="1.1" fill="#63C5FF" />
              <circle cx="26.2" cy="24" r="0.9" fill="#8CF0BE" />
            </g>
          </>
        );

      case 'gear':
        return (
          <>
            <path
              d="M14.2 4.5H17.8L18.5 7.6C19.4 7.9 20.2 8.4 20.9 9L23.9 7.8L25.7 10.9L23.3 13C23.5 13.9 23.5 14.9 23.3 15.8L25.7 17.9L23.9 21L20.9 19.8C20.2 20.4 19.4 20.9 18.5 21.2L17.8 24.3H14.2L13.5 21.2C12.6 20.9 11.8 20.4 11.1 19.8L8.1 21L6.3 17.9L8.7 15.8C8.5 14.9 8.5 13.9 8.7 13L6.3 10.9L8.1 7.8L11.1 9C11.8 8.4 12.6 7.9 13.5 7.6L14.2 4.5Z"
              transform="translate(0, 1.5)"
              fill={`url(#${gMain})`}
              stroke="#FFF2C6"
              strokeWidth="0.7"
            />
            <circle cx="16" cy="16" r="4.5" fill={tone === 'dark' ? '#24160F' : '#140E0B'} stroke="#F5C76A" strokeWidth="1" />
          </>
        );

      case 'bulb':
        return (
          <>
            <circle cx="16" cy="13.5" r="10.5" fill="#F5C76A" opacity="0.18" />
            <path
              d="M16 4.8C11.2 4.8 7.5 8.5 7.5 13.1C7.5 16.3 9.2 18.8 11.5 20.3C12 20.6 12.3 21.2 12.3 21.8V22.5H19.7V21.8C19.7 21.2 20 20.6 20.5 20.3C22.8 18.8 24.5 16.3 24.5 13.1C24.5 8.5 20.8 4.8 16 4.8Z"
              fill={`url(#${gMain})`}
              stroke="#FFF6D6"
              strokeWidth="0.8"
            />
            <ellipse cx="13" cy="10.2" rx="2.4" ry="3.2" transform="rotate(-24 13 10.2)" fill={`url(#${gGlass})`} />
            <rect x="12.2" y="23" width="7.6" height="2.4" rx="1" fill="#8C6220" />
            <rect x="13.2" y="25.6" width="5.6" height="2.2" rx="1" fill="#593C14" />
          </>
        );

      case 'ai_chip':
        return (
          <>
            {/* Gold Pins */}
            <path d="M11 3.8V7.2M16 3.8V7.2M21 3.8V7.2M11 24.8V28.2M16 24.8V28.2M21 24.8V28.2M3.8 11H7.2M3.8 16H7.2M3.8 21H7.2M24.8 11H28.2M24.8 16H28.2M24.8 21H28.2" stroke="#F5C76A" strokeWidth="1.6" strokeLinecap="round" />
            <rect x="7" y="7" width="18" height="18" rx="3.5" fill="#0B0B0B" stroke="#F5C76A" strokeWidth="1.2" />
            <rect x="9.6" y="9.6" width="12.8" height="12.8" rx="2" fill={`url(#${gBlue})`} stroke="#BCE6FF" strokeWidth="0.8" />
            <text
              x="16"
              y="18.6"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.2"
              fontWeight="800"
              fontFamily="IBM Plex Mono, monospace"
            >
              AI
            </text>
          </>
        );

      case 'warning':
        return (
          <>
            <ellipse cx="16" cy="27.8" rx="10" ry="2" fill={`url(#${gShadow})`} />
            <path
              d="M14.3 6.2C15 4.9 17 4.9 17.7 6.2L26.8 22.8C27.5 24.1 26.6 25.8 25.1 25.8H6.9C5.4 25.8 4.5 24.1 5.2 22.8L14.3 6.2Z"
              fill={`url(#${gRed})`}
              stroke="#FFD1D4"
              strokeWidth="0.9"
            />
            <rect x="14.9" y="11.2" width="2.2" height="7.5" rx="1.1" fill="#FFFFFF" />
            <circle cx="16" cy="21.8" r="1.35" fill="#FFFFFF" />
          </>
        );

      case 'recipes':
        return (
          <>
            <ellipse cx="16" cy="28" rx="10" ry="2" fill={`url(#${gShadow})`} />
            <rect x="6" y="5.5" width="20" height="21" rx="2.8" fill={`url(#${gMain})`} stroke="#FFF1C4" strokeWidth="0.7" />
            <rect x="9.2" y="5.5" width="1.6" height="21" fill="#6E4C1B" opacity="0.6" />
            <circle cx="18" cy="14.5" r="4" fill={tone === 'dark' ? '#24160F' : '#18110C'} />
            <path d="M16 14.5H20M18 12.5V16.5" stroke="#F5C76A" strokeWidth="1.4" strokeLinecap="round" />
            <rect x="13.5" y="21" width="9" height="1.8" rx="0.9" fill={tone === 'dark' ? '#F5C76A' : '#3B2511'} opacity="0.75" />
          </>
        );

      case 'sales':
        return (
          <>
            <ellipse cx="16" cy="28" rx="9" ry="2" fill={`url(#${gShadow})`} />
            <path d="M9 12H23L21.5 25C21.4 26 20.5 26.8 19.5 26.8H12.5C11.5 26.8 10.6 26 10.5 25L9 12Z" fill={`url(#${gMain})`} stroke="#FFF2C6" strokeWidth="0.7" />
            <path d="M7.5 11.2H24.5V13.8H7.5Z" rx="1" fill={`url(#${gLight})`} />
            <path d="M13 8.8C13 6.8 14.5 6.8 14.5 4.8M18 8.8C18 6.8 19.5 6.8 19.5 4.8" stroke="#FCE2A0" strokeWidth="1.5" strokeLinecap="round" fill="none" />
          </>
        );

      case 'transfer':
        return (
          <>
            <rect x="4.5" y="7" width="23" height="18" rx="4" fill={`url(#${gDark})`} stroke="#F5C76A" strokeWidth="0.9" />
            <path d="M10 13H21.5M21.5 13L18.5 10M21.5 13L18.5 16" stroke="#FCE2A0" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <path d="M22 19.5H10.5M10.5 19.5L13.5 16.5M10.5 19.5L13.5 22.5" stroke="#7AE8B4" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </>
        );

      case 'shifts':
        return (
          <>
            <circle cx="16" cy="16" r="11" fill={`url(#${gMain})`} stroke="#FFF2C6" strokeWidth="0.8" />
            <path d="M16 5A11 11 0 0 1 16 27Z" fill="#18120E" />
            <circle cx="11.5" cy="16" r="3" fill="#FFF3C2" />
            <path d="M21 12.2A4 4 0 1 0 21 19.8A3.1 3.1 0 1 1 21 12.2Z" fill="#62E8A2" />
          </>
        );

      case 'alerts':
        return (
          <>
            <ellipse cx="16" cy="27.8" rx="8.5" ry="2" fill={`url(#${gShadow})`} />
            <path d="M16 5.5C11.4 5.5 8.5 9 8.5 13.5V19.5L6 22.5H26L23.5 19.5V13.5C23.5 9 20.6 5.5 16 5.5Z" fill={`url(#${gMain})`} stroke="#FFF1C4" strokeWidth="0.8" />
            <circle cx="16" cy="25.2" r="2.2" fill="#8C6220" />
            <circle cx="22.8" cy="8.5" r="3.6" fill={`url(#${gRed})`} stroke="#FFFFFF" strokeWidth="0.8" />
          </>
        );

      case 'backup':
        return (
          <>
            <ellipse cx="16" cy="27.8" rx="10.5" ry="2" fill={`url(#${gShadow})`} />
            <ellipse cx="16" cy="9.2" rx="9.5" ry="3.6" fill={`url(#${gLight})`} stroke="#FFF1C4" strokeWidth="0.7" />
            <path d="M6.5 9.2V22.8C6.5 24.8 10.8 26.4 16 26.4C21.2 26.4 25.5 24.8 25.5 22.8V9.2" fill={`url(#${gMain})`} />
            <path d="M6.5 15.8C6.5 17.8 10.8 19.4 16 19.4C21.2 19.4 25.5 17.8 25.5 15.8" fill="none" stroke="#FFF4CF" strokeWidth="0.8" opacity="0.65" />
          </>
        );

      case 'plus':
        return (
          <>
            <circle cx="16" cy="16" r="11" fill={`url(#${gMain})`} stroke="#FFF3CC" strokeWidth="0.8" />
            <path d="M16 10V22M10 16H22" stroke={tone === 'dark' ? '#F5C76A' : '#1B110A'} strokeWidth="2.8" strokeLinecap="round" />
          </>
        );
    }
  };

  const animClass =
    name === 'home'
      ? 'icon3d-home'
      : name === 'box'
        ? 'icon3d-box'
        : name === 'invoice'
          ? 'icon3d-invoice'
          : name === 'cart'
            ? 'icon3d-cart'
            : name === 'clipboard'
              ? 'icon3d-clipboard'
              : name === 'trash'
                ? 'icon3d-trash'
                : name === 'chart' || name === 'growth'
                  ? 'icon3d-chart'
                  : name === 'clock'
                    ? 'icon3d-clock'
                    : name === 'ai_import'
                      ? 'icon3d-ai'
                      : name === 'gear'
                        ? 'icon3d-gear'
                        : name === 'bulb'
                          ? 'icon3d-bulb'
                          : name === 'ai_chip'
                            ? 'icon3d-chip'
                            : name === 'plus'
                              ? 'icon3d-plus'
                              : '';

  return (
    <span className={`icon3d-wrap ${animClass} ${className}`} style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {defs}
        {renderGlyph()}
      </svg>
    </span>
  );
}

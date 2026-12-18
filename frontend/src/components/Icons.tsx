import React from "react";

interface IconProps {
  className?: string;
  size?: number;
}

/** Signature geometric dot-matrix Nothing-style brand mark (zero emojis!) */
export const BrandMark: React.FC<IconProps> = ({ className = "", size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <rect width="28" height="28" rx="8" fill="#181817" />
    <circle cx="9" cy="9" r="2.1" fill="#F8F8F5" />
    <circle cx="14" cy="9" r="1.4" fill="#6E6E68" />
    <circle cx="19" cy="9" r="2.1" fill="#F8F8F5" />
    <circle cx="9" cy="14" r="1.4" fill="#6E6E68" />
    <circle cx="14" cy="14" r="2.5" fill="#E7F72E" />
    <circle cx="19" cy="14" r="1.4" fill="#6E6E68" />
    <circle cx="9" cy="19" r="2.1" fill="#F8F8F5" />
    <circle cx="14" cy="19" r="1.4" fill="#6E6E68" />
    <circle cx="19" cy="19" r="2.1" fill="#F8F8F5" />
    <path d="M10.8 10.6L12.6 12.4M15.4 15.6L17.2 17.4" stroke="#E7F72E" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const IconCompass: React.FC<IconProps> = ({ className = "", size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <circle cx="10" cy="10" r="7.2" stroke="currentColor" strokeWidth="1.5" />
    <path d="M12.8 7.2L11.2 11.2L7.2 12.8L8.8 8.8L12.8 7.2Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

export const IconRoute: React.FC<IconProps> = ({ className = "", size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <circle cx="5" cy="15" r="2.2" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="15" cy="5" r="2.2" stroke="currentColor" strokeWidth="1.5" />
    <path d="M7.2 15H8.8C10.1 15 10.6 14.1 10.6 12.6V7.4C10.6 5.9 11.2 5 12.8 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const IconCpu: React.FC<IconProps> = ({ className = "", size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <rect x="5" y="5" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
    <rect x="8.2" y="8.2" width="3.6" height="3.6" rx="0.8" fill="currentColor" />
    <path d="M8 2.5V5M12 2.5V5M8 15V17.5M12 15V17.5M2.5 8H5M2.5 12H5M15 8H17.5M15 12H17.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const IconManifest: React.FC<IconProps> = ({ className = "", size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="3" width="12" height="14" rx="2.2" stroke="currentColor" strokeWidth="1.5" />
    <path d="M7 7H13M7 10H13M7 13H10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const IconEye: React.FC<IconProps> = ({ className = "", size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M2.2 10C3.8 6.8 6.6 5 10 5C13.4 5 16.2 6.8 17.8 10C16.2 13.2 13.4 15 10 15C6.6 15 3.8 13.2 2.2 10Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <circle cx="10" cy="10" r="2.3" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const IconCheck: React.FC<IconProps> = ({ className = "", size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path d="M3.4 8.3L6.4 11.3L12.6 5.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconAlert: React.FC<IconProps> = ({ className = "", size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path d="M8 2.4L14.2 13.2H1.8L8 2.4Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M8 6.2V9.3M8 11.3H8.01" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const IconArrowRight: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path d="M3 8H13M9 4L13 8L9 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconSpark: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M10 2.5L11.8 8.2L17.5 10L11.8 11.8L10 17.5L8.2 11.8L2.5 10L8.2 8.2L10 2.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

export const IconTruck: React.FC<IconProps> = ({ className = "", size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <rect x="2.5" y="5" width="9.5" height="8" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
    <path d="M12 8H15.2L17.5 10.6V13H12V8Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <circle cx="6.2" cy="14.2" r="1.6" fill="var(--surface)" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="14.5" cy="14.2" r="1.6" fill="var(--surface)" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);

export const IconBolt: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M11 2.5L4.5 11H10L9 17.5L15.5 9H10L11 2.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

export const IconCloud: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M6.2 14H14.5C16.2 14 17.5 12.8 17.5 11.2C17.5 9.7 16.4 8.5 14.9 8.4C14.5 5.9 12.4 4.2 9.9 4.2C7.4 4.2 5.4 5.9 4.9 8.2C3.5 8.5 2.5 9.7 2.5 11.1C2.5 12.7 3.9 14 6.2 14Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M7.5 16.2L6.8 17.6M11 16.2L10.3 17.6M14.5 16.2L13.8 17.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const IconUpload: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M10 13V4M6.5 7.5L10 4L13.5 7.5M3.5 14V15.5C3.5 16.3 4.2 17 5 17H15C15.8 17 16.5 16.3 16.5 15.5V14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconDownload: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M10 3.5V12.5M6.5 9L10 12.5L13.5 9M3.5 14V15.5C3.5 16.3 4.2 17 5 17H15C15.8 17 16.5 16.3 16.5 15.5V14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconQr: React.FC<IconProps> = ({ className = "", size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <rect x="3" y="3" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.4" />
    <rect x="11.5" y="3" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.4" />
    <rect x="3" y="11.5" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.4" />
    <rect x="11.5" y="11.5" width="2.2" height="2.2" fill="currentColor" />
    <rect x="14.8" y="11.5" width="2.2" height="2.2" fill="currentColor" />
    <rect x="11.5" y="14.8" width="2.2" height="2.2" fill="currentColor" />
    <rect x="14.8" y="14.8" width="2.2" height="2.2" fill="currentColor" />
  </svg>
);

export const IconSnowflake: React.FC<IconProps> = ({ className = "", size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path d="M8 1.5V14.5M1.5 8H14.5M3.4 3.4L12.6 12.6M12.6 3.4L3.4 12.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const IconShieldCheck: React.FC<IconProps> = ({ className = "", size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M10 2.5L16.2 5V9.8C16.2 13.7 13.6 16.5 10 17.8C6.4 16.5 3.8 13.7 3.8 9.8V5L10 2.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M7.2 10.1L9.2 12.1L13.1 8.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconClock: React.FC<IconProps> = ({ className = "", size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
    <circle cx="9" cy="9" r="6.8" stroke="currentColor" strokeWidth="1.5" />
    <path d="M9 5.3V9L11.6 10.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconPlus: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const IconPrinter: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M5.5 7V3.5H14.5V7M5.5 14H4C3.2 14 2.5 13.3 2.5 12.5V8.5C2.5 7.7 3.2 7 4 7H16C16.8 7 17.5 7.7 17.5 8.5V12.5C17.5 13.3 16.8 14 16 14H14.5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <rect x="5.5" y="11.5" width="9" height="5" rx="0.8" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const IconLoader: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={`spin-slow ${className}`} aria-hidden="true">
    <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.8" strokeOpacity="0.22" />
    <path d="M17 10A7 7 0 0 0 10 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const IconLayers: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M10 3L17 6.8L10 10.6L3 6.8L10 3Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M3 10.2L10 14L17 10.2M3 13.5L10 17.3L17 13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconBuilding: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="3" width="12" height="14" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
    <path d="M7.5 6.5H8.8M11.2 6.5H12.5M7.5 9.8H8.8M11.2 9.8H12.5M8.5 17V13.2H11.5V17" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const IconCube: React.FC<IconProps> = ({ className = "", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <path d="M10 2.5L16.5 6.2V13.8L10 17.5L3.5 13.8V6.2L10 2.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M3.5 6.2L10 9.9L16.5 6.2M10 9.9V17.5" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);

export const IconMaximize: React.FC<IconProps> = ({ className = "", size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
    <path d="M3 7V3H7M11 3H15V7M15 11V15H11M7 15H3V11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconMinimize: React.FC<IconProps> = ({ className = "", size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
    <path d="M7 3V7H3M11 7H15M11 3V7M3 11H7V15M15 11H11V15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconOrbit: React.FC<IconProps> = ({ className = "", size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
    <ellipse cx="9" cy="9" rx="6.8" ry="3.2" stroke="currentColor" strokeWidth="1.4" transform="rotate(-22 9 9)" />
    <circle cx="9" cy="9" r="1.8" fill="currentColor" />
    <circle cx="14.5" cy="6.6" r="1.4" fill="currentColor" />
  </svg>
);

export const IconMinus: React.FC<IconProps> = ({ className = "", size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path d="M3 8H13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const IconReset: React.FC<IconProps> = ({ className = "", size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
    <path d="M3.5 9A5.5 5.5 0 1 0 5.3 4.9L3.5 6.5M3.5 3.3V6.5H6.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Deterministic bespoke mini-QR SVG for Proof-of-Delivery manifest cards */
export const MiniQrSvg: React.FC<{ seed: string; size?: number; inverted?: boolean }> = ({
  seed,
  size = 56,
  inverted = false,
}) => {
  const n = 11;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const cells: { x: number; y: number }[] = [];
  const isFinder = (r: number, c: number) =>
    (r < 3 && c < 3) || (r < 3 && c >= n - 3) || (r >= n - 3 && c < 3);

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (isFinder(r, c)) {
        const lr = r >= n - 3 ? r - (n - 3) : r;
        const lc = c >= n - 3 ? c - (n - 3) : c;
        if (lr === 0 || lr === 2 || lc === 0 || lc === 2 || (lr === 1 && lc === 1)) {
          cells.push({ x: c, y: r });
        }
        continue;
      }
      hash ^= r * 31 + c * 17;
      hash = Math.imul(hash, 16777619);
      if ((hash >>> 0) % 100 < 52) {
        cells.push({ x: c, y: r });
      }
    }
  }
  const fg = inverted ? "#E7F72E" : "#181817";
  const bg = inverted ? "#181817" : "#FFFFFF";
  return (
    <svg width={size} height={size} viewBox={`-1 -1 ${n + 2} ${n + 2}`} className="rounded-lg shrink-0" aria-hidden="true">
      <rect x="-1" y="-1" width={n + 2} height={n + 2} rx="1.4" fill={bg} stroke={inverted ? "#3A3A37" : "#DCDCD4"} strokeWidth="0.3" />
      {cells.map((pt, i) => (
        <rect key={i} x={pt.x + 0.08} y={pt.y + 0.08} width="0.84" height="0.84" rx="0.22" fill={fg} />
      ))}
    </svg>
  );
};

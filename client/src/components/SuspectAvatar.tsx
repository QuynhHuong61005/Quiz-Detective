import React from 'react';
import type { Suspect } from '@shared/types';

const SKIN_TONES = ['#F3C9A8', '#E9B996', '#F6D5B8', '#E0AD86', '#F1C6A3', '#E8B68E'];
const HAIR_COLORS = ['#1F2937', '#3E2723', '#4E342E', '#263238', '#5D4037', '#1B263B'];

function hashKey(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * Renders a crisp, friendly bespoke SVG portrait for each of the 24 suspects
 * using their avatarKey, color, and role props (glasses, scarf, cap, headphones, lab coat, bow tie).
 */
export function SuspectAvatar({
  suspect,
  size = 64,
  eliminated = false,
}: {
  suspect: Pick<Suspect, 'id' | 'name' | 'avatarKey' | 'color' | 'attributes'>;
  size?: number;
  eliminated?: boolean;
}) {
  const h = hashKey(suspect.avatarKey || suspect.id);
  const skin = SKIN_TONES[h % SKIN_TONES.length];
  const hair = HAIR_COLORS[(h >> 3) % HAIR_COLORS.length];
  const isFemale = /cô|chị|bạn.*(anh|thư|hà|linh|nhi|trâm|duyên|hân|vy)/i.test(suspect.name);
  const attrStr = JSON.stringify(suspect.attributes || {}).toLowerCase();

  const hasGlasses = attrStr.includes('kính');
  const hasCap = attrStr.includes('mũ');
  const hasHeadphones = attrStr.includes('tai nghe');
  const hasScarf = attrStr.includes('khăn');
  const hasBowTie = attrStr.includes('nơ');
  const hasBlouse = attrStr.includes('blouse');
  const hasLanyard = attrStr.includes('thẻ đeo');

  const coatColor = hasBlouse ? '#F8FAFC' : suspect.color || '#1B2A4A';
  const bg = eliminated ? '#E5E7EB' : '#FEF3C7';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      className={`rounded-xl border-2 border-navy/15 shrink-0 ${eliminated ? 'grayscale opacity-60' : ''}`}
      aria-label={`Chân dung ${suspect.name}`}
    >
      {/* Background */}
      <rect width="80" height="80" rx="12" fill={bg} />
      <circle cx="40" cy="40" r="32" fill={suspect.color} opacity={eliminated ? 0.08 : 0.14} />

      {/* Shoulders / Coat */}
      <path d="M12 80 C14 58, 28 52, 40 52 C52 52, 66 58, 68 80 Z" fill={coatColor} stroke="#1B2A4A" strokeWidth="2" />
      <path d="M31 53 L40 65 L49 53" fill="#FFFDF8" />

      {/* Scarf / Bow tie / Lanyard */}
      {hasScarf && (
        <path d="M26 53 Q40 62 54 53 L52 61 Q40 67 28 61 Z" fill="#F59E0B" stroke="#92400E" strokeWidth="1.5" />
      )}
      {hasBowTie && (
        <g transform="translate(40,59)">
          <polygon points="0,0 -8,-4 -8,4" fill="#B91C1C" />
          <polygon points="0,0 8,-4 8,4" fill="#B91C1C" />
          <circle r="2.2" fill="#7F1D1D" />
        </g>
      )}
      {hasLanyard && (
        <path d="M33 53 L40 70 L47 53" fill="none" stroke="#B91C1C" strokeWidth="2.5" />
      )}

      {/* Neck */}
      <rect x="35" y="45" width="10" height="10" rx="3" fill={skin} />

      {/* Back Hair (female) */}
      {isFemale && (
        <path d="M20 34 C19 18, 61 18, 60 34 L62 50 C57 52, 54 48, 52 44 L28 44 C26 48, 23 52, 18 50 Z" fill={hair} />
      )}

      {/* Head */}
      <ellipse cx="40" cy="34" rx="16" ry="17.5" fill={skin} stroke="#1B2A4A" strokeWidth="1.8" />

      {/* Hair top */}
      {!hasCap && (
        <path
          d={
            isFemale
              ? 'M23 30 C23 14, 57 14, 57 30 C52 24, 46 21, 38 22 C31 23, 27 26, 23 30 Z'
              : 'M24 29 C24 14, 56 14, 56 29 C53 23, 45 20, 35 22 C29 23, 26 26, 24 29 Z'
          }
          fill={hair}
        />
      )}

      {/* Cap */}
      {hasCap && (
        <g>
          <path d="M23 26 C24 13, 56 13, 57 26 Z" fill="#1B2A4A" />
          <path d="M21 26 L61 26 C61 29, 25 29, 21 26 Z" fill="#0F172A" />
        </g>
      )}

      {/* Headphones */}
      {hasHeadphones && (
        <g>
          <path d="M22 33 C22 14, 58 14, 58 33" fill="none" stroke="#1B2A4A" strokeWidth="3.5" />
          <rect x="18" y="29" width="6" height="12" rx="3" fill="#D97706" stroke="#1B2A4A" strokeWidth="1.2" />
          <rect x="56" y="29" width="6" height="12" rx="3" fill="#D97706" stroke="#1B2A4A" strokeWidth="1.2" />
        </g>
      )}

      {/* Eyes */}
      <circle cx="34" cy="34" r="2" fill="#1B2A4A" />
      <circle cx="46" cy="34" r="2" fill="#1B2A4A" />

      {/* Glasses */}
      {hasGlasses && (
        <g fill="none" stroke="#1B2A4A" strokeWidth="1.8">
          <circle cx="34" cy="34" r="5" fill="rgba(255,255,255,0.28)" />
          <circle cx="46" cy="34" r="5" fill="rgba(255,255,255,0.28)" />
          <line x1="39" y1="34" x2="41" y2="34" />
        </g>
      )}

      {/* Smile */}
      <path d="M35 42 Q40 46 45 42" fill="none" stroke="#7C2D12" strokeWidth="1.8" strokeLinecap="round" />

      {/* Suspect initials badge if eliminated */}
      {eliminated && (
        <line x1="12" y1="12" x2="68" y2="68" stroke="#B91C1C" strokeWidth="5" strokeLinecap="round" />
      )}
    </svg>
  );
}

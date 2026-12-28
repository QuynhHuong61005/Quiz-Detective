import React from 'react';
import { DETECTIVE_AVATARS } from '@shared/types';

export function DetectiveMiniBadge({ avatarId, size = 36 }: { avatarId: string; size?: number }) {
  const av = DETECTIVE_AVATARS.find((a) => a.id === avatarId) || DETECTIVE_AVATARS[0];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className="shrink-0">
      <circle cx="24" cy="24" r="22" fill="#FFFDF8" stroke={av.coatColor} strokeWidth="2.5" />
      <path d="M10 42 C12 31, 36 31, 38 42 Z" fill={av.coatColor} />
      <circle cx="24" cy="22" r="8.5" fill="#F3C9A8" stroke="#1B2A4A" strokeWidth="1.4" />
      <path d="M12 18 Q24 9 36 18 Z" fill={av.hatColor} />
      <rect x="10" y="16.5" width="28" height="3.5" rx="1.5" fill={av.hatColor} />
      <rect x="15" y="14.5" width="18" height="2" fill={av.accentColor} />
      <circle cx="21" cy="22" r="1.3" fill="#1B2A4A" />
      <circle cx="27" cy="22" r="1.3" fill="#1B2A4A" />
    </svg>
  );
}

export function AvatarPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {DETECTIVE_AVATARS.map((av) => {
        const active = av.id === value;
        return (
          <button
            key={av.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(av.id)}
            className={`p-2 rounded-xl border flex items-center gap-2.5 text-left transition ${
              active
                ? 'border-navy bg-white ring-4 ring-marker'
                : 'border-navy/15 bg-white hover:border-navy/40'
            }`}
          >
            <DetectiveMiniBadge avatarId={av.id} size={40} />
            <span className="text-xs font-bold text-navy leading-tight">
              {av.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

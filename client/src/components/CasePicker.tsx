import React from 'react';
import { Check } from 'lucide-react';
import type { DetectiveCaseData } from '@shared/types';
import { caseCover } from '../lib/covers';

/** Choose a case by its scene; used by solo play and room setup */
export function CasePicker({
  cases,
  value,
  onChange,
}: {
  cases: DetectiveCaseData[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Chọn vụ án">
      {cases.map((c) => {
        const active = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(c.id)}
            className={`rounded-xl overflow-hidden text-left bg-white border transition ${
              active ? 'border-navy ring-4 ring-marker' : 'border-navy/20 hover:border-navy/60'
            }`}
          >
            <div className="relative aspect-[2/1] bg-navy">
              <img src={caseCover(c.slug)} alt="" className="w-full h-full object-cover" />
              {active && (
                <span className="absolute top-2 right-2 w-7 h-7 rounded-full bg-marker text-navy flex items-center justify-center">
                  <Check className="w-4 h-4" strokeWidth={3} />
                </span>
              )}
            </div>
            <div className="p-3">
              <div className="font-display font-bold text-navy text-lg leading-tight">{c.title}</div>
              <div className="text-xs text-slate-600 line-clamp-2 mt-1">{c.summary}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

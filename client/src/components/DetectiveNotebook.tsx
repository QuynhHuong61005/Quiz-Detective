import React from 'react';
import { CheckCircle2, XCircle, FileSearch, Sparkles } from 'lucide-react';
import type { ClueItem, DetectiveCaseData, Suspect } from '@shared/types';
import { SuspectAvatar } from './SuspectAvatar';

interface DetectiveNotebookProps {
  caseData: DetectiveCaseData;
  clues: ClueItem[];
  eliminatedIds: string[];
  onToggleEliminate: (suspectId: string) => void;
  suspectStatements?: Record<string, string>;
  selectionMode?: boolean;
  selectedSuspectId?: string | null;
  onSelectSuspect?: (suspectId: string) => void;
}

export function DetectiveNotebook({
  caseData,
  clues,
  eliminatedIds,
  onToggleEliminate,
  suspectStatements,
  selectionMode = false,
  selectedSuspectId = null,
  onSelectSuspect,
}: DetectiveNotebookProps) {
  const isClueConflict = (suspect: Suspect): boolean =>
    clues.some((c) => {
      if (c.kind === 'CONTRADICTION') return false;
      const val = suspect.attributes?.[c.attrKey];
      return c.kind === 'POSITIVE' ? val !== c.value : val === c.value;
    });

  return (
    <div className="space-y-5">
      {/* Collected clues panel */}
      <section className="dossier-card p-4 bg-amberx-light/40 border-amberx/35">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="font-display font-bold text-navy flex items-center gap-2 text-base">
            <FileSearch className="w-5 h-5 text-amberx" />
            Manh mối đã thu thập ({clues.length})
          </h3>
          <span className="text-xs font-semibold text-amber-800 bg-amberx-light px-2.5 py-0.5 rounded-full border border-amberx/30">
            Vụ án: {caseData.title}
          </span>
        </div>

        {clues.length === 0 ? (
          <p className="text-sm text-slate-600 italic">
            Chưa có manh mối nào. Trả lời đúng câu hỏi để mở thêm bằng chứng loại trừ nghi phạm!
          </p>
        ) : (
          <ul className="space-y-2">
            {clues.map((c, idx) => (
              <li
                key={c.id}
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-sm ${
                  c.kind === 'CONTRADICTION'
                    ? 'bg-red-100 border-stamp text-red-950 font-bold'
                    : c.kind === 'POSITIVE'
                      ? 'bg-clue-light/60 border-clue/30 text-teal-950'
                      : 'bg-stamp-light/50 border-stamp/25 text-red-950'
                }`}
              >
                {c.kind === 'POSITIVE' ? (
                  <CheckCircle2 className="w-4 h-4 text-clue shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-stamp shrink-0 mt-0.5" />
                )}
                <div>
                  <span className="font-extrabold mr-1.5">
                    #{idx + 1} [{c.sourceTag || c.attrLabel}]:
                  </span>
                  <span>{c.text}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Suspects grid */}
      <section>
        <div className="flex items-center justify-between mb-2.5 gap-2 flex-wrap">
          <h3 className="font-display font-bold text-navy text-base flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-navy" />
            Hồ sơ {caseData.suspects.length} nghi phạm
          </h3>
          <span className="text-xs text-slate-500">
            {selectionMode
              ? 'Chạm vào nghi phạm bạn buộc tội là thủ phạm!'
              : 'Chạm vào thẻ để đóng dấu LOẠI TRỪ / bỏ loại trừ'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {caseData.suspects.map((s) => {
            const isEliminated = eliminatedIds.includes(s.id);
            const conflict = isClueConflict(s);
            const isSelected = selectedSuspectId === s.id;

            return (
              <div
                key={s.id}
                onClick={() => {
                  if (selectionMode && onSelectSuspect) onSelectSuspect(s.id);
                  else onToggleEliminate(s.id);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (selectionMode && onSelectSuspect) onSelectSuspect(s.id);
                    else onToggleEliminate(s.id);
                  }
                }}
                className={`relative dossier-card p-3 cursor-pointer transition select-none text-left ${
                  isSelected
                    ? '!border-stamp ring-4 ring-stamp/25 bg-stamp-light/40'
                    : isEliminated
                      ? 'bg-slate-100/90 border-slate-300 opacity-75'
                      : 'hover:border-amberx/60 hover:-translate-y-0.5'
                }`}
              >
                {isEliminated && !selectionMode && (
                  <div className="eliminated-stamp absolute top-3 right-3 px-2 py-0.5 text-[11px] font-black rounded pointer-events-none z-10">
                    LOẠI TRỪ
                  </div>
                )}

                {selectionMode && isSelected && (
                  <div className="absolute top-2.5 right-2.5 bg-stamp text-white text-[11px] font-extrabold px-2 py-0.5 rounded-full">
                    ĐÃ CHỌN
                  </div>
                )}

                <div className="flex items-center gap-3 mb-2.5">
                  <SuspectAvatar suspect={s} size={56} eliminated={isEliminated && !selectionMode} />
                  <div className="min-w-0">
                    <div className="font-bold text-navy truncate">{s.name}</div>
                    <div className="text-xs text-slate-600 truncate">{s.role}</div>
                    {clues.length > 0 && (
                      <div
                        className={`mt-1 inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          conflict
                            ? 'bg-stamp-light text-stamp'
                            : 'bg-clue-light text-clue'
                        }`}
                      >
                        {conflict ? '≠ Trái manh mối' : '✓ Khớp manh mối'}
                      </div>
                    )}
                  </div>
                </div>

                {suspectStatements?.[s.id] && (
                  <p className="text-[11px] italic text-slate-700 bg-paper-dark/50 rounded-lg p-2 mb-2 leading-snug">
                    “{suspectStatements[s.id]}”
                  </p>
                )}

                <dl className="space-y-1 text-xs border-t border-navy/10 pt-2">
                  {caseData.attributes.map((attr) => {
                    const val = s.attributes[attr.key];
                    const posMatch = clues.some(
                      (c) => c.attrKey === attr.key && c.kind === 'POSITIVE' && c.value === val,
                    );
                    const negHit = clues.some(
                      (c) =>
                        c.attrKey === attr.key &&
                        ((c.kind === 'NEGATIVE' && c.value === val) ||
                          (c.kind === 'POSITIVE' && c.value !== val)),
                    );
                    return (
                      <div key={attr.key} className="flex items-start justify-between gap-2">
                        <dt className="text-slate-500 shrink-0">{attr.label}:</dt>
                        <dd
                          className={`text-right font-semibold ${
                            posMatch
                              ? 'text-clue font-extrabold'
                              : negHit
                                ? 'text-stamp line-through'
                                : 'text-ink'
                          }`}
                        >
                          {val}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

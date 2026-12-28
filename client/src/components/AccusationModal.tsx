import React, { useState } from 'react';
import { X, Scale, AlertTriangle, ArrowLeft } from 'lucide-react';
import type { AccusationEvidenceOption, ClueItem, DetectiveCaseData } from '@shared/types';
import { SuspectAvatar } from './SuspectAvatar';

interface AccusationModalProps {
  caseData: DetectiveCaseData;
  suspectStatements: Record<string, string>;
  evidenceOptions: AccusationEvidenceOption[];
  clues: ClueItem[];
  onClose: () => void;
  onConfirm: (suspectId: string, evidenceId: string) => void;
}

export function AccusationModal({
  caseData,
  suspectStatements,
  evidenceOptions,
  clues,
  onClose,
  onConfirm,
}: AccusationModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [suspectId, setSuspectId] = useState<string>('');
  const [evidenceId, setEvidenceId] = useState<string>('');

  const chosenSuspect = caseData.suspects.find((s) => s.id === suspectId);

  return (
    <div className="fixed inset-0 z-50 bg-navy/70 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="dossier-card w-full max-w-3xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 bg-paper space-y-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="stamp-badge bg-stamp-light text-stamp border-stamp/35 mb-1">
              <Scale className="w-3.5 h-3.5" /> Bàn Kết Luận • Bước {step}/2
            </span>
            <h2 className="font-display font-black text-navy text-2xl">
              {step === 1 ? 'Bước 1: Ai là thủ phạm?' : 'Bước 2: Bằng chứng vạch trần lời nói dối?'}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-paper-dark">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-amberx-light/60 border border-amberx/40 text-xs font-bold text-amber-950 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amberx" />
          Chỉ được buộc tội 1 lần! Đúng cả Thủ phạm VÀ Bằng chứng sẽ xếp nhóm chiến thắng theo tốc độ nhanh nhất!
        </div>

        {step === 1 ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {caseData.suspects.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSuspectId(s.id)}
                  className={`p-3 rounded-xl border-2 text-left transition flex items-start gap-3 ${
                    suspectId === s.id
                      ? 'border-stamp bg-stamp-light/40 ring-2 ring-stamp/30'
                      : 'border-navy/15 bg-white hover:border-navy/40'
                  }`}
                >
                  <SuspectAvatar suspect={s} size={50} />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-navy text-sm">{s.name}</div>
                    <div className="text-[11px] text-slate-500">{s.role}</div>
                    <div className="text-[11px] italic text-slate-600 mt-1 line-clamp-2">
                      “{suspectStatements[s.id] || s.truthStatement || s.alibi}”
                    </div>
                  </div>
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="btn-outline">Quay lại bản đồ</button>
              <button
                type="button"
                disabled={!suspectId}
                onClick={() => setStep(2)}
                className="btn-stamp"
              >
                Tiếp theo: Chọn bằng chứng →
              </button>
            </div>
          </>
        ) : (
          <>
            {chosenSuspect && (
              <div className="p-3 rounded-xl bg-navy text-white flex items-center gap-3">
                <SuspectAvatar suspect={chosenSuspect} size={44} />
                <div className="text-xs">
                  <div>
                    Bạn đang buộc tội: <strong className="text-amberx">{chosenSuspect.name}</strong>
                  </div>
                  <div className="italic text-slate-200 mt-0.5">
                    Lời khai: “{suspectStatements[chosenSuspect.id] || chosenSuspect.alibi}”
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {evidenceOptions.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setEvidenceId(ev.id)}
                  className={`w-full p-3.5 rounded-xl border-2 text-left transition ${
                    evidenceId === ev.id
                      ? 'border-clue bg-clue-light/50 ring-2 ring-clue/30'
                      : 'border-navy/15 bg-white hover:border-navy/40'
                  }`}
                >
                  <div className="font-bold text-navy text-sm">{ev.label}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{ev.description}</div>
                </button>
              ))}
            </div>

            {clues.some((c) => c.kind === 'CONTRADICTION') && (
              <div className="text-xs text-clue font-bold">
                Gợi ý từ Sổ tay: Bạn đã tìm thấy bằng chứng mâu thuẫn! Hãy kiểm tra lại trong Sổ tay nếu cần.
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => setStep(1)} className="btn-outline">
                <ArrowLeft className="w-4 h-4" /> Đổi nghi phạm
              </button>
              <button
                type="button"
                disabled={!evidenceId}
                onClick={() => onConfirm(suspectId, evidenceId)}
                className="btn-stamp"
              >
                Xác nhận Phá Án!
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

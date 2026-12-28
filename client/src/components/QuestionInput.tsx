import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  Square,
  Circle,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  GripVertical,
  Send,
  Triangle,
  Diamond,
  Hexagon,
  Star,
} from 'lucide-react';
import type { MagnifierHint, PublicQuestionData } from '@shared/types';
import { MathText } from './MathText';

const OPTION_STYLES = [
  { bg: 'bg-[#FFF7ED]', border: 'border-[#EA580C]/40', badge: 'bg-[#EA580C]', Icon: Triangle, label: 'A' },
  { bg: 'bg-[#EFF6FF]', border: 'border-[#1D4ED8]/40', badge: 'bg-[#1D4ED8]', Icon: Diamond, label: 'B' },
  { bg: 'bg-[#ECFDF5]', border: 'border-[#047857]/40', badge: 'bg-[#047857]', Icon: Hexagon, label: 'C' },
  { bg: 'bg-[#FEF2F2]', border: 'border-[#B91C1C]/40', badge: 'bg-[#B91C1C]', Icon: Star, label: 'D' },
  { bg: 'bg-[#F5F3FF]', border: 'border-[#6D28D9]/40', badge: 'bg-[#6D28D9]', Icon: Circle, label: 'E' },
  { bg: 'bg-[#FDF4FF]', border: 'border-[#A21CAF]/40', badge: 'bg-[#A21CAF]', Icon: Square, label: 'F' },
];

interface QuestionInputProps {
  question: PublicQuestionData;
  disabled?: boolean;
  magnifierHint?: MagnifierHint | null;
  onSubmit: (answer: string | string[]) => void;
  submittedAnswer?: string | string[] | null;
}

export function QuestionInput({
  question,
  disabled = false,
  magnifierHint = null,
  onSubmit,
  submittedAnswer = null,
}: QuestionInputProps) {
  const [selectedSingle, setSelectedSingle] = useState<string>('');
  const [selectedMulti, setSelectedMulti] = useState<string[]>([]);
  const [shortText, setShortText] = useState<string>('');
  const [orderIds, setOrderIds] = useState<string[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Reset local state when question changes
  useEffect(() => {
    setSelectedSingle('');
    setSelectedMulti([]);
    setShortText('');
    setOrderIds([]);
    setDragIndex(null);
  }, [question.id]);

  // Apply pinned item from magnifier for ORDERING
  useEffect(() => {
    if (
      question.type === 'ORDERING' &&
      magnifierHint?.pinnedOrderItem &&
      !orderIds.includes(magnifierHint.pinnedOrderItem.optionId)
    ) {
      setOrderIds((prev) => [
        magnifierHint.pinnedOrderItem!.optionId,
        ...prev.filter((id) => id !== magnifierHint.pinnedOrderItem!.optionId),
      ]);
    }
  }, [magnifierHint, question.type]);

  const hiddenSet = new Set(magnifierHint?.hiddenOptionIds ?? []);

  if (question.type === 'SINGLE_CHOICE' || question.type === 'TRUE_FALSE') {
    const activeChoice = typeof submittedAnswer === 'string' && submittedAnswer ? submittedAnswer : selectedSingle;
    return (
      <div className={`grid gap-3 ${question.type === 'TRUE_FALSE' ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {question.options.map((opt, idx) => {
          const st = OPTION_STYLES[idx % OPTION_STYLES.length];
          const hidden = hiddenSet.has(opt.id);
          const isPicked = activeChoice === opt.id;
          const Icon = st.Icon;

          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled || hidden}
              onClick={() => {
                setSelectedSingle(opt.id);
                onSubmit(opt.id);
              }}
              className={`relative flex items-center gap-3 p-4 rounded-2xl border-2 text-left transition min-h-[68px] ${
                hidden
                  ? 'opacity-30 line-through bg-slate-100 border-slate-200 cursor-not-allowed'
                  : isPicked
                    ? 'bg-navy text-white border-navy shadow-dossier ring-4 ring-amberx/40'
                    : `${st.bg} ${st.border} hover:brightness-95 active:translate-y-[1px] text-ink`
              }`}
            >
              <span
                className={`w-9 h-9 rounded-xl flex items-center justify-center text-white font-black shrink-0 ${
                  isPicked ? 'bg-amberx' : st.badge
                }`}
              >
                {question.type === 'TRUE_FALSE' ? (
                  opt.id === 'true' ? '✓' : '✕'
                ) : (
                  <Icon className="w-4 h-4" />
                )}
              </span>
              <span className="font-semibold text-base leading-snug flex-1">
                <MathText text={opt.text} />
              </span>
              {isPicked && <CheckCircle2 className="w-5 h-5 text-amberx shrink-0" />}
            </button>
          );
        })}
      </div>
    );
  }

  if (question.type === 'MULTI_CHOICE') {
    const activeSet = new Set(
      Array.isArray(submittedAnswer) && submittedAnswer.length > 0 ? submittedAnswer : selectedMulti,
    );
    const toggle = (id: string) => {
      if (disabled || hiddenSet.has(id)) return;
      setSelectedMulti((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
      );
    };
    return (
      <div className="space-y-4">
        <p className="text-xs font-bold uppercase tracking-wide text-clue bg-clue-light/60 px-3 py-1.5 rounded-lg inline-block">
          Chọn TẤT CẢ đáp án đúng rồi bấm Gửi
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {question.options.map((opt, idx) => {
            const st = OPTION_STYLES[idx % OPTION_STYLES.length];
            const hidden = hiddenSet.has(opt.id);
            const checked = activeSet.has(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled || hidden}
                onClick={() => toggle(opt.id)}
                className={`flex items-center gap-3 p-4 rounded-2xl border-2 text-left transition min-h-[64px] ${
                  hidden
                    ? 'opacity-30 line-through bg-slate-100 border-slate-200 cursor-not-allowed'
                    : checked
                      ? 'bg-navy text-white border-navy ring-4 ring-amberx/35'
                      : `${st.bg} ${st.border} text-ink hover:brightness-95`
                }`}
              >
                {checked ? (
                  <CheckSquare className="w-6 h-6 text-amberx shrink-0" />
                ) : (
                  <Square className="w-6 h-6 text-navy/40 shrink-0" />
                )}
                <span className="font-semibold text-base flex-1">
                  <MathText text={opt.text} />
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={disabled || selectedMulti.length === 0}
          onClick={() => onSubmit(selectedMulti)}
          className="btn-amber w-full sm:w-auto"
        >
          <Send className="w-4 h-4" />
          Gửi đáp án đã chọn ({selectedMulti.length})
        </button>
      </div>
    );
  }

  if (question.type === 'SHORT_ANSWER') {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (disabled || !shortText.trim()) return;
          onSubmit(shortText.trim());
        }}
        className="space-y-3"
      >
        {magnifierHint?.shortAnswerHint && (
          <div className="p-3 rounded-xl bg-amberx-light border border-amberx/40 text-sm font-semibold text-amber-950">
            🔍 Gợi ý Kính lúp: {magnifierHint.shortAnswerHint}
          </div>
        )}
        <input
          type="text"
          value={typeof submittedAnswer === 'string' && disabled ? submittedAnswer : shortText}
          onChange={(e) => setShortText(e.target.value)}
          disabled={disabled}
          placeholder="Nhập câu trả lời ngắn của bạn..."
          className="input-field !text-lg !py-3.5 font-semibold"
          autoComplete="off"
        />
        <button
          type="submit"
          disabled={disabled || !shortText.trim()}
          className="btn-amber w-full sm:w-auto"
        >
          <Send className="w-4 h-4" />
          Gửi câu trả lời
        </button>
      </form>
    );
  }

  // ORDERING: supports both tap-to-pick order AND drag-and-drop / up-down arrows
  const remainingOptions = question.options.filter((o) => !orderIds.includes(o.id));
  const pinnedId = magnifierHint?.pinnedOrderItem?.optionId;
  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= orderIds.length || from === to) return;
    if (pinnedId && (orderIds[from] === pinnedId || to === 0)) return;
    const next = [...orderIds];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setOrderIds(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs font-bold uppercase tracking-wide text-clue bg-clue-light/60 px-3 py-1.5 rounded-lg">
          Chạm theo đúng thứ tự (hoặc kéo thả / mũi tên lên xuống)
        </p>
        {orderIds.length > 0 && !disabled && (
          <button
            type="button"
            onClick={() => setOrderIds(pinnedId ? [pinnedId] : [])}
            className="text-xs font-bold text-stamp inline-flex items-center gap-1 hover:underline"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
          </button>
        )}
      </div>

      {/* Chosen ordered slots */}
      <div className="p-3 rounded-2xl bg-paper-dark/60 border-2 border-dashed border-navy/25 min-h-[72px] space-y-2">
        {orderIds.length === 0 ? (
          <div className="text-sm text-slate-500 italic text-center py-2">
            Chạm các thẻ bên dưới để xếp vào thứ tự 1 → {question.options.length}
          </div>
        ) : (
          orderIds.map((id, idx) => {
            const opt = question.options.find((o) => o.id === id);
            if (!opt) return null;
            const isPinned = pinnedId === id && idx === 0;
            return (
              <div
                key={id}
                draggable={!disabled && !isPinned}
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null) moveItem(dragIndex, idx);
                  setDragIndex(null);
                }}
                className={`flex items-center gap-2.5 p-3 rounded-xl border-2 bg-white ${
                  isPinned ? 'border-amberx bg-amberx-light/50' : 'border-navy/20'
                }`}
              >
                <GripVertical className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
                <span className="w-7 h-7 rounded-lg bg-navy text-white text-sm font-black flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <span className="font-semibold text-sm flex-1">
                  <MathText text={opt.text} />
                  {isPinned && <span className="ml-2 text-xs text-amber-800 font-bold">(Đã ghim)</span>}
                </span>
                {!disabled && !isPinned && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveItem(idx, idx - 1)}
                      disabled={idx === 0 || (pinnedId ? idx === 1 : false)}
                      className="p-1.5 rounded-lg bg-paper-dark hover:bg-navy/10 disabled:opacity-30"
                      aria-label="Lên trên"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, idx + 1)}
                      disabled={idx === orderIds.length - 1}
                      className="p-1.5 rounded-lg bg-paper-dark hover:bg-navy/10 disabled:opacity-30"
                      aria-label="Xuống dưới"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderIds((prev) => prev.filter((x) => x !== id))}
                      className="px-2 py-1 rounded-lg text-xs font-bold text-stamp bg-stamp-light/60"
                    >
                      Bỏ
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Unplaced pool */}
      {remainingOptions.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {remainingOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => setOrderIds((prev) => [...prev, opt.id])}
              className="p-3.5 rounded-xl border-2 border-navy/20 bg-paper hover:border-amberx hover:bg-amberx-light/30 text-left font-semibold text-sm transition"
            >
              + <MathText text={opt.text} />
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        disabled={disabled || orderIds.length !== question.options.length}
        onClick={() => onSubmit(orderIds)}
        className="btn-amber w-full sm:w-auto"
      >
        <Send className="w-4 h-4" />
        Gửi thứ tự ({orderIds.length}/{question.options.length})
      </button>
    </div>
  );
}

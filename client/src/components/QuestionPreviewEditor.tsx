import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ShieldCheck,
} from 'lucide-react';
import { validateQuestions } from '@shared/validation';
import type { QuestionData, QuestionType } from '@shared/types';
import { MathText } from './MathText';

const TYPE_LABELS: Record<QuestionType, string> = {
  SINGLE_CHOICE: 'Trắc nghiệm 1 đáp án',
  MULTI_CHOICE: 'Chọn nhiều đáp án',
  TRUE_FALSE: 'Đúng / Sai',
  SHORT_ANSWER: 'Tự luận ngắn',
  ORDERING: 'Sắp xếp thứ tự',
};

interface Props {
  questions: QuestionData[];
  onChange: (next: QuestionData[]) => void;
}

export function QuestionPreviewEditor({ questions, onChange }: Props) {
  const issues = validateQuestions(questions);
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const hasUnreviewedAi = questions.some(
    (q) => (q.source === 'AI_GENERATED' || q.source === 'OCR_IMAGE') && !q.aiReviewed,
  );

  const updateQuestion = (index: number, patch: Partial<QuestionData>) => {
    const next = [...questions];
    next[index] = { ...next[index], ...patch };
    onChange(next);
  };

  const changeType = (index: number, newType: QuestionType) => {
    const q = questions[index];
    if (newType === 'TRUE_FALSE') {
      updateQuestion(index, {
        type: newType,
        options: [
          { id: 'true', text: 'Đúng' },
          { id: 'false', text: 'Sai' },
        ],
        correctAnswer: 'true',
      });
    } else if (newType === 'SHORT_ANSWER') {
      updateQuestion(index, {
        type: newType,
        options: [],
        correctAnswer: Array.isArray(q.correctAnswer) ? q.correctAnswer : [''],
      });
    } else if (newType === 'ORDERING') {
      const opts =
        q.options.length >= 2
          ? q.options
          : [
              { id: 'ord_1', text: '' },
              { id: 'ord_2', text: '' },
              { id: 'ord_3', text: '' },
            ];
      updateQuestion(index, {
        type: newType,
        options: opts,
        correctAnswer: opts.map((o) => o.id),
      });
    } else if (newType === 'MULTI_CHOICE') {
      const opts =
        q.options.length >= 2
          ? q.options
          : [
              { id: 'opt_a', text: '' },
              { id: 'opt_b', text: '' },
              { id: 'opt_c', text: '' },
              { id: 'opt_d', text: '' },
            ];
      updateQuestion(index, {
        type: newType,
        options: opts,
        correctAnswer: Array.isArray(q.correctAnswer)
          ? q.correctAnswer
          : q.correctAnswer
            ? [q.correctAnswer]
            : [],
      });
    } else {
      const opts =
        q.options.length >= 2
          ? q.options
          : [
              { id: 'opt_a', text: '' },
              { id: 'opt_b', text: '' },
              { id: 'opt_c', text: '' },
              { id: 'opt_d', text: '' },
            ];
      updateQuestion(index, {
        type: newType,
        options: opts,
        correctAnswer: Array.isArray(q.correctAnswer)
          ? q.correctAnswer[0] || opts[0].id
          : q.correctAnswer || opts[0].id,
      });
    }
  };

  const approveAllAi = () => {
    onChange(questions.map((q) => ({ ...q, aiReviewed: true })));
  };

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="dossier-card p-3.5 flex items-center justify-between gap-3 flex-wrap bg-paper-dark/50">
        <div className="flex items-center gap-3 flex-wrap text-sm font-bold">
          <span className="text-navy">Tổng: {questions.length} câu</span>
          {errorCount > 0 ? (
            <span className="stamp-badge bg-stamp-light text-stamp border-stamp/30">
              <AlertTriangle className="w-3.5 h-3.5" /> {errorCount} lỗi cần sửa
            </span>
          ) : (
            <span className="stamp-badge bg-clue-light text-clue border-clue/30">
              <CheckCircle2 className="w-3.5 h-3.5" /> Không có lỗi nghiêm trọng
            </span>
          )}
          {warningCount > 0 && (
            <span className="stamp-badge bg-amberx-light text-amber-900 border-amberx/40">
              {warningCount} cảnh báo
            </span>
          )}
        </div>

        {hasUnreviewedAi && (
          <button type="button" onClick={approveAllAi} className="btn-teal !py-1.5 !px-3 text-xs">
            <ShieldCheck className="w-4 h-4" />
            Tôi đã duyệt tất cả câu hỏi AI / OCR
          </button>
        )}
      </div>

      {/* Question cards */}
      {questions.map((q, idx) => {
        const qIssues = issues.filter((i) => i.index === idx);
        const hasErr = qIssues.some((i) => i.severity === 'error');
        const hasWarn = qIssues.some((i) => i.severity === 'warning');

        return (
          <div
            key={q.id || idx}
            className={`dossier-card p-4 space-y-3 ${
              hasErr
                ? '!border-stamp bg-stamp-light/15'
                : hasWarn
                  ? '!border-amberx bg-amberx-light/15'
                  : ''
            }`}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="w-8 h-8 rounded-lg bg-navy text-white font-black text-sm flex items-center justify-center">
                  {idx + 1}
                </span>
                <select
                  value={q.type}
                  onChange={(e) => changeType(idx, e.target.value as QuestionType)}
                  className="rounded-lg border-2 border-navy/20 bg-white px-2.5 py-1 text-xs font-bold text-navy"
                >
                  {Object.entries(TYPE_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(q.isCalculation)}
                    onChange={(e) => updateQuestion(idx, { isCalculation: e.target.checked })}
                    className="rounded border-navy/30"
                  />
                  Câu tính toán (+giờ)
                </label>
                {(q.source === 'AI_GENERATED' || q.source === 'OCR_IMAGE') && (
                  <label className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full bg-amberx-light text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(q.aiReviewed)}
                      onChange={(e) => updateQuestion(idx, { aiReviewed: e.target.checked })}
                    />
                    Đã duyệt ({q.source === 'AI_GENERATED' ? 'AI' : 'OCR'})
                  </label>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => {
                    const next = [...questions];
                    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                    onChange(next);
                  }}
                  className="p-1.5 rounded-lg hover:bg-paper-dark disabled:opacity-30"
                  title="Di chuyển lên"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={idx === questions.length - 1}
                  onClick={() => {
                    const next = [...questions];
                    [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                    onChange(next);
                  }}
                  className="p-1.5 rounded-lg hover:bg-paper-dark disabled:opacity-30"
                  title="Di chuyển xuống"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onChange(questions.filter((_, i) => i !== idx))}
                  className="p-1.5 rounded-lg text-stamp hover:bg-stamp-light"
                  title="Xóa câu"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Validation issues list */}
            {qIssues.length > 0 && (
              <div className="space-y-1">
                {qIssues.map((iss, i) => (
                  <div
                    key={i}
                    className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 ${
                      iss.severity === 'error'
                        ? 'bg-stamp-light text-stamp'
                        : 'bg-amberx-light text-amber-900'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {iss.message}
                  </div>
                ))}
              </div>
            )}

            {/* Prompt input + live KaTeX preview */}
            <div>
              <label className="text-xs font-bold text-slate-600 mb-1 block">
                Nội dung câu hỏi (hỗ trợ công thức KaTeX dạng <code className="bg-paper-dark px-1 rounded">$x^2+1$</code>)
              </label>
              <textarea
                rows={2}
                value={q.prompt}
                onChange={(e) => updateQuestion(idx, { prompt: e.target.value })}
                className="input-field text-sm"
                placeholder="Nhập câu hỏi..."
              />
              {q.prompt.includes('$') && (
                <div className="mt-1.5 px-3 py-1.5 rounded-lg bg-white border border-navy/10 text-sm">
                  <span className="text-[11px] font-bold text-slate-400 mr-2">Xem trước:</span>
                  <MathText text={q.prompt} />
                </div>
              )}
            </div>

            {/* Options / Answers editor by type */}
            {q.type === 'SHORT_ANSWER' ? (
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-600 block">
                  Các đáp án đúng chấp nhận (cách nhau bằng dấu <code className="bg-paper-dark px-1 rounded">/</code>)
                </label>
                <input
                  type="text"
                  value={(Array.isArray(q.correctAnswer) ? q.correctAnswer : [q.correctAnswer]).join(' / ')}
                  onChange={(e) =>
                    updateQuestion(idx, {
                      correctAnswer: e.target.value.split('/').map((s) => s.trim()),
                    })
                  }
                  placeholder="Ví dụ: Hà Nội / Ha Noi"
                  className="input-field text-sm"
                />
                <div className="flex items-center gap-4 flex-wrap text-xs">
                  <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={q.ignoreDiacritics !== false}
                      onChange={(e) => updateQuestion(idx, { ignoreDiacritics: e.target.checked })}
                    />
                    Bỏ qua dấu tiếng Việt khi chấm
                  </label>
                  <input
                    type="text"
                    value={q.hintText || ''}
                    onChange={(e) => updateQuestion(idx, { hintText: e.target.value })}
                    placeholder="Gợi ý Kính lúp (tùy chọn)"
                    className="input-field !py-1 !text-xs max-w-xs"
                  />
                </div>
              </div>
            ) : q.type === 'TRUE_FALSE' ? (
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-slate-600">Đáp án đúng:</span>
                {q.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateQuestion(idx, { correctAnswer: opt.id })}
                    className={`px-4 py-1.5 rounded-xl text-sm font-bold border-2 ${
                      String(q.correctAnswer) === opt.id
                        ? 'bg-clue text-white border-clue'
                        : 'bg-white text-slate-600 border-navy/20'
                    }`}
                  >
                    {opt.text}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-600 block">
                  {q.type === 'ORDERING'
                    ? 'Nhập các mục theo ĐÚNG THỨ TỰ (1 → N):'
                    : q.type === 'MULTI_CHOICE'
                      ? 'Đánh dấu tất cả đáp án ĐÚNG:'
                      : 'Chọn 1 đáp án ĐÚNG:'}
                </label>
                {q.options.map((opt, optIdx) => {
                  const isCorrect =
                    q.type === 'MULTI_CHOICE'
                      ? Array.isArray(q.correctAnswer) && q.correctAnswer.includes(opt.id)
                      : String(q.correctAnswer) === opt.id;
                  return (
                    <div key={opt.id} className="flex items-center gap-2">
                      {q.type === 'ORDERING' ? (
                        <span className="w-7 h-7 rounded-lg bg-navy text-white text-xs font-black flex items-center justify-center shrink-0">
                          {optIdx + 1}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (q.type === 'MULTI_CHOICE') {
                              const arr = Array.isArray(q.correctAnswer) ? q.correctAnswer : [];
                              const next = arr.includes(opt.id)
                                ? arr.filter((x) => x !== opt.id)
                                : [...arr, opt.id];
                              updateQuestion(idx, { correctAnswer: next });
                            } else {
                              updateQuestion(idx, { correctAnswer: opt.id });
                            }
                          }}
                          className={`w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs shrink-0 border-2 ${
                            isCorrect
                              ? 'bg-clue text-white border-clue'
                              : 'bg-white text-slate-400 border-navy/20'
                          }`}
                          title="Đánh dấu đáp án đúng"
                        >
                          {isCorrect ? '✓' : String.fromCharCode(65 + optIdx)}
                        </button>
                      )}
                      <input
                        type="text"
                        value={opt.text}
                        onChange={(e) => {
                          const nextOpts = [...q.options];
                          nextOpts[optIdx] = { ...opt, text: e.target.value };
                          updateQuestion(idx, { options: nextOpts });
                        }}
                        className="input-field !py-1.5 text-sm flex-1"
                        placeholder={`Nội dung đáp án ${optIdx + 1}`}
                      />
                      {q.options.length > 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextOpts = q.options.filter((_, i) => i !== optIdx);
                            const patch: Partial<QuestionData> = { options: nextOpts };
                            if (q.type === 'ORDERING') {
                              patch.correctAnswer = nextOpts.map((o) => o.id);
                            } else if (q.type === 'MULTI_CHOICE') {
                              patch.correctAnswer = (Array.isArray(q.correctAnswer)
                                ? q.correctAnswer
                                : []
                              ).filter((id) => id !== opt.id);
                            } else if (q.correctAnswer === opt.id) {
                              patch.correctAnswer = nextOpts[0]?.id ?? '';
                            }
                            updateQuestion(idx, patch);
                          }}
                          className="p-1.5 text-slate-400 hover:text-stamp"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
                {q.options.length < 6 && (
                  <button
                    type="button"
                    onClick={() => {
                      const newId = `${q.type === 'ORDERING' ? 'ord' : 'opt'}_${Date.now().toString(36).slice(-4)}`;
                      const nextOpts = [...q.options, { id: newId, text: '' }];
                      const patch: Partial<QuestionData> = { options: nextOpts };
                      if (q.type === 'ORDERING') {
                        patch.correctAnswer = nextOpts.map((o) => o.id);
                      }
                      updateQuestion(idx, patch);
                    }}
                    className="text-xs font-bold text-navy inline-flex items-center gap-1 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm đáp án
                  </button>
                )}
              </div>
            )}

            {/* Explanation */}
            <input
              type="text"
              value={q.explanation || ''}
              onChange={(e) => updateQuestion(idx, { explanation: e.target.value })}
              placeholder="Giải thích sau khi hiện đáp án (giúp học sinh sai vẫn học được bài)"
              className="input-field !py-1.5 text-xs bg-paper-dark/30"
            />
          </div>
        );
      })}
    </div>
  );
}

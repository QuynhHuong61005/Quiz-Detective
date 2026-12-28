import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  FileText,
  FileSpreadsheet,
  Link2,
  FileType2,
  Camera,
  Sparkles,
  Plus,
  Download,
  Save,
  Play,
  Loader2,
} from 'lucide-react';
import Tesseract from 'tesseract.js';
import type { QuestionData, QuestionType } from '@shared/types';
import { apiFetch } from '../lib/api';
import { useApp } from '../context/AppContext';
import { QuestionPreviewEditor } from '../components/QuestionPreviewEditor';
import { LaunchRoomModal } from '../components/LaunchRoomModal';

const DRAFT_KEY = 'ptt_quiz_builder_draft_v1';

type ImportTab = 'manual' | 'text' | 'spreadsheet' | 'gsheet' | 'word_pdf' | 'ocr' | 'ai';

function emptyQuestion(): QuestionData {
  return {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: 'SINGLE_CHOICE',
    prompt: '',
    options: [
      { id: 'opt_a', text: '' },
      { id: 'opt_b', text: '' },
      { id: 'opt_c', text: '' },
      { id: 'opt_d', text: '' },
    ],
    correctAnswer: 'opt_a',
    ignoreDiacritics: true,
    explanation: '',
    source: 'MANUAL',
    aiReviewed: true,
  };
}

export function QuizBuilderPage() {
  const { id: editId } = useParams();
  const navigate = useNavigate();
  const { teacher } = useApp();

  const [tab, setTab] = useState<ImportTab>('manual');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('Tiếng Anh');
  const [grade, setGrade] = useState('THCS (6-9)');
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<'EASY' | 'MEDIUM' | 'HARD'>('MEDIUM');
  const [isPublic, setIsPublic] = useState(false);
  const [questions, setQuestions] = useState<QuestionData[]>([emptyQuestion()]);

  // Import inputs
  const [pasteText, setPasteText] = useState('');
  const [gsheetUrl, setGsheetUrl] = useState('');
  const [lessonText, setLessonText] = useState('');
  const [aiCount, setAiCount] = useState(8);
  const [aiTypes, setAiTypes] = useState<QuestionType[]>([
    'SINGLE_CHOICE',
    'MULTI_CHOICE',
    'TRUE_FALSE',
    'SHORT_ANSWER',
    'ORDERING',
  ]);
  const [customApiKey, setCustomApiKey] = useState('');
  const [serverHasGemini, setServerHasGemini] = useState(false);

  const [busy, setBusy] = useState(false);
  const [ocrStatus, setOcrStatus] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [launchAfterSave, setLaunchAfterSave] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    apiFetch<{ serverKeyConfigured: boolean }>('/api/imports/ai-status')
      .then((res) => setServerHasGemini(res.serverKeyConfigured))
      .catch(() => {});
  }, []);

  // Load existing quiz when editing OR restore localStorage draft when creating new
  useEffect(() => {
    if (editId) {
      apiFetch(`/api/quizzes/${editId}`)
        .then((res) => {
          const qz = res.quiz;
          setTitle(qz.title);
          setDescription(qz.description || '');
          setSubject(qz.subject || 'Tổng hợp');
          setGrade(qz.grade || 'Tất cả');
          setTopic(qz.topic || '');
          setDifficulty(qz.difficulty || 'MEDIUM');
          setIsPublic(Boolean(qz.isPublic));
          setQuestions(qz.questions || [emptyQuestion()]);
        })
        .catch((err) => setMessage({ kind: 'err', text: err.message }));
    } else {
      try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (raw) {
          const d = JSON.parse(raw);
          if (d.title) setTitle(d.title);
          if (d.description) setDescription(d.description);
          if (d.subject) setSubject(d.subject);
          if (d.grade) setGrade(d.grade);
          if (d.topic) setTopic(d.topic);
          if (d.difficulty) setDifficulty(d.difficulty);
          if (Array.isArray(d.questions) && d.questions.length > 0) setQuestions(d.questions);
        }
      } catch {}
    }
  }, [editId]);

  // Auto-save draft for manual work
  useEffect(() => {
    if (editId) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ title, description, subject, grade, topic, difficulty, questions }),
        );
      } catch {}
    }, 500);
    return () => clearTimeout(t);
  }, [editId, title, description, subject, grade, topic, difficulty, questions]);

  const appendImported = (newItems: QuestionData[], note: string) => {
    if (newItems.length === 0) {
      setMessage({
        kind: 'err',
        text: 'Không tách được câu hỏi nào từ nguồn này. Hãy kiểm tra định dạng mẫu hoặc chỉnh lại văn bản.',
      });
      return;
    }
    setQuestions((prev) => {
      const cleanedPrev = prev.filter((q) => q.prompt.trim().length > 0);
      return [...cleanedPrev, ...newItems];
    });
    setMessage({ kind: 'ok', text: `${note} (${newItems.length} câu). Vui lòng xem lại bên dưới!` });
  };

  const handleParseText = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiFetch('/api/imports/text', {
        method: 'POST',
        body: JSON.stringify({ text: pasteText }),
      });
      appendImported(res.questions, 'Đã tách câu hỏi từ văn bản dán');
    } catch (err: any) {
      setMessage({ kind: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleUploadSpreadsheet = async (file: File) => {
    setBusy(true);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch('/api/imports/spreadsheet', { method: 'POST', body: fd });
      appendImported(res.questions, 'Đã nhập từ file Excel/CSV');
    } catch (err: any) {
      setMessage({ kind: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleImportGSheet = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiFetch('/api/imports/gsheet', {
        method: 'POST',
        body: JSON.stringify({ url: gsheetUrl }),
      });
      appendImported(res.questions, 'Đã nhập từ Google Sheets');
    } catch (err: any) {
      setMessage({ kind: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleUploadDocOrPdf = async (file: File) => {
    setBusy(true);
    setMessage(null);
    try {
      const isPdf = file.name.toLowerCase().endsWith('.pdf');
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch(isPdf ? '/api/imports/pdf' : '/api/imports/word', {
        method: 'POST',
        body: fd,
      });
      if (res.questions?.length > 0) {
        appendImported(res.questions, `Đã tách câu hỏi từ file ${isPdf ? 'PDF' : 'Word'}`);
      } else {
        setPasteText(res.rawText || '');
        setTab('text');
        setMessage({
          kind: 'err',
          text: 'Đã đọc chữ từ file nhưng chưa tự nhận diện được cấu trúc đáp án. Văn bản đã được chuyển sang mục Dán văn bản để bạn kiểm tra.',
        });
      }
    } catch (err: any) {
      setMessage({ kind: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleOcrImage = async (file: File) => {
    setBusy(true);
    setMessage(null);
    setOcrStatus('Đang gửi ảnh lên Gemini Vision OCR...');
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (customApiKey.trim()) fd.append('customApiKey', customApiKey.trim());
      const res = await apiFetch('/api/imports/ocr', { method: 'POST', body: fd });
      appendImported(res.questions, 'Đã nhận diện ảnh bằng Gemini Vision OCR');
      setOcrStatus('');
    } catch (err: any) {
      // Automatic fallback to Tesseract.js running offline in browser
      if (err.fallback === 'tesseract' || err.code === 'MISSING_API_KEY') {
        try {
          setOcrStatus('Chưa cấu hình Gemini API — đang chạy Tesseract.js offline trên trình duyệt...');
          const result = await Tesseract.recognize(file, 'vie+eng', {
            logger: (m) => {
              if (m.status === 'recognizing text') {
                setOcrStatus(`Đang nhận chữ offline: ${Math.round((m.progress || 0) * 100)}%`);
              }
            },
          });
          const text = result.data.text || '';
          const parsed = await apiFetch('/api/imports/text', {
            method: 'POST',
            body: JSON.stringify({ text, source: 'OCR_IMAGE' }),
          });
          if (parsed.questions?.length > 0) {
            appendImported(parsed.questions, 'Đã nhận diện ảnh bằng Tesseract.js (offline)');
          } else {
            setPasteText(text);
            setTab('text');
            setMessage({
              kind: 'ok',
              text: 'Tesseract.js đã đọc văn bản từ ảnh. Bạn hãy rà lỗi chính tả trong tab Dán văn bản rồi bấm Tách câu hỏi.',
            });
          }
        } catch (tessErr: any) {
          setMessage({ kind: 'err', text: `OCR offline thất bại: ${tessErr?.message || 'Lỗi xử lý ảnh'}` });
        } finally {
          setOcrStatus('');
        }
      } else {
        setOcrStatus('');
        setMessage({ kind: 'err', text: err.message });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAiGenerate = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiFetch('/api/imports/ai-generate', {
        method: 'POST',
        body: JSON.stringify({
          lessonText,
          questionCount: aiCount,
          difficulty,
          subject,
          allowedTypes: aiTypes,
          customApiKey: customApiKey.trim(),
        }),
      });
      appendImported(res.questions, 'AI đã soạn câu hỏi từ giáo án — hãy kiểm tra & duyệt trước khi lưu');
    } catch (err: any) {
      setMessage({ kind: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (openRoomAfter: boolean) => {
    setMessage(null);
    if (!title.trim()) {
      setMessage({ kind: 'err', text: 'Vui lòng nhập Tên bộ câu hỏi trước khi lưu.' });
      return;
    }
    setBusy(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        subject,
        grade,
        topic: topic.trim() || 'Ôn tập chung',
        difficulty,
        isPublic: teacher ? isPublic : false,
        questions,
      };
      const res = editId
        ? await apiFetch(`/api/quizzes/${editId}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await apiFetch('/api/quizzes', { method: 'POST', body: JSON.stringify(payload) });

      if (!editId) {
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {}
      }

      if (openRoomAfter) {
        setLaunchAfterSave({ id: res.quiz.id, title: res.quiz.title });
      } else {
        setMessage({ kind: 'ok', text: 'Đã lưu bộ câu hỏi thành công!' });
        if (!editId && teacher) {
          navigate(`/builder/${res.quiz.id}`, { replace: true });
        }
      }
    } catch (err: any) {
      setMessage({ kind: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const TABS: Array<{ key: ImportTab; label: string; Icon: any }> = [
    { key: 'manual', label: 'Gõ trực tiếp', Icon: Plus },
    { key: 'text', label: 'Dán văn bản', Icon: FileText },
    { key: 'spreadsheet', label: 'Excel / CSV', Icon: FileSpreadsheet },
    { key: 'gsheet', label: 'Google Sheets', Icon: Link2 },
    { key: 'word_pdf', label: 'Word / PDF', Icon: FileType2 },
    { key: 'ocr', label: 'Chụp ảnh OCR', Icon: Camera },
    { key: 'ai', label: 'AI từ giáo án', Icon: Sparkles },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-display font-black text-navy text-3xl">
            {editId ? 'Chỉnh sửa bộ câu hỏi' : 'Soạn & Nhập bộ câu hỏi'}
          </h1>
          <p className="text-sm text-slate-600">
            Hỗ trợ đủ 7 nguồn nhập — mọi câu hỏi đều qua màn hình xem trước kiểm tra lỗi trùng & công thức KaTeX.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" disabled={busy} onClick={() => handleSave(false)} className="btn-outline">
            <Save className="w-4 h-4" /> Lưu bộ đề
          </button>
          <button type="button" disabled={busy} onClick={() => handleSave(true)} className="btn-amber">
            <Play className="w-4 h-4" /> Lưu & Mở phòng ngay
          </button>
        </div>
      </div>

      {/* Quiz metadata */}
      <div className="dossier-card p-5 bg-paper grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2">
          <label className="text-xs font-bold text-slate-700 mb-1 block">Tên bộ câu hỏi *</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="VD: Ôn tập Chương 3 — Phương trình bậc nhất"
            className="input-field font-bold"
          />
        </div>
        <div>
          <label className="text-xs font-bold text-slate-700 mb-1 block">Môn học</label>
          <select value={subject} onChange={(e) => setSubject(e.target.value)} className="input-field">
            <option value="Tiếng Anh">Tiếng Anh</option>
            <option value="Toán tư duy">Toán tư duy</option>
            <option value="Lịch sử & Đời sống">Lịch sử & Đời sống</option>
            <option value="Tổng hợp">Tổng hợp</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-xs font-bold text-slate-700 mb-1 block">Khối / Lớp</label>
            <input
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              placeholder="VD: Lớp 8"
              className="input-field"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700 mb-1 block">Độ khó</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as any)}
              className="input-field"
            >
              <option value="EASY">Dễ</option>
              <option value="MEDIUM">Trung bình</option>
              <option value="HARD">Khó</option>
            </select>
          </div>
        </div>
        <div className="md:col-span-2 flex items-center justify-between gap-3 flex-wrap">
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả ngắn (tùy chọn)"
            className="input-field flex-1 min-w-[220px]"
          />
          {teacher && (
            <label className="inline-flex items-center gap-2 text-sm font-bold text-navy cursor-pointer">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
              />
              Chia sẻ lên thư viện cộng đồng
            </label>
          )}
        </div>
      </div>

      {/* 7-Source Import Tabs */}
      <div className="dossier-card p-5 bg-paper space-y-4">
        <div className="flex flex-wrap gap-2 border-b border-navy/10 pb-3">
          {TABS.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border-2 transition ${
                tab === key
                  ? 'bg-navy text-white border-navy'
                  : 'bg-white text-navy border-navy/15 hover:bg-paper-dark'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {tab === 'manual' && (
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-sm text-slate-600">
              Gõ trực tiếp câu hỏi ở màn hình xem trước bên dưới. Bản nháp được tự động lưu trên trình duyệt.
            </p>
            <button
              type="button"
              onClick={() => setQuestions((prev) => [...prev, emptyQuestion()])}
              className="btn-primary !py-2 !px-3.5 text-sm"
            >
              <Plus className="w-4 h-4" /> Thêm câu hỏi mới
            </button>
          </div>
        )}

        {tab === 'text' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Dán câu hỏi theo dạng tự nhiên (hỗ trợ <code className="bg-paper-dark px-1 rounded">*C.</code> đánh dấu đúng, hoặc dòng <code className="bg-paper-dark px-1 rounded">Đáp án: A, C</code>, hoặc <code className="bg-paper-dark px-1 rounded">Đáp án: H2O</code> cho tự luận ngắn).
            </p>
            <textarea
              rows={6}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`Câu 1: Thủ đô của Việt Nam là?\n*A. Hà Nội\nB. Huế\nC. Đà Nẵng\nD. Cần Thơ\n\nCâu 2: Công thức nước là gì?\nĐáp án: H2O`}
              className="input-field font-mono text-xs"
            />
            <button type="button" disabled={busy} onClick={handleParseText} className="btn-primary">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              Tách câu hỏi đưa vào xem trước
            </button>
          </div>
        )}

        {tab === 'spreadsheet' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <a href="/api/imports/template?format=xlsx" className="btn-outline !py-1.5 text-xs">
                <Download className="w-3.5 h-3.5" /> Tải file mẫu Excel (.xlsx)
              </a>
              <a href="/api/imports/template?format=csv" className="btn-outline !py-1.5 text-xs">
                <Download className="w-3.5 h-3.5" /> Tải file mẫu CSV
              </a>
            </div>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadSpreadsheet(f);
              }}
              className="block w-full text-sm file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-navy file:text-white file:font-bold"
            />
          </div>
        )}

        {tab === 'gsheet' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Bật quyền chia sẻ <strong>"Bất kỳ ai có đường liên kết đều có thể xem"</strong> cho Google Sheets (cột giống file mẫu Excel), rồi dán link vào đây:
            </p>
            <div className="flex gap-2 flex-col sm:flex-row">
              <input
                value={gsheetUrl}
                onChange={(e) => setGsheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="input-field flex-1 text-sm"
              />
              <button type="button" disabled={busy} onClick={handleImportGSheet} className="btn-primary shrink-0">
                Nhập từ Sheets
              </button>
            </div>
          </div>
        )}

        {tab === 'word_pdf' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Tải lên file đề cương/đề thi <strong>Word (.docx)</strong> hoặc <strong>PDF</strong>. Hệ thống sẽ đọc chữ và tự tách câu hỏi sang màn hình xem trước.
            </p>
            <input
              type="file"
              accept=".docx,.pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadDocOrPdf(f);
              }}
              className="block w-full text-sm file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-navy file:text-white file:font-bold"
            />
          </div>
        )}

        {tab === 'ocr' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Chụp hoặc tải ảnh đề giấy. Dùng <strong>Gemini Vision OCR</strong> (rất chuẩn tiếng Việt & công thức Toán); nếu chưa có API key sẽ tự động fallback sang <strong>Tesseract.js</strong> chạy offline trên trình duyệt!
            </p>
            {!serverHasGemini && (
              <input
                type="password"
                value={customApiKey}
                onChange={(e) => setCustomApiKey(e.target.value)}
                placeholder="Tùy chọn: dán Gemini API key cá nhân (bỏ trống sẽ dùng Tesseract.js offline)"
                className="input-field text-xs"
              />
            )}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleOcrImage(f);
              }}
              className="block w-full text-sm file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-amberx file:text-white file:font-bold"
            />
            {ocrStatus && (
              <div className="text-xs font-bold text-amber-900 bg-amberx-light px-3 py-2 rounded-xl flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> {ocrStatus}
              </div>
            )}
          </div>
        )}

        {tab === 'ai' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Dán giáo án hoặc ghi chú bài học — Gemini AI sẽ sinh câu hỏi theo đúng dạng bạn chọn.{' '}
              <strong>Giáo viên bắt buộc duyệt lại</strong> trước khi mở phòng.
            </p>
            {!serverHasGemini && (
              <input
                type="password"
                value={customApiKey}
                onChange={(e) => setCustomApiKey(e.target.value)}
                placeholder="Dán Gemini API key miễn phí (lấy tại Google AI Studio)"
                className="input-field text-xs"
              />
            )}
            <textarea
              rows={5}
              value={lessonText}
              onChange={(e) => setLessonText(e.target.value)}
              placeholder="Dán nội dung giáo án, tóm tắt bài học hoặc ghi chú ôn tập vào đây..."
              className="input-field text-sm"
            />
            <div className="flex items-center gap-4 flex-wrap text-xs font-bold">
              <label className="flex items-center gap-1.5">
                Số câu:
                <input
                  type="number"
                  min={3}
                  max={25}
                  value={aiCount}
                  onChange={(e) => setAiCount(Number(e.target.value) || 8)}
                  className="w-16 input-field !py-1 text-center"
                />
              </label>
              {(['SINGLE_CHOICE', 'MULTI_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'ORDERING'] as QuestionType[]).map((t) => (
                <label key={t} className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiTypes.includes(t)}
                    onChange={(e) =>
                      setAiTypes((prev) =>
                        e.target.checked ? [...prev, t] : prev.filter((x) => x !== t),
                      )
                    }
                  />
                  {t === 'SINGLE_CHOICE'
                    ? '1 đáp án'
                    : t === 'MULTI_CHOICE'
                      ? 'Nhiều đáp án'
                      : t === 'TRUE_FALSE'
                        ? 'Đúng/Sai'
                        : t === 'SHORT_ANSWER'
                          ? 'Tự luận ngắn'
                          : 'Sắp xếp'}
                </label>
              ))}
            </div>
            <button type="button" disabled={busy} onClick={handleAiGenerate} className="btn-amber">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Tạo câu hỏi bằng Gemini AI
            </button>
          </div>
        )}

        {message && (
          <div
            className={`p-3 rounded-xl text-sm font-semibold ${
              message.kind === 'ok'
                ? 'bg-clue-light text-teal-950 border border-clue/30'
                : 'bg-stamp-light text-stamp border border-stamp/30'
            }`}
          >
            {message.text}
          </div>
        )}
      </div>

      {/* Preview & Validation Editor */}
      <QuestionPreviewEditor questions={questions} onChange={setQuestions} />

      <div className="flex items-center justify-between gap-3 flex-wrap pt-2">
        <button
          type="button"
          onClick={() => setQuestions((prev) => [...prev, emptyQuestion()])}
          className="btn-outline"
        >
          <Plus className="w-4 h-4" /> Thêm câu hỏi
        </button>
        <div className="flex items-center gap-2">
          <button type="button" disabled={busy} onClick={() => handleSave(false)} className="btn-outline">
            <Save className="w-4 h-4" /> Lưu bộ đề
          </button>
          <button type="button" disabled={busy} onClick={() => handleSave(true)} className="btn-amber">
            <Play className="w-4 h-4" /> Lưu & Mở phòng ngay
          </button>
        </div>
      </div>

      {launchAfterSave && (
        <LaunchRoomModal
          quizId={launchAfterSave.id}
          quizTitle={launchAfterSave.title}
          isQuickHost={!teacher}
          onClose={() => setLaunchAfterSave(null)}
        />
      )}
    </div>
  );
}

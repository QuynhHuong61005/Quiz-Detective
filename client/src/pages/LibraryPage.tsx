import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Play,
  Compass,
  Copy,
  Edit3,
  Trash2,
  Share2,
  Lock,
  PlusCircle,
  Search,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../context/AppContext';
import { LaunchRoomModal } from '../components/LaunchRoomModal';

interface QuizSummary {
  id: string;
  title: string;
  description: string;
  subject: string;
  grade: string;
  topic: string;
  difficulty: string;
  isBuiltin: boolean;
  isPublic: boolean;
  cloneCount: number;
  teacherId: string | null;
  teacherName: string;
  questionCount: number;
}

const DIFF_LABELS: Record<string, { label: string; cls: string }> = {
  EASY: { label: 'Dễ', cls: 'bg-clue-light text-clue border-clue/30' },
  MEDIUM: { label: 'Trung bình', cls: 'bg-amberx-light text-amber-900 border-amberx/35' },
  HARD: { label: 'Khó', cls: 'bg-stamp-light text-stamp border-stamp/30' },
};

export function LibraryPage() {
  const { teacher } = useApp();
  const navigate = useNavigate();
  const [scope, setScope] = useState<'builtin' | 'community' | 'mine'>('builtin');
  const [subject, setSubject] = useState('Tất cả');
  const [difficulty, setDifficulty] = useState('Tất cả');
  const [search, setSearch] = useState('');
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [launchQuiz, setLaunchQuiz] = useState<QuizSummary | null>(null);
  const [toast, setToast] = useState('');

  const loadQuizzes = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        scope,
        ...(subject !== 'Tất cả' ? { subject } : {}),
        ...(difficulty !== 'Tất cả' ? { difficulty } : {}),
        ...(search.trim() ? { q: search.trim() } : {}),
      });
      const res = await apiFetch<{ quizzes: QuizSummary[] }>(`/api/quizzes?${qs.toString()}`);
      setQuizzes(res.quizzes);
    } catch {
      setQuizzes([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuizzes();
  }, [scope, subject, difficulty]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const handleClone = async (qz: QuizSummary) => {
    if (!teacher) {
      navigate('/auth');
      return;
    }
    try {
      await apiFetch(`/api/quizzes/${qz.id}/clone`, { method: 'POST' });
      showToast('Đã nhân bản bộ câu hỏi về "Bộ đề của tôi"!');
      setScope('mine');
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleToggleShare = async (qz: QuizSummary) => {
    try {
      const res = await apiFetch<{ isPublic: boolean }>(`/api/quizzes/${qz.id}/share`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublic: !qz.isPublic }),
      });
      setQuizzes((prev) =>
        prev.map((item) => (item.id === qz.id ? { ...item, isPublic: res.isPublic } : item)),
      );
      showToast(res.isPublic ? 'Đã chia sẻ lên thư viện cộng đồng!' : 'Đã chuyển sang chế độ riêng tư.');
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleDelete = async (qz: QuizSummary) => {
    if (!window.confirm(`Xóa bộ câu hỏi "${qz.title}"?`)) return;
    try {
      await apiFetch(`/api/quizzes/${qz.id}`, { method: 'DELETE' });
      setQuizzes((prev) => prev.filter((item) => item.id !== qz.id));
      showToast('Đã xóa bộ câu hỏi.');
    } catch (err: any) {
      showToast(err.message);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-display font-black text-navy text-3xl">Kho bộ câu hỏi</h1>
          <p className="text-sm text-slate-600">
            Mở phòng ngay với kho dự phòng, nhân bản từ đồng nghiệp hoặc quản lý bộ đề riêng của bạn.
          </p>
        </div>
        <Link to="/builder" className="btn-amber">
          <PlusCircle className="w-5 h-5" /> Soạn / Nhập bộ đề mới
        </Link>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-clue-light border border-clue/35 text-teal-950 font-bold text-sm">
          {toast}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'builtin', label: 'Kho dự phòng có sẵn' },
          { key: 'community', label: 'Thư viện cộng đồng' },
          { key: 'mine', label: 'Bộ đề của tôi' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setScope(tab.key as any)}
            className={`px-4 py-2 rounded-xl font-bold text-sm border-2 transition ${
              scope === tab.key
                ? 'bg-navy text-white border-navy'
                : 'bg-paper text-navy border-navy/20 hover:bg-paper-dark'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="dossier-card p-4 bg-paper grid grid-cols-1 sm:grid-cols-4 gap-3">
        <select
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="input-field !py-2 text-sm font-semibold"
        >
          <option value="Tất cả">Tất cả môn</option>
          <option value="Tiếng Anh">Tiếng Anh</option>
          <option value="Toán tư duy">Toán tư duy</option>
          <option value="Lịch sử & Đời sống">Lịch sử & Đời sống</option>
          <option value="Tổng hợp">Tổng hợp</option>
        </select>
        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          className="input-field !py-2 text-sm font-semibold"
        >
          <option value="Tất cả">Mọi độ khó</option>
          <option value="EASY">Dễ</option>
          <option value="MEDIUM">Trung bình</option>
          <option value="HARD">Khó</option>
        </select>
        <div className="sm:col-span-2 flex gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadQuizzes()}
            placeholder="Tìm theo tên bộ đề, chủ đề..."
            className="input-field !py-2 text-sm"
          />
          <button type="button" onClick={loadQuizzes} className="btn-outline !py-2">
            <Search className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Results */}
      {scope === 'mine' && !teacher ? (
        <div className="dossier-card p-10 text-center space-y-3 bg-paper">
          <p className="font-bold text-navy">Đăng nhập giáo viên để lưu và quản lý bộ câu hỏi riêng.</p>
          <Link to="/auth" className="btn-primary">
            Đăng nhập / Đăng ký giáo viên
          </Link>
        </div>
      ) : loading ? (
        <div className="text-center py-12 text-slate-500 font-semibold">Đang tải danh sách bộ đề...</div>
      ) : quizzes.length === 0 ? (
        <div className="dossier-card p-10 text-center space-y-3 bg-paper">
          <p className="text-slate-600 font-semibold">Chưa tìm thấy bộ câu hỏi phù hợp.</p>
          <Link to="/builder" className="btn-amber">
            Tạo bộ câu hỏi đầu tiên
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {quizzes.map((qz) => {
            const diff = DIFF_LABELS[qz.difficulty] || DIFF_LABELS.MEDIUM;
            const isMine = Boolean(teacher && qz.teacherId === teacher.id && !qz.isBuiltin);
            return (
              <div key={qz.id} className="dossier-card p-5 bg-paper flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-navy bg-paper-dark px-2.5 py-0.5 rounded-full">
                    {qz.subject} • {qz.grade}
                  </span>
                  <span className={`stamp-badge ${diff.cls}`}>{diff.label}</span>
                </div>

                <div>
                  <h3 className="font-display font-bold text-navy text-lg leading-snug">{qz.title}</h3>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                    {qz.description || qz.topic}
                  </p>
                </div>

                <div className="text-xs font-semibold text-slate-500 flex items-center justify-between pt-1 border-t border-navy/10">
                  <span>{qz.questionCount} câu hỏi</span>
                  <span>{qz.teacherName}</span>
                </div>

                <div className="flex items-center gap-2 flex-wrap mt-auto">
                  <button
                    type="button"
                    onClick={() => setLaunchQuiz(qz)}
                    className="btn-amber !py-2 !px-3 text-xs flex-1"
                  >
                    <Play className="w-3.5 h-3.5" /> Mở phòng
                  </button>
                  <Link
                    to={`/solo?quizId=${qz.id}`}
                    className="btn-teal !py-2 !px-3 text-xs"
                  >
                    <Compass className="w-3.5 h-3.5" /> Solo
                  </Link>
                  {!isMine && (
                    <button
                      type="button"
                      onClick={() => handleClone(qz)}
                      title="Nhân bản về Bộ đề của tôi"
                      className="btn-outline !py-2 !px-2.5 text-xs"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {isMine && (
                    <>
                      <Link
                        to={`/builder/${qz.id}`}
                        className="btn-outline !py-2 !px-2.5 text-xs"
                        title="Sửa bộ đề"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleToggleShare(qz)}
                        className={`btn-outline !py-2 !px-2.5 text-xs ${
                          qz.isPublic ? '!border-clue !text-clue' : ''
                        }`}
                        title={qz.isPublic ? 'Đang chia sẻ công khai' : 'Đang riêng tư'}
                      >
                        {qz.isPublic ? <Share2 className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(qz)}
                        className="btn-outline !py-2 !px-2.5 text-xs !border-stamp/30 !text-stamp"
                        title="Xóa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {launchQuiz && (
        <LaunchRoomModal
          quizId={launchQuiz.id}
          quizTitle={launchQuiz.title}
          isQuickHost={!teacher}
          onClose={() => setLaunchQuiz(null)}
        />
      )}
    </div>
  );
}

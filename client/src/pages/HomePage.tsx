import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Search,
  Zap,
  Compass,
  BookOpen,
  FilePlus2,
  ShieldCheck,
  Users,
  Sparkles,
  ArrowRight,
  Award,
} from 'lucide-react';
import type { DetectiveCaseData } from '@shared/types';
import { apiFetch } from '../lib/api';
import { LaunchRoomModal } from '../components/LaunchRoomModal';
import { SuspectAvatar } from '../components/SuspectAvatar';

export function HomePage() {
  const navigate = useNavigate();
  const [roomCode, setRoomCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [cases, setCases] = useState<DetectiveCaseData[]>([]);
  const [quickQuiz, setQuickQuiz] = useState<{ id: string; title: string } | null>(null);
  const [showQuickLaunch, setShowQuickLaunch] = useState(false);

  useEffect(() => {
    apiFetch<{ cases: DetectiveCaseData[] }>('/api/cases')
      .then((res) => setCases(res.cases))
      .catch(() => {});
    apiFetch<{ quizzes: Array<{ id: string; title: string }> }>('/api/quizzes?scope=builtin')
      .then((res) => {
        if (res.quizzes[0]) setQuickQuiz(res.quizzes[0]);
      })
      .catch(() => {});
  }, []);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = roomCode.trim().toUpperCase();
    if (clean.length < 4) {
      setJoinError('Vui lòng nhập mã phòng 6 ký tự trên màn chiếu của giáo viên.');
      return;
    }
    setJoinError('');
    navigate(`/play/${clean}`);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-10">
      {/* Hero section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amberx-light border border-amberx/40 text-amber-900 text-xs font-extrabold uppercase tracking-wide">
            <Sparkles className="w-3.5 h-3.5" /> Quiz thời gian thực • Suỹ luận kiểu Cluedo
          </div>

          <h1 className="font-display font-black text-4xl sm:text-5xl text-navy leading-tight">
            Mỗi bài ôn tập là một <span className="text-amberx">vụ án</span> cần phá!
          </h1>

          <p className="text-slate-700 text-base sm:text-lg max-w-xl leading-relaxed">
            Học sinh quét mã QR vào chơi trong dưới 1 phút — không cần cài app, không cần tài khoản.
            Trả lời đúng mở manh mối, gạch bỏ nghi phạm trong Sổ tay thám tử và tìm ra thủ phạm!
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              disabled={!quickQuiz}
              onClick={() => setShowQuickLaunch(true)}
              className="btn-amber text-base"
            >
              <Zap className="w-5 h-5" />
              Mở phòng nhanh (không cần đăng nhập)
            </button>
            <Link to="/solo" className="btn-teal text-base">
              <Compass className="w-5 h-5" />
              Tự luyện một mình
            </Link>
          </div>

          <div className="flex items-center gap-5 text-xs font-semibold text-slate-600 flex-wrap pt-1">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-clue" /> Đủ 5 dạng câu hỏi + KaTeX
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-4 h-4 text-navy" /> Chơi cá nhân & Theo đội
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Award className="w-4 h-4 text-amberx" /> Mã Thám tử lưu cấp bậc
            </span>
          </div>
        </div>

        {/* Join room card */}
        <div className="lg:col-span-5">
          <div className="dossier-card p-6 bg-paper border-navy/25 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-navy text-amberx flex items-center justify-center">
                <Search className="w-5 h-5" strokeWidth={2.5} />
              </div>
              <div>
                <h2 className="font-display font-black text-navy text-xl">Vào phòng chơi ngay</h2>
                <p className="text-xs text-slate-500 font-medium">Dành cho học sinh — không cần tài khoản</p>
              </div>
            </div>

            <form onSubmit={handleJoin} className="space-y-3">
              <input
                type="text"
                maxLength={8}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="NHẬP MÃ PHÒNG (VD: AB12CD)"
                className="input-field text-center text-2xl font-black tracking-[0.2em] uppercase !py-3.5"
              />
              {joinError && <p className="text-xs font-bold text-stamp">{joinError}</p>}
              <button type="submit" className="btn-primary w-full text-base !py-3.5">
                Tham gia điều tra <ArrowRight className="w-5 h-5" />
              </button>
            </form>

            <div className="pt-3 border-t border-navy/10 grid grid-cols-2 gap-2">
              <Link to="/library" className="btn-outline !text-xs !py-2">
                <BookOpen className="w-4 h-4" /> Kho 150 câu có sẵn
              </Link>
              <Link to="/builder" className="btn-outline !text-xs !py-2">
                <FilePlus2 className="w-4 h-4" /> Nhập đề / AI / OCR
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Core Principles */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="dossier-card p-5 space-y-2 bg-paper">
          <div className="text-2xl">⚡</div>
          <h3 className="font-display font-bold text-navy">Vào lớp dưới 1 phút</h3>
          <p className="text-sm text-slate-600">
            Quét mã QR, nhập tên hiển thị là sẵn sàng. Tự động khôi phục điểm nếu rớt mạng hay tải lại trang.
          </p>
        </div>
        <div className="dossier-card p-5 space-y-2 bg-paper">
          <div className="text-2xl">📚</div>
          <h3 className="font-display font-bold text-navy">7 nguồn nhập câu hỏi</h3>
          <p className="text-sm text-slate-600">
            Gõ tay, dán văn bản, Excel/CSV, Google Sheets, Word, PDF, chụp ảnh OCR và AI soạn từ giáo án.
          </p>
        </div>
        <div className="dossier-card p-5 space-y-2 bg-paper">
          <div className="text-2xl">🧩</div>
          <h3 className="font-display font-bold text-navy">Sai vẫn học được bài</h3>
          <p className="text-sm text-slate-600">
            Không ai bị loại ra ngồi chờ! Hết 3 lượt sai vẫn mở manh mối, xem giải thích và ôn lại câu làm sai cuối ván.
          </p>
        </div>
      </section>

      {/* 4 Built-in Detective Cases */}
      {cases.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="font-display font-black text-navy text-2xl">4 hồ sơ vụ án dựng sẵn</h2>
            <span className="text-xs font-bold text-slate-500">Thủ phạm thay đổi ngẫu nhiên mỗi ván</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {cases.map((c) => (
              <div key={c.id} className="dossier-card p-4 space-y-3 bg-paper flex flex-col">
                <div className="flex items-center gap-2">
                  <div
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: c.accentColor }}
                  />
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                    {c.theme}
                  </span>
                </div>
                <h3 className="font-display font-bold text-navy text-base leading-snug">{c.title}</h3>
                <p className="text-xs text-slate-600 flex-1">{c.summary}</p>
                <div className="flex -space-x-2 pt-1">
                  {c.suspects.slice(0, 5).map((s) => (
                    <div key={s.id} className="rounded-xl ring-2 ring-paper overflow-hidden">
                      <SuspectAvatar suspect={s} size={36} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {showQuickLaunch && quickQuiz && (
        <LaunchRoomModal
          quizId={quickQuiz.id}
          quizTitle={quickQuiz.title}
          isQuickHost
          onClose={() => setShowQuickLaunch(false)}
        />
      )}
    </div>
  );
}

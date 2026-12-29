import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import type { DetectiveCaseData } from '@shared/types';
import { apiFetch } from '../lib/api';
import { LaunchRoomModal } from '../components/LaunchRoomModal';
import { SuspectAvatar } from '../components/SuspectAvatar';
import { caseCover } from '../lib/covers';

const STEPS = [
  { title: 'Quét mã vào phòng', text: 'Giáo viên chiếu mã QR. Học sinh nhập tên là vào được, không cài app.' },
  { title: 'Lục soát hiện trường', text: 'Đi qua 6 căn phòng 3D. Mỗi vật chứng là một câu hỏi ôn tập.' },
  { title: 'Mở manh mối', text: 'Trả lời đúng để loại dần nghi phạm. Sai thì vật chứng bị khóa 60 giây.' },
  { title: 'Buộc tội', text: 'Đúng từ nửa số câu trở lên thì được chỉ ra thủ phạm và bằng chứng.' },
];

const SOURCES = ['Gõ trực tiếp', 'Dán văn bản', 'Excel, CSV', 'Google Sheets', 'Word, PDF', 'Ảnh chụp đề giấy', 'AI soạn từ giáo án'];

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
    <div>
      <section className="relative bg-navy text-white overflow-hidden">
        <img
          src="/covers/hero.webp"
          alt="Cảnh trong game: thám tử đứng trước hiện trường căng dây trong thư phòng"
          className="absolute inset-0 w-full h-full object-cover object-[50%_60%]"
        />
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(90deg, rgba(10,17,23,.93) 0%, rgba(10,17,23,.78) 38%, rgba(10,17,23,.12) 72%), linear-gradient(0deg, rgba(10,17,23,.55), rgba(10,17,23,0) 40%)' }}
        />
        <div className="absolute inset-0 bg-[#0a1117]/50 lg:hidden" />
        <div className="relative max-w-6xl mx-auto px-4 py-10 sm:py-16 lg:py-20 grid lg:grid-cols-[1fr_360px] gap-8 lg:gap-14 items-center">
          <div className="space-y-5">
            <h1 className="font-display font-bold text-5xl sm:text-6xl lg:text-7xl leading-[1.02]">
              Mỗi bài ôn tập là một vụ án
            </h1>
            <p className="text-base sm:text-lg text-slate-100 max-w-[46ch] leading-relaxed">
              Cả lớp cùng vào hiện trường 3D, trả lời câu hỏi để thu thập manh mối, rồi chỉ ra kẻ đang nói dối.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                disabled={!quickQuiz}
                onClick={() => setShowQuickLaunch(true)}
                className="btn-primary !bg-white !text-navy hover:!bg-slate-200"
              >
                Mở phòng cho lớp
              </button>
              <Link to="/solo" className="btn-outline !bg-navy/60 !text-white !border-white/60 hover:!bg-navy">
                <Compass className="w-5 h-5" /> Chơi một mình
              </Link>
            </div>
            <p className="text-sm text-slate-300">Giáo viên mở phòng được ngay, chưa cần đăng nhập.</p>
          </div>

          {/* Join form, shaped like the scene markers in the game */}
          <form onSubmit={handleJoin} className="order-first lg:order-none relative bg-marker text-navy rounded-2xl p-5 sm:p-6 space-y-3 shadow-2xl">
            <label htmlFor="room-code" className="block font-display font-bold text-3xl leading-none">
              Nhập mã phòng
            </label>
            <input
              id="room-code"
              type="text"
              maxLength={8}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="AB12CD"
              aria-describedby="room-code-help"
              aria-invalid={Boolean(joinError)}
              className="w-full rounded-xl border-2 border-navy bg-white px-3 py-3 text-center font-display font-bold text-4xl tracking-[0.14em] uppercase placeholder:text-slate-300 focus:outline-none focus:ring-4 focus:ring-navy/30"
            />
            <button type="submit" className="btn-primary w-full text-lg !py-3.5">
              Vào phòng
            </button>
            <p id="room-code-help" className="text-sm font-semibold" role={joinError ? 'alert' : undefined}>
              {joinError || 'Mã gồm 6 ký tự, xem trên màn chiếu của giáo viên.'}
            </p>
          </form>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 space-y-14 pt-12">
        <section>
          <h2 className="font-display font-bold text-navy text-3xl sm:text-4xl">Một ván chơi diễn ra thế nào</h2>
          <ol className="mt-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex lg:block gap-4">
                <span className="scene-marker w-12 h-14 text-3xl">{i + 1}</span>
                <div className="lg:mt-3">
                  <h3 className="font-display font-bold text-navy text-2xl leading-tight">{s.title}</h3>
                  <p className="text-sm text-slate-700 mt-1 leading-relaxed">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {cases.length > 0 && (
          <section>
            <h2 className="font-display font-bold text-navy text-3xl sm:text-4xl">Chọn vụ án để điều tra</h2>
            <p className="text-slate-700 mt-1">Mỗi vụ có 6 nghi phạm. Thủ phạm đổi ngẫu nhiên sau mỗi ván.</p>
            <div className="mt-6 grid md:grid-cols-2 gap-5">
              {cases.map((c) => (
                <Link
                  key={c.id}
                  to={`/solo?caseId=${c.id}`}
                  className="group relative block rounded-2xl overflow-hidden bg-navy text-white aspect-[4/3] sm:aspect-[16/10]"
                >
                  <img
                    src={caseCover(c.slug)}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0" style={{ background: 'linear-gradient(0deg, rgba(10,17,23,.94) 12%, rgba(10,17,23,.6) 42%, rgba(10,17,23,0) 70%)' }} />
                  <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
                    <h3 className="font-display font-bold text-2xl sm:text-3xl leading-tight">{c.title}</h3>
                    <p className="text-sm text-slate-200 mt-1 line-clamp-2 max-w-[60ch]">{c.summary}</p>
                    <div className="flex items-center justify-between gap-3 mt-3">
                      <div className="flex gap-1">
                        {c.suspects.map((s) => (
                          <SuspectAvatar key={s.id} suspect={s} size={34} />
                        ))}
                      </div>
                      <span className="text-sm font-bold bg-marker text-navy px-3 py-1.5 rounded-lg shrink-0">Chơi vụ này</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="grid lg:grid-cols-2 gap-8 lg:gap-14 items-start border-t border-navy/20 pt-10">
          <div>
            <h2 className="font-display font-bold text-navy text-3xl sm:text-4xl">Dùng đề của bạn</h2>
            <p className="text-slate-700 mt-2 leading-relaxed max-w-[52ch]">
              Có sẵn 150 câu Tiếng Anh, Toán tư duy, Lịch sử và Đời sống. Hoặc đưa đề của bạn vào từ bất kỳ nguồn nào ở
              đây, xem lại rồi mở phòng.
            </p>
            <div className="flex flex-wrap gap-3 mt-5">
              <Link to="/builder" className="btn-primary">Soạn đề mới</Link>
              <Link to="/library" className="btn-outline">Xem kho đề</Link>
            </div>
          </div>
          <ul className="grid grid-cols-2 gap-x-8">
            {SOURCES.map((s) => (
              <li key={s} className="py-3 border-b border-navy/20 font-semibold text-navy">{s}</li>
            ))}
          </ul>
        </section>
      </div>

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

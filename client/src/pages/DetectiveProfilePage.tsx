import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Award, Search, Trophy, Target, TrendingUp } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../context/AppContext';

export function DetectiveProfilePage() {
  const { code: routeCode } = useParams();
  const navigate = useNavigate();
  const { detectiveCode, setDetectiveCode } = useApp();
  const [inputCode, setInputCode] = useState(routeCode || detectiveCode || '');
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchProfile = async (codeToLoad: string) => {
    const clean = codeToLoad.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/detectives/${clean}`);
      setProfile(res.profile);
      setDetectiveCode(res.profile.code);
    } catch (err: any) {
      setProfile(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const target = routeCode || detectiveCode;
    if (target) {
      setInputCode(target);
      fetchProfile(target);
    }
  }, [routeCode]);

  const progressPct = (() => {
    if (!profile?.rank?.nextMinXp) return 100;
    const span = profile.rank.nextMinXp - profile.rank.minXp;
    const done = profile.xp - profile.rank.minXp;
    return Math.min(100, Math.max(0, Math.round((done / span) * 100)));
  })();

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <div className="dossier-card p-6 bg-paper space-y-4">
        <h1 className="font-display font-black text-navy text-2xl flex items-center gap-2">
          <Award className="w-6 h-6 text-amberx" /> Hồ sơ Mã Thám tử
        </h1>
        <p className="text-sm text-slate-600">
          Không cần email hay mật khẩu — chỉ cần nhập Mã Thám tử ngắn (VD: <code className="bg-paper-dark px-1.5 rounded font-bold">TM-7K9A</code>) để giữ nguyên cấp bậc, huy hiệu và lịch sử tiến bộ trên mọi thiết bị!
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigate(`/detective/${inputCode.trim().toUpperCase()}`);
          }}
          className="flex gap-2"
        >
          <input
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value.toUpperCase())}
            placeholder="Nhập mã TM-XXXX..."
            className="input-field font-black tracking-wider uppercase"
          />
          <button type="submit" className="btn-primary shrink-0">
            <Search className="w-4 h-4" /> Tra cứu
          </button>
        </form>

        {error && <p className="text-sm font-bold text-stamp">{error}</p>}
      </div>

      {loading && <div className="text-center py-8 text-slate-500">Đang tải hồ sơ...</div>}

      {profile && (
        <div className="space-y-5">
          <div className="dossier-card p-6 bg-navy text-white space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-amberx">
                  {profile.code}
                </div>
                <h2 className="font-display font-black text-3xl">{profile.displayName}</h2>
                <div className="text-sm text-amber-200 font-bold mt-0.5">
                  Cấp bậc {profile.rank.level}: {profile.rank.title}
                </div>
              </div>
              <div className="text-right">
                <div className="text-3xl font-black text-amberx">{profile.xp} XP</div>
                <div className="text-xs text-slate-300">
                  {profile.rank.nextMinXp
                    ? `Còn ${profile.rank.nextMinXp - profile.xp} XP lên cấp tiếp`
                    : 'Đã đạt cấp bậc cao nhất!'}
                </div>
              </div>
            </div>

            <div className="h-3 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-amberx transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-3 text-center pt-2">
              <div className="rounded-xl bg-white/10 p-3">
                <Trophy className="w-4 h-4 text-amberx mx-auto mb-1" />
                <div className="font-black text-xl">{profile.gamesPlayed}</div>
                <div className="text-[11px] text-slate-300">Ván đã chơi</div>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <Target className="w-4 h-4 text-emerald-400 mx-auto mb-1" />
                <div className="font-black text-xl">{profile.casesSolved}</div>
                <div className="text-[11px] text-slate-300">Vụ án phá đúng</div>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <TrendingUp className="w-4 h-4 text-sky-300 mx-auto mb-1" />
                <div className="font-black text-xl">{profile.avgAccuracy}%</div>
                <div className="text-[11px] text-slate-300">Độ chính xác</div>
              </div>
            </div>
          </div>

          <div className="dossier-card p-5 bg-paper space-y-3">
            <h3 className="font-display font-bold text-navy text-lg">
              Huy hiệu đã đạt ({profile.badgeDetails.length})
            </h3>
            {profile.badgeDetails.length === 0 ? (
              <p className="text-sm text-slate-500 italic">Hoàn thành ván đầu tiên để mở huy hiệu!</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {profile.badgeDetails.map((b: any) => (
                  <div
                    key={b.code}
                    className="flex items-center gap-3 p-3 rounded-xl border-2 border-amberx/30 bg-amberx-light/30"
                  >
                    <span className="text-2xl">{b.icon}</span>
                    <div>
                      <div className="font-bold text-navy text-sm">{b.name}</div>
                      <div className="text-xs text-slate-600">{b.description}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

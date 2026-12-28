import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Users, User, Play, Clock, Map, ListChecks } from 'lucide-react';
import type { DetectiveCaseData, GameFormat } from '@shared/types';
import { apiFetch } from '../lib/api';

interface Props {
  quizId: string;
  quizTitle: string;
  isQuickHost?: boolean;
  onClose: () => void;
}

export function LaunchRoomModal({ quizId, quizTitle, isQuickHost = false, onClose }: Props) {
  const navigate = useNavigate();
  const [cases, setCases] = useState<DetectiveCaseData[]>([]);
  const [caseId, setCaseId] = useState('');
  const [gameFormat, setGameFormat] = useState<GameFormat>('EXPLORATION');
  const [explorationMinutes, setExplorationMinutes] = useState(10);
  const [mode, setMode] = useState<'INDIVIDUAL' | 'TEAM'>('INDIVIDUAL');
  const [teamCount, setTeamCount] = useState(3);
  const [defaultTimeSec, setDefaultTimeSec] = useState(30);
  const [calculationExtraSec, setCalculationExtraSec] = useState(15);
  const [allowLateJoin, setAllowLateJoin] = useState(true);
  const [requireApproval, setRequireApproval] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ cases: DetectiveCaseData[] }>('/api/cases')
      .then((res) => {
        setCases(res.cases);
        if (res.cases[0]) setCaseId(res.cases[0].id);
      })
      .catch(() => {});
  }, []);

  const handleCreate = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/rooms/create', {
        method: 'POST',
        body: JSON.stringify({
          quizId,
          caseId,
          isQuickHost,
          settings: {
            gameFormat,
            mode,
            teamCount,
            defaultTimeSec,
            explorationTimeSec: explorationMinutes * 60,
            calculationExtraSec,
            allowLateJoin,
            requireApproval,
            maxMistakes: 3,
            shuffleOptions: true,
          },
        }),
      });
      sessionStorage.setItem(`ptt_host_${res.roomCode}`, res.hostToken);
      navigate(`/host/${res.roomCode}`);
    } catch (err: any) {
      setError(err.message || 'Không thể mở phòng.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-navy/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="dossier-card w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5 bg-paper">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="stamp-badge bg-amberx-light text-amber-900 border-amberx/40 mb-1">
              Mở phòng điều tra 2.0
            </span>
            <h2 className="font-display font-black text-navy text-xl">{quizTitle}</h2>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-paper-dark text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-stamp-light text-stamp text-sm font-semibold">{error}</div>
        )}

        {/* Format selection */}
        <div>
          <label className="text-xs font-extrabold uppercase tracking-wide text-navy mb-2 block">
            1. Hình thức chơi
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setGameFormat('EXPLORATION')}
              className={`p-3 rounded-xl border-2 text-left transition ${
                gameFormat === 'EXPLORATION'
                  ? 'border-amberx bg-amberx-light/55 shadow-card'
                  : 'border-navy/15 bg-white hover:border-navy/35'
              }`}
            >
              <div className="font-bold text-navy text-sm flex items-center gap-1.5">
                <Map className="w-4 h-4 text-amberx" /> Khám phá Hiện trường 2D
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Mặc định • Nhân vật tự đi tìm câu hỏi, khóa 60s & chìa khóa ẩn, đua phá án!
              </div>
            </button>
            <button
              type="button"
              onClick={() => setGameFormat('CLASSIC')}
              className={`p-3 rounded-xl border-2 text-left transition ${
                gameFormat === 'CLASSIC'
                  ? 'border-navy bg-navy text-white'
                  : 'border-navy/15 bg-white hover:border-navy/35'
              }`}
            >
              <div className="font-bold text-sm flex items-center gap-1.5">
                <ListChecks className="w-4 h-4" /> Quiz bấm từng câu (Cổ điển)
              </div>
              <div className="text-[11px] opacity-80 mt-0.5">
                Giáo viên điều khiển chuyển từng câu trên màn chiếu cho cả lớp.
              </div>
            </button>
          </div>
        </div>

        {/* Case selection */}
        <div>
          <label className="text-xs font-extrabold uppercase tracking-wide text-navy mb-2 block">
            2. Chọn vụ án mạng & bản đồ 2D
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {cases.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCaseId(c.id)}
                className={`p-3 rounded-xl border-2 text-left transition ${
                  caseId === c.id
                    ? 'border-stamp bg-stamp-light/40 shadow-card'
                    : 'border-navy/15 bg-white hover:border-navy/35'
                }`}
              >
                <div className="font-bold text-navy text-sm">{c.title}</div>
                <div className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{c.summary}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Mode selection */}
        <div>
          <label className="text-xs font-extrabold uppercase tracking-wide text-navy mb-2 block">
            3. Chế độ đội nhóm
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode('INDIVIDUAL')}
              className={`p-2.5 rounded-xl border-2 flex items-center justify-center gap-2 font-bold text-sm ${
                mode === 'INDIVIDUAL' ? 'border-navy bg-navy text-white' : 'border-navy/20 bg-white text-navy'
              }`}
            >
              <User className="w-4 h-4" /> Cá nhân
            </button>
            <button
              type="button"
              onClick={() => setMode('TEAM')}
              className={`p-2.5 rounded-xl border-2 flex items-center justify-center gap-2 font-bold text-sm ${
                mode === 'TEAM' ? 'border-navy bg-navy text-white' : 'border-navy/20 bg-white text-navy'
              }`}
            >
              <Users className="w-4 h-4" /> Theo đội
            </button>
          </div>
          {mode === 'TEAM' && (
            <div className="mt-2.5 p-3 rounded-xl bg-clue-light/40 border border-clue/25 flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-teal-950">Số đội (chia sẻ bằng chứng & tính điểm TB):</span>
              <select
                value={teamCount}
                onChange={(e) => setTeamCount(Number(e.target.value))}
                className="rounded-lg border-2 border-clue/40 bg-white px-2.5 py-1 text-sm font-bold text-navy"
              >
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>{n} đội</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Timers */}
        {gameFormat === 'EXPLORATION' ? (
          <div>
            <label className="text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> Tổng thời gian điều tra vụ án (phút)
            </label>
            <input
              type="number"
              min={3}
              max={60}
              value={explorationMinutes}
              onChange={(e) => setExplorationMinutes(Number(e.target.value) || 10)}
              className="input-field !py-2 text-sm font-bold max-w-[180px]"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> Thời gian mỗi câu (giây)
              </label>
              <input
                type="number"
                min={10}
                max={180}
                value={defaultTimeSec}
                onChange={(e) => setDefaultTimeSec(Number(e.target.value) || 30)}
                className="input-field !py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 mb-1 block">
                Cộng giờ câu tính toán (giây)
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={calculationExtraSec}
                onChange={(e) => setCalculationExtraSec(Number(e.target.value) || 0)}
                className="input-field !py-2 text-sm font-bold"
              />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 text-sm">
          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
            <input type="checkbox" checked={allowLateJoin} onChange={(e) => setAllowLateJoin(e.target.checked)} />
            Cho phép học sinh vào trễ sau khi bắt đầu
          </label>
          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
            <input type="checkbox" checked={requireApproval} onChange={(e) => setRequireApproval(e.target.checked)} />
            Giáo viên duyệt tên từng học sinh trước khi vào chơi
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-navy/10">
          <button type="button" onClick={onClose} className="btn-outline">Hủy</button>
          <button type="button" disabled={loading || !caseId} onClick={handleCreate} className="btn-amber">
            <Play className="w-4 h-4" />
            {loading ? 'Đang mở phòng...' : 'Tạo phòng & Hiện mã QR'}
          </button>
        </div>
      </div>
    </div>
  );
}

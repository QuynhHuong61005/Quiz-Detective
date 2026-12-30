import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import {
  Play,
  Pause,
  Plus,
  Lock,
  Unlock,
  Users,
  Clock,
  AlertTriangle,
  Flag,
  CheckCircle2,
  X,
  BarChart3,
  Edit3,
  UserX,
  ShieldAlert,
  Copy,
} from 'lucide-react';
import type { ExplorationPeerPos, HostRoomSnapshot, PeersDeltaPayload, QuestionOption } from '@shared/types';
import { MathText } from '../components/MathText';
import { SuspectAvatar } from '../components/SuspectAvatar';
import { AccessibilityBar } from '../components/AccessibilityBar';
import { Act1StoryIntro } from '../components/Act1StoryIntro';
import { Leaderboard } from '../components/Leaderboard';
import { CrimeSceneMap } from '../components/CrimeSceneMap';

export function HostRoomPage() {
  const { roomCode = '' } = useParams();
  const code = roomCode.toUpperCase();
  const hostToken = sessionStorage.getItem(`ptt_host_${code}`) || '';
  const socketRef = useRef<Socket | null>(null);

  const [snap, setSnap] = useState<HostRoomSnapshot | null>(null);
  const [livePeers, setLivePeers] = useState<ExplorationPeerPos[]>([]);
  const [error, setError] = useState('');
  const [timeLeft, setTimeLeft] = useState(0);
  const [copied, setCopied] = useState(false);

  const [fixModal, setFixModal] = useState<{
    questionId: string;
    prompt: string;
    type: string;
    options: QuestionOption[];
    correctAnswer: string | string[];
    explanation: string;
  } | null>(null);

  useEffect(() => {
    if (!hostToken) {
      setError('Không tìm thấy phiên điều khiển giáo viên cho phòng này. Hãy mở lại phòng từ Kho đề.');
      return;
    }

    const socket = io({ transports: ['websocket', 'polling'], withCredentials: true });
    socketRef.current = socket;

    const attach = () => {
      socket.emit('host:attach', { roomCode: code, hostToken }, (res: any) => {
        if (res?.ok) {
          setSnap(res.snapshot);
          setLivePeers(res.snapshot?.peers || []);
          setError('');
        } else {
          setError(res?.error || 'Không thể kết nối phòng điều khiển.');
        }
      });
    };

    socket.on('connect', attach);
    socket.on('room:host_state', (next: HostRoomSnapshot) => {
      setSnap(next);
      setLivePeers(next.peers || []);
    });
    socket.on('room:peers', (payload: { peers: ExplorationPeerPos[] }) => {
      setLivePeers(payload?.peers || []);
    });
    socket.on('room:peers_delta', (payload: PeersDeltaPayload) => {
      if (!payload?.updated?.length && !payload?.removedIds?.length) return;
      setLivePeers((prev) => {
        const byId = new Map(prev.map((p) => [p.id, p]));
        for (const p of payload.updated || []) byId.set(p.id, p);
        for (const rid of payload.removedIds || []) byId.delete(rid);
        return Array.from(byId.values());
      });
    });

    return () => {
      socket.disconnect();
    };
  }, [code, hostToken]);

  useEffect(() => {
    const endAt = snap?.phase === 'EXPLORING' ? snap.explorationEndsAt : snap?.questionEndsAt;
    if (!snap || !endAt || (snap.phase !== 'QUESTION' && snap.phase !== 'EXPLORING')) return;
    const update = () => setTimeLeft(Math.max(0, Math.ceil((endAt - Date.now()) / 1000)));
    update();
    if (snap.paused) return;
    const t = setInterval(update, 300);
    return () => clearInterval(t);
  }, [snap?.phase, snap?.explorationEndsAt, snap?.questionEndsAt, snap?.paused]);

  const emitHost = (event: string, extra: Record<string, any> = {}) => {
    socketRef.current?.emit(event, { roomCode: code, hostToken, ...extra });
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
  };

  if (error && !snap) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <div className="dossier-card p-8 bg-paper space-y-3">
          <AlertTriangle className="w-10 h-10 text-stamp mx-auto" />
          <p className="font-bold text-navy">{error}</p>
          <Link to="/library" className="btn-amber">Về Kho bộ câu hỏi</Link>
        </div>
      </div>
    );
  }

  if (!snap) {
    return <div className="text-center py-20 text-slate-600 font-bold">Đang mở bảng chỉ huy giáo viên...</div>;
  }

  const culprit = snap.caseData.suspects.find((s) => s.id === snap.culpritId);
  const openErrorReports = snap.errorReports.filter((r) => !r.resolved);
  const hostStatements: Record<string, string> = {};
  for (const s of snap.caseData.suspects) {
    hostStatements[s.id] = s.id === snap.culpritId ? s.lieStatement || s.alibi : s.truthStatement || s.alibi;
  }

  return (
    <div className="min-h-screen bg-parchment pb-10">
      <div className="bg-navy text-white px-4 py-3 sticky top-0 z-20 shadow-md">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="px-3 py-1 rounded-xl bg-marker text-navy font-black tracking-[0.12em] text-xl">
              {snap.roomCode}
            </span>
            <div>
              <div className="font-display font-bold text-sm sm:text-base leading-tight">{snap.quizTitle}</div>
              <div className="text-xs text-amber-200 font-semibold">
                {snap.caseData.title} • {snap.settings.gameFormat === 'EXPLORATION' ? 'Khám phá Hiện trường 3D' : 'Quiz cổ điển'} • {snap.settings.mode === 'TEAM' ? `${snap.teams.length} đội` : 'Cá nhân'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => emitHost('host:update_settings', { settings: { locked: !snap.settings.locked } })}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 border ${
                snap.settings.locked ? 'bg-stamp border-stamp text-white' : 'bg-white/10 border-white/25 text-white hover:bg-white/20'
              }`}
            >
              {snap.settings.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              {snap.settings.locked ? 'Đã khóa' : 'Khóa phòng'}
            </button>
            <button
              type="button"
              onClick={() => emitHost('host:update_settings', { settings: { allowLateJoin: !snap.settings.allowLateJoin } })}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 border border-white/25 hover:bg-white/20"
            >
              Vào trễ: {snap.settings.allowLateJoin ? 'BẬT' : 'TẮT'}
            </button>
            <AccessibilityBar compact />
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
        {(openErrorReports.length > 0 || snap.tabAlerts.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {openErrorReports.length > 0 && (
              <div className="dossier-card p-3.5 bg-stamp-light/60 !border-stamp flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-stamp">
                  <Flag className="w-5 h-5 shrink-0" />
                  <span>{openErrorReports.length} báo lỗi đề! (Câu {openErrorReports[0].questionNumber} bởi {openErrorReports[0].playerName})</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const r = openErrorReports[0];
                    const qs = snap.questionSummaries.find((q) => q.id === r.questionId);
                    if (qs) setFixModal({ questionId: qs.id, prompt: qs.prompt, type: qs.type, options: qs.options, correctAnswer: qs.correctAnswer, explanation: qs.explanation || '' });
                  }}
                  className="btn-stamp !py-1.5 !px-3 text-xs shrink-0"
                >
                  Sửa & Chấm lại
                </button>
              </div>
            )}
            {snap.tabAlerts.length > 0 && (
              <div className={`dossier-card p-3.5 flex items-center gap-2 text-xs font-bold ${snap.tabAlerts[0].penaltyPoints ? 'bg-stamp-light/70 !border-stamp text-stamp' : 'bg-amberx-light/70 !border-amberx text-amber-950'}`}>
                <ShieldAlert className={`w-5 h-5 shrink-0 ${snap.tabAlerts[0].penaltyPoints ? 'text-stamp' : 'text-amberx'}`} />
                <span>
                  Rời màn hình: <strong>{snap.tabAlerts[0].playerName}</strong> ({snap.tabAlerts[0].count} lần
                  {snap.tabAlerts[0].penaltyPoints ? ` • -${snap.tabAlerts[0].penaltyPoints}đ` : ''})
                </span>
              </div>
            )}
          </div>
        )}

        {/* LOBBY */}
        {snap.phase === 'LOBBY' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 dossier-card p-6 bg-paper text-center space-y-4">
              <div className="text-xs font-bold text-amberx">
                Học sinh quét mã QR để vào phòng
              </div>
              <img src={snap.qrDataUrl} alt="QR code" className="w-60 h-60 mx-auto rounded-2xl border-4 border-navy/15 bg-white p-2" />
              <div className="text-5xl font-black tracking-[0.22em] text-navy">{snap.roomCode}</div>
              <div className="flex items-center justify-center gap-2 text-xs">
                <code className="bg-paper-dark px-2.5 py-1.5 rounded-lg text-navy font-bold truncate max-w-[260px]">{snap.joinUrl}</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(snap.joinUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="btn-outline !py-1.5 !px-2.5 text-xs"
                >
                  <Copy className="w-3.5 h-3.5" /> {copied ? 'Đã chép' : 'Chép'}
                </button>
              </div>
              <button
                type="button"
                disabled={snap.players.length === 0}
                onClick={() => emitHost('host:start_intro')}
                className="btn-amber w-full text-lg !py-4"
              >
                <Play className="w-5 h-5" /> Bắt đầu với {snap.players.length} học sinh
              </button>
            </div>

            <div className="lg:col-span-7 dossier-card p-5 bg-paper space-y-4">
              <h2 className="font-display font-black text-navy text-xl flex items-center gap-2">
                <Users className="w-5 h-5" /> Phòng chờ ({snap.players.length})
              </h2>
              {snap.players.length === 0 ? (
                <div className="py-12 text-center text-slate-400 font-semibold">Đang chờ học sinh vào phòng...</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {snap.players.map((p) => (
                    <div key={p.id} className={`p-3 rounded-xl border-2 flex items-center justify-between gap-2 ${p.approved ? 'bg-white border-navy/15' : 'bg-amberx-light/50 border-amberx'}`}>
                      <div className="min-w-0">
                        <div className="font-bold text-navy text-sm truncate flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${p.connected ? 'bg-clue' : 'bg-slate-300'}`} />
                          {p.displayName}
                        </div>
                        {p.teamId && <div className="text-xs text-slate-500">{snap.teams.find((t) => t.id === p.teamId)?.name}</div>}
                      </div>
                      <div className="flex items-center gap-1">
                        {!p.approved && (
                          <button type="button" onClick={() => emitHost('host:approve_player', { playerId: p.id, approved: true })} className="px-2 py-1 rounded-lg bg-clue text-white text-xs font-bold">
                            Duyệt
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => emitHost('host:player_extra_time', { playerId: p.id, enabled: !p.needsExtraTime })}
                          className={`px-2 py-1 rounded-lg text-xs font-bold border ${p.needsExtraTime ? 'bg-marker text-navy border-amberx' : 'bg-paper text-slate-600 border-navy/20'}`}
                        >
                          +15s
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const n = window.prompt('Đổi tên hiển thị:', p.displayName);
                            if (n?.trim()) emitHost('host:rename_player', { playerId: p.id, newName: n.trim() });
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-paper-dark"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => emitHost('host:kick_player', { playerId: p.id })} className="p-1.5 rounded-lg text-stamp hover:bg-stamp-light">
                          <UserX className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ACT 1: SYNCHRONIZED STORY & VOICE */}
        {snap.phase === 'INTRO' && (
          <Act1StoryIntro
            caseData={snap.caseData}
            suspectStatements={hostStatements}
            introStartedAt={snap.introStartedAt}
            actionSlot={
              <button
                type="button"
                onClick={() =>
                  emitHost(snap.settings.gameFormat === 'EXPLORATION' ? 'host:start_exploration' : 'host:next_question')
                }
                className="btn-amber text-lg !px-8 !py-4"
              >
                <Play className="w-5 h-5" />
                {snap.settings.gameFormat === 'EXPLORATION'
                  ? 'Bắt đầu điều tra'
                  : 'Chiếu câu hỏi đầu tiên'}
              </button>
            }
          />
        )}

        {/* EXPLORING: HOST COMMAND CENTER RADAR */}
        {snap.phase === 'EXPLORING' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 space-y-3">
              <div className="dossier-card p-3.5 bg-paper flex items-center justify-between gap-3 flex-wrap">
                <span className={`inline-flex items-center gap-1.5 text-2xl font-black px-4 py-1 rounded-xl ${timeLeft <= 60 ? 'bg-stamp text-white' : 'bg-amberx-light text-amber-900'}`}>
                  <Clock className="w-5 h-5" /> {snap.paused ? 'TẠM DỪNG' : formatTimer(timeLeft)}
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" onClick={() => emitHost('host:toggle_pause')} className="btn-outline !py-2 text-xs">
                    {snap.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    {snap.paused ? 'Tiếp tục' : 'Tạm dừng'}
                  </button>
                  <button type="button" onClick={() => emitHost('host:add_time', { seconds: 120 })} className="btn-outline !py-2 text-xs !border-amberx !text-amber-900">
                    <Plus className="w-4 h-4" /> +2 phút
                  </button>
                  <button type="button" onClick={() => emitHost('host:finish')} className="btn-stamp !py-2 text-xs">
                    Kết thúc & Công bố thủ phạm
                  </button>
                </div>
              </div>

              <CrimeSceneMap
                caseData={snap.caseData}
                hotspots={
                  snap.hotspots && snap.hotspots.length > 0
                    ? snap.hotspots
                    : (snap.caseData.hotspots || []).slice(0, snap.totalQuestions).map((h, i) => ({
                        hotspotId: h.id,
                        label: h.label,
                        roomId: h.roomId,
                        x: h.x,
                        y: h.y,
                        icon: h.icon,
                        questionId: snap.questionSummaries[i]?.id || h.id,
                        questionNumber: i + 1,
                        status: 'AVAILABLE',
                        lockedUntilMs: null,
                      }))
                }
                visibleKeySpots={snap.caseData.keySpots || []}
                peers={livePeers}
                myX={0}
                myY={0}
                myAvatarId="navy"
                myName="GV"
                keysHeld={0}
                eligibleToAccuse={false}
                readOnlyHost
                paused={snap.paused}
                hud={
                  <div className="flex items-center gap-4 flex-wrap">
                    <span className="px-3 py-1 rounded-xl bg-marker text-navy font-bold tracking-[0.12em] text-xl">{snap.roomCode}</span>
                    <span className={`inline-flex items-center gap-1.5 text-2xl font-bold tabular-nums px-3 rounded-xl ${timeLeft <= 60 ? 'bg-stamp' : ''}`}>
                      <Clock className="w-5 h-5" /> {snap.paused ? 'Tạm dừng' : formatTimer(timeLeft)}
                    </span>
                    <button type="button" onClick={() => emitHost('host:toggle_pause')} className="btn-outline !py-1.5 text-sm">
                      {snap.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                      {snap.paused ? 'Tiếp tục' : 'Tạm dừng'}
                    </button>
                  </div>
                }
                aside={
                  <>
                    <Leaderboard
                      title={snap.settings.mode === 'TEAM' ? 'Xếp hạng đội' : 'Bảng xếp hạng'}
                      entries={snap.leaderboard}
                      totalQuestions={snap.totalQuestions}
                    />
                    {snap.settings.mode === 'TEAM' && (
                      <Leaderboard title="Xếp hạng từng người" entries={snap.playerLeaderboard} totalQuestions={snap.totalQuestions} />
                    )}
                  </>
                }
                onMove={() => {}}
              />
            </div>

            <div className="lg:col-span-4 space-y-4">
              <Leaderboard
                title={snap.settings.mode === 'TEAM' ? 'Xếp hạng đội' : 'Bảng xếp hạng'}
                entries={snap.leaderboard}
                totalQuestions={snap.totalQuestions}
                note={`Phá án đúng được xếp trên, ai nhanh hơn đứng trước. Đã buộc tội: ${snap.accusationSummary?.submittedCount ?? 0}/${snap.players.length}`}
              />
              {snap.settings.mode === 'TEAM' && (
                <Leaderboard title="Xếp hạng từng người" entries={snap.playerLeaderboard} totalQuestions={snap.totalQuestions} />
              )}
            </div>
          </div>
        )}

        {/* CLASSIC QUESTION & REVEAL */}
        {(snap.phase === 'QUESTION' || snap.phase === 'REVEAL') && snap.currentQuestion && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 dossier-card p-6 bg-paper space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="stamp-badge bg-navy text-white border-navy">
                  Câu {snap.currentQuestionIndex + 1} / {snap.totalQuestions}
                </span>
                {snap.phase === 'QUESTION' ? (
                  <span className="text-2xl font-black text-amber-900 bg-amberx-light px-4 py-1 rounded-xl">
                    {snap.paused ? 'TẠM DỪNG' : `${timeLeft}s`}
                  </span>
                ) : (
                  <span className="stamp-badge bg-clue-light text-clue border-clue/40">
                    <CheckCircle2 className="w-4 h-4" /> Đã chốt
                  </span>
                )}
              </div>
              <h2 className="font-display font-bold text-navy text-2xl sm:text-3xl">
                <MathText text={snap.currentQuestion.prompt} />
              </h2>
              {snap.phase === 'QUESTION' ? (
                <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-navy/10">
                  <button type="button" onClick={() => emitHost('host:toggle_pause')} className="btn-outline">
                    {snap.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    {snap.paused ? 'Tiếp tục' : 'Tạm dừng'}
                  </button>
                  <button type="button" onClick={() => emitHost('host:add_time', { seconds: 15 })} className="btn-outline !border-amberx">
                    +15s
                  </button>
                  <button type="button" onClick={() => emitHost('host:reveal')} className="btn-primary ml-auto">
                    Chốt đáp án
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-navy/10">
                  <button
                    type="button"
                    onClick={() => {
                      const q = snap.currentQuestion!;
                      setFixModal({ questionId: q.id, prompt: q.prompt, type: q.type, options: q.options, correctAnswer: q.correctAnswer, explanation: q.explanation || '' });
                    }}
                    className="btn-outline text-xs !text-stamp"
                  >
                    Sửa đáp án & Chấm lại
                  </button>
                  <button type="button" onClick={() => emitHost('host:next_question')} className="btn-amber">
                    {snap.currentQuestionIndex + 1 < snap.totalQuestions ? 'Câu tiếp theo' : 'Sang bước buộc tội'}
                  </button>
                </div>
              )}
            </div>
            <div className="lg:col-span-4 space-y-4">
              <Leaderboard
                title={snap.settings.mode === 'TEAM' ? 'Xếp hạng đội' : 'Bảng xếp hạng'}
                entries={snap.leaderboard}
                totalQuestions={snap.totalQuestions}
              />
              {snap.settings.mode === 'TEAM' && (
                <Leaderboard title="Xếp hạng từng người" entries={snap.playerLeaderboard} totalQuestions={snap.totalQuestions} />
              )}
            </div>
          </div>
        )}

        {/* CLASSIC ACCUSATION */}
        {snap.phase === 'ACCUSATION' && (
          <div className="dossier-card p-8 bg-paper text-center space-y-5 max-w-3xl mx-auto">
            <h2 className="font-display font-black text-navy text-3xl">Các thám tử đang buộc tội thủ phạm!</h2>
            <p>Đã gửi: <strong>{snap.accusationSummary?.submittedCount ?? 0} / {snap.accusationSummary?.eligibleCount ?? 0}</strong></p>
            <button type="button" onClick={() => emitHost('host:finish')} className="btn-stamp text-lg !px-8 !py-4">
              Công bố thủ phạm & Xếp hạng!
            </button>
          </div>
        )}

        {/* FINISHED */}
        {snap.phase === 'FINISHED' && culprit && (
          <div className="space-y-6">
            <div className="dossier-card p-7 bg-navy text-white flex items-center gap-6 flex-wrap">
              {!snap.personalizedCulprits && <SuspectAvatar suspect={culprit} size={96} />}
              <div className="space-y-1.5 flex-1 min-w-[240px]">
                <span className="text-xs font-bold text-marker">
                  {snap.personalizedCulprits
                    ? `Kịch bản thủ phạm cá nhân hóa • ${snap.accusationSummary?.solvedCount ?? 0}/${snap.players.length} thám tử phá án đúng`
                    : `Lời giải vụ án • ${snap.accusationSummary?.solvedCount ?? 0} thám tử phá đúng`}
                </span>
                <h2 className="font-display font-black text-3xl">
                  {snap.personalizedCulprits
                    ? `Tổng kết vụ án: ${snap.caseData.title}`
                    : `Thủ phạm: ${culprit.name}`}
                </h2>
                {!snap.personalizedCulprits && culprit.contradictionLabel && (
                  <p className="text-xs text-red-200 font-bold">Mâu thuẫn vạch trần: {culprit.contradictionLabel}</p>
                )}
                <p className="text-sm text-slate-200">
                  {snap.personalizedCulprits
                    ? snap.settings.mode === 'TEAM'
                      ? 'Mỗi đội được giao một kịch bản thủ phạm và bộ manh mối riêng để chống nhắc bài. Mỗi học sinh đang xem lời kết vụ án của riêng đội mình.'
                      : 'Mỗi học sinh được giao một kịch bản thủ phạm và bộ manh mối riêng để chống nhắc bài. Mỗi em đang xem lời kết vụ án của riêng mình trên màn hình.'
                    : snap.resolutionText}
                </p>
              </div>
              {!snap.isQuickHost && (
                <Link to="/reports" className="btn-amber">
                  <BarChart3 className="w-4 h-4" /> Xem báo cáo
                </Link>
              )}
            </div>

            <Leaderboard wide
              title={snap.settings.mode === 'TEAM' ? 'Xếp hạng đội' : 'Bảng xếp hạng chung cuộc'}
              entries={snap.leaderboard}
              totalQuestions={snap.totalQuestions}
            />
            {snap.settings.mode === 'TEAM' && (
              <Leaderboard wide title="Xếp hạng từng người" entries={snap.playerLeaderboard} totalQuestions={snap.totalQuestions} />
            )}
          </div>
        )}
      </div>

      {/* Fix Question & Regrade Modal */}
      {fixModal && (
        <div className="fixed inset-0 z-50 bg-navy/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="dossier-card p-6 w-full max-w-lg bg-paper space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display font-black text-navy text-lg">Sửa đáp án & Chấm lại toàn bộ lớp</h3>
              <button type="button" onClick={() => setFixModal(null)} className="p-1.5 rounded-lg hover:bg-paper-dark">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm font-semibold text-slate-700"><MathText text={fixModal.prompt} /></p>
            {fixModal.type === 'SHORT_ANSWER' ? (
              <input
                value={(Array.isArray(fixModal.correctAnswer) ? fixModal.correctAnswer : [fixModal.correctAnswer]).join(' / ')}
                onChange={(e) => setFixModal({ ...fixModal, correctAnswer: e.target.value.split('/').map((s) => s.trim()) })}
                className="input-field"
              />
            ) : (
              <div className="space-y-2">
                {fixModal.options.map((opt) => {
                  const isMulti = fixModal.type === 'MULTI_CHOICE';
                  const checked = isMulti
                    ? Array.isArray(fixModal.correctAnswer) && fixModal.correctAnswer.includes(opt.id)
                    : String(fixModal.correctAnswer) === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (isMulti) {
                          const arr = Array.isArray(fixModal.correctAnswer) ? fixModal.correctAnswer : [];
                          setFixModal({
                            ...fixModal,
                            correctAnswer: arr.includes(opt.id) ? arr.filter((x) => x !== opt.id) : [...arr, opt.id],
                          });
                        } else {
                          setFixModal({ ...fixModal, correctAnswer: opt.id });
                        }
                      }}
                      className={`w-full p-2.5 rounded-xl border-2 text-left text-sm font-semibold ${checked ? 'bg-clue-light border-clue' : 'bg-white border-navy/15'}`}
                    >
                      {checked ? '✓ ' : ''}<MathText text={opt.text} />
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setFixModal(null)} className="btn-outline">Hủy</button>
              <button
                type="button"
                onClick={() => {
                  emitHost('host:fix_question_and_regrade', fixModal);
                  setFixModal(null);
                }}
                className="btn-amber"
              >
                Lưu & Chấm lại!
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

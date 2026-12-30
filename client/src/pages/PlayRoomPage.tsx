import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import {
  Clock,
  BookOpen,
  Volume2,
  Flag,
  CheckCircle2,
  XCircle,
  WifiOff,
  Award,
  Search,
  X,
  KeyRound,
  Lock,
  Trophy,
} from 'lucide-react';
import type {
  ExplorationHotspotState,
  ExplorationPeerPos,
  MagnifierHint,
  MapKeySpotDef,
  PeersDeltaPayload,
  PlayerRoomSnapshot,
  PublicQuestionData,
  Suspect,
} from '@shared/types';
import { apiFetch } from '../lib/api';
import { useApp } from '../context/AppContext';
import { playTone, speakVietnamese } from '../lib/sound';
import { MathText } from '../components/MathText';
import { QuestionInput } from '../components/QuestionInput';
import { DetectiveNotebook } from '../components/DetectiveNotebook';
import { SuspectAvatar } from '../components/SuspectAvatar';
import { AccessibilityBar } from '../components/AccessibilityBar';
import { AvatarPicker } from '../components/AvatarPicker';
import { Act1StoryIntro } from '../components/Act1StoryIntro';
import { CrimeSceneMap } from '../components/CrimeSceneMap';
import { AccusationModal } from '../components/AccusationModal';

export function PlayRoomPage() {
  const { roomCode = '' } = useParams();
  const code = roomCode.toUpperCase();
  const { detectiveCode, setDetectiveCode, soundEnabled } = useApp();

  const tokenStorageKey = `ptt_player_${code}`;
  const socketRef = useRef<Socket | null>(null);
  const pendingAnswerRef = useRef<{ questionId: string; answer: string | string[] } | null>(null);

  const [roomInfo, setRoomInfo] = useState<any>(null);
  const [infoError, setInfoError] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatarId, setAvatarId] = useState('classic');
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  const [participantToken, setParticipantToken] = useState<string>(() => {
    try {
      return sessionStorage.getItem(tokenStorageKey) || '';
    } catch {
      return '';
    }
  });
  const [snap, setSnap] = useState<PlayerRoomSnapshot | null>(null);
  const [livePeers, setLivePeers] = useState<ExplorationPeerPos[]>([]);
  const [connected, setConnected] = useState(true);
  const [timeLeft, setTimeLeft] = useState(0);
  const [showNotebook, setShowNotebook] = useState(false);
  const [eliminatedIds, setEliminatedIds] = useState<string[]>([]);
  const [magnifierHint, setMagnifierHint] = useState<MagnifierHint | null>(null);
  const [accuseId, setAccuseId] = useState<string | null>(null);
  const [kickedMsg, setKickedMsg] = useState('');
  const [reportSent, setReportSent] = useState(false);

  // 2D Exploration modals & toast
  const [activeHotspot, setActiveHotspot] = useState<{ hs: ExplorationHotspotState; question: PublicQuestionData; openedAt: number } | null>(null);
  const [hotspotTimeLeft, setHotspotTimeLeft] = useState<number | null>(null);
  const [hotspotFeedback, setHotspotFeedback] = useState<{ isCorrect: boolean; timedOut?: boolean; pointsEarned?: number; explanation?: string; clueText?: string; lockedSec?: number } | null>(null);
  const [showAccuseModal, setShowAccuseModal] = useState(false);
  const [talkSuspect, setTalkSuspect] = useState<Suspect | null>(null);
  const [toast, setToast] = useState<string>('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 4000);
  };

  useEffect(() => {
    apiFetch(`/api/rooms/${code}/info`)
      .then((info) => {
        setRoomInfo(info);
        if (info.teams?.[0]) setSelectedTeamId(info.teams[0].id);
      })
      .catch((err) => setInfoError(err.message));
  }, [code]);

  useEffect(() => {
    const socket = io({ transports: ['websocket', 'polling'], withCredentials: true });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      const savedToken = sessionStorage.getItem(tokenStorageKey) || '';
      if (savedToken) {
        socket.emit(
          'player:join',
          { roomCode: code, displayName: displayName || 'Thám tử', avatarId, participantToken: savedToken },
          (res: any) => {
            if (res?.ok) {
              setSnap(res.snapshot);
              setLivePeers(res.snapshot?.peers || []);
              if (res.snapshot?.me?.detectiveCode) setDetectiveCode(res.snapshot.me.detectiveCode);
              const pending = pendingAnswerRef.current;
              if (pending && res.snapshot?.currentQuestion?.id === pending.questionId && !res.snapshot.me.hasAnsweredCurrent) {
                socket.emit('player:submit_answer', {
                  roomCode: code,
                  participantToken: savedToken,
                  answer: pending.answer,
                });
                pendingAnswerRef.current = null;
              }
            }
          },
        );
      }
    });

    socket.on('disconnect', () => setConnected(false));

    socket.on('room:player_state', (next: PlayerRoomSnapshot) => {
      setSnap((prev) => {
        const merged: PlayerRoomSnapshot = {
          ...next,
          caseData: next.caseData ?? prev?.caseData!,
          suspectStatements: next.suspectStatements ?? prev?.suspectStatements ?? {},
          evidenceOptions: next.evidenceOptions ?? prev?.evidenceOptions ?? [],
        };
        if (prev?.phase !== 'REVEAL' && merged.phase === 'REVEAL' && merged.revealResult) {
          playTone(
            merged.revealResult.isCorrect
              ? merged.revealResult.unlockedClue
                ? 'clue'
                : 'correct'
              : 'wrong',
            soundEnabled,
          );
        }
        if (prev?.phase !== 'FINISHED' && merged.phase === 'FINISHED') {
          playTone(merged.me.accusationCorrect ? 'win' : 'wrong', soundEnabled);
          setActiveHotspot(null);
          setShowAccuseModal(false);
        }
        if (prev?.currentQuestion?.id !== merged.currentQuestion?.id) {
          setReportSent(false);
          setMagnifierHint(merged.magnifierHint || null);
        } else if (merged.magnifierHint) {
          setMagnifierHint(merged.magnifierHint);
        }
        return merged;
      });
      if (next.peers) setLivePeers(next.peers);
    });

    socket.on('room:peers', (payload: { peers: ExplorationPeerPos[] }) => {
      setLivePeers(payload?.peers || []);
    });

    socket.on('room:peers_delta', (payload: PeersDeltaPayload) => {
      if (!payload?.updated?.length && !payload?.removedIds?.length) return;
      setLivePeers((prev) => {
        const byId = new Map(prev.map((p) => [p.id, p]));
        for (const p of payload.updated || []) {
          byId.set(p.id, p);
        }
        for (const rid of payload.removedIds || []) {
          byId.delete(rid);
        }
        return Array.from(byId.values());
      });
    });

    socket.on('player:kicked', (payload: { message: string }) => {
      setKickedMsg(payload?.message || 'Bạn đã bị mời ra khỏi phòng.');
      sessionStorage.removeItem(tokenStorageKey);
      setSnap(null);
    });

    return () => {
      socket.disconnect();
    };
  }, [code, soundEnabled]);

  // Anti-cheat: detect tab switch AND window blur (split-screen/Alt-Tab) with a 3s grace period
  useEffect(() => {
    if (!snap || snap.phase === 'LOBBY' || snap.phase === 'FINISHED' || snap.me.waitingAfterFinish) return;
    let leaveTimer: ReturnType<typeof setTimeout> | null = null;
    let reportedForCurrentLeave = false;

    const triggerLeave = () => {
      if (!participantToken || leaveTimer || reportedForCurrentLeave) return;
      leaveTimer = setTimeout(() => {
        leaveTimer = null;
        reportedForCurrentLeave = true;
        socketRef.current?.emit(
          'player:tab_switch',
          { roomCode: code, participantToken },
          (res: any) => {
            if (!res?.ok) return;
            if (res.penaltyPoints > 0) {
              showToast(`⚠️ Rời màn hình lần ${res.count}! Bị trừ ${res.penaltyPoints} điểm.`);
            } else {
              showToast(`⚠️ Cảnh báo rời màn hình lần ${res.count}! Lần sau rời quá 3 giây sẽ bị trừ 50 điểm.`);
            }
          },
        );
      }, 3000);
    };

    const cancelLeave = () => {
      if (leaveTimer) {
        clearTimeout(leaveTimer);
        leaveTimer = null;
      }
      reportedForCurrentLeave = false;
    };

    const onVisibility = () => {
      if (document.hidden) triggerLeave();
      else cancelLeave();
    };
    const onBlur = () => triggerLeave();
    const onFocus = () => cancelLeave();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      cancelLeave();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [snap?.phase, snap?.me.waitingAfterFinish, participantToken, code]);

  // Hard per-question countdown timer in EXPLORING hotspot modal
  useEffect(() => {
    if (!activeHotspot || hotspotFeedback || !activeHotspot.question.expiresAtMs) {
      setHotspotTimeLeft(null);
      return;
    }
    const expiresAt = activeHotspot.question.expiresAtMs;
    let timedOutEmitted = false;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setHotspotTimeLeft(rem);
      if (rem <= 0 && !timedOutEmitted) {
        timedOutEmitted = true;
        socketRef.current?.emit(
          'player:timeout_hotspot',
          { roomCode: code, participantToken, hotspotId: activeHotspot.hs.hotspotId },
          () => {},
        );
        playTone('wrong', soundEnabled);
        setHotspotFeedback({
          isCorrect: false,
          timedOut: true,
          lockedSec: 60,
        });
      }
    };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [activeHotspot, hotspotFeedback, code, participantToken, soundEnabled]);

  // Nothing should cover the result when the teacher ends the game
  useEffect(() => {
    if (snap?.phase !== 'FINISHED') return;
    setShowNotebook(false);
    setShowAccuseModal(false);
    setTalkSuspect(null);
    setActiveHotspot(null);
  }, [snap?.phase]);

  // Countdown tick (Exploration global timer OR Classic question timer)
  useEffect(() => {
    const endAt = snap?.phase === 'EXPLORING' ? snap.explorationEndsAt : snap?.playerEndsAt;
    if (!snap || !endAt || (snap.phase !== 'QUESTION' && snap.phase !== 'EXPLORING')) return;
    const update = () => setTimeLeft(Math.max(0, Math.ceil((endAt - Date.now()) / 1000)));
    update();
    if (snap.paused) return;
    const t = setInterval(update, 300);
    return () => clearInterval(t);
  }, [snap?.phase, snap?.explorationEndsAt, snap?.playerEndsAt, snap?.paused]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setJoinError('Vui lòng nhập tên của bạn.');
      return;
    }
    setJoining(true);
    setJoinError('');
    socketRef.current?.emit(
      'player:join',
      {
        roomCode: code,
        displayName: displayName.trim(),
        avatarId,
        teamId: roomInfo?.mode === 'TEAM' ? selectedTeamId : null,
        detectiveCode: detectiveCode || null,
      },
      (res: any) => {
        setJoining(false);
        if (res?.ok) {
          sessionStorage.setItem(tokenStorageKey, res.participantToken);
          setParticipantToken(res.participantToken);
          setSnap(res.snapshot);
          setLivePeers(res.snapshot?.peers || []);
          if (res.snapshot?.me?.detectiveCode) setDetectiveCode(res.snapshot.me.detectiveCode);
        } else {
          setJoinError(res?.error || 'Không thể vào phòng.');
        }
      },
    );
  };

  // Exploration actions
  const handleMove = (x: number, y: number) => {
    socketRef.current?.emit('player:move', { roomCode: code, participantToken, x, y });
  };

  const handleOpenHotspot = (hs: ExplorationHotspotState) => {
    setHotspotFeedback(null);
    setMagnifierHint(null);
    setReportSent(false);
    socketRef.current?.emit(
      'player:open_hotspot',
      { roomCode: code, participantToken, hotspotId: hs.hotspotId },
      (res: any) => {
        if (res?.ok && res.question) {
          setActiveHotspot({ hs, question: res.question, openedAt: Date.now() });
          setMagnifierHint(res.magnifierHint || null);
        } else {
          showToast(res?.error || 'Điểm chứng cứ đang bị khóa!');
        }
      },
    );
  };

  const handleAnswerHotspot = (answer: string | string[]) => {
    if (!activeHotspot) return;
    socketRef.current?.emit(
      'player:answer_hotspot',
      {
        roomCode: code,
        participantToken,
        hotspotId: activeHotspot.hs.hotspotId,
        answer,
        responseTimeMs: Date.now() - activeHotspot.openedAt,
      },
      (res: any) => {
        if (!res?.ok) {
          if (res?.timedOut) {
            playTone('wrong', soundEnabled);
            setHotspotFeedback({ isCorrect: false, timedOut: true, lockedSec: 60 });
          } else {
            showToast(res?.error || 'Không thể gửi câu trả lời.');
          }
          return;
        }
        if (res.isCorrect) {
          playTone(res.unlockedClue ? 'clue' : 'correct', soundEnabled);
          setHotspotFeedback({
            isCorrect: true,
            pointsEarned: res.pointsEarned,
            explanation: res.explanation,
            clueText: res.unlockedClue ? `[${res.unlockedClue.sourceTag || res.unlockedClue.attrLabel}] ${res.unlockedClue.text}` : undefined,
          });
        } else {
          playTone('wrong', soundEnabled);
          setHotspotFeedback({
            isCorrect: false,
            lockedSec: 60,
          });
        }
      },
    );
  };

  const handleCollectKey = (ks: MapKeySpotDef) => {
    socketRef.current?.emit(
      'player:collect_key',
      { roomCode: code, participantToken, keySpotId: ks.id },
      (res: any) => {
        if (res?.ok) {
          playTone(res.foundKey ? 'clue' : 'tick', soundEnabled);
          showToast(res.message || (res.foundKey ? '🔑 Tìm thấy Chìa khóa!' : 'Trống rỗng — thử chỗ khác!'));
        } else if (res?.message) {
          showToast(res.message);
        }
      },
    );
  };

  const handleUnlockHotspot = (hs: ExplorationHotspotState) => {
    socketRef.current?.emit(
      'player:unlock_hotspot',
      { roomCode: code, participantToken, hotspotId: hs.hotspotId },
      (res: any) => {
        if (res?.ok) {
          playTone('clue', soundEnabled);
          showToast('Đã dùng Chìa khóa mở khóa điểm chứng cứ!');
          handleOpenHotspot(hs);
        } else {
          showToast(res?.error || 'Chưa mở được khóa.');
        }
      },
    );
  };

  const handleExplorationAccuse = (suspectId: string, evidenceId: string) => {
    socketRef.current?.emit(
      'player:submit_accusation',
      { roomCode: code, participantToken, suspectId, evidenceId },
      (res: any) => {
        setShowAccuseModal(false);
        if (res?.ok) {
          playTone(res.isCorrect ? 'win' : 'wrong', soundEnabled);
          showToast(
            res.isCorrect
              ? `PHÁ ÁN ĐÚNG! Bạn tạm xếp hạng #${res.rank}!`
              : 'Buộc tội chưa đúng — bạn sẽ xếp sau nhóm phá đúng.',
          );
        } else {
          showToast(res?.error || 'Không thể buộc tội.');
        }
      },
    );
  };

  // Classic actions
  const handleSubmitClassicAnswer = (answer: string | string[]) => {
    if (!snap?.currentQuestion || !participantToken) return;
    if (!connected) {
      pendingAnswerRef.current = { questionId: snap.currentQuestion.id, answer };
      return;
    }
    socketRef.current?.emit(
      'player:submit_answer',
      { roomCode: code, participantToken, answer },
      (res: any) => {
        if (!res?.ok) pendingAnswerRef.current = { questionId: snap.currentQuestion!.id, answer };
      },
    );
  };

  const handleUseMagnifier = (questionId?: string) => {
    socketRef.current?.emit(
      'player:use_magnifier',
      { roomCode: code, participantToken, questionId },
      (res: any) => {
        if (res?.ok && res.hint) {
          setMagnifierHint(res.hint);
          if (activeHotspot) {
            setActiveHotspot({
              ...activeHotspot,
              question: { ...activeHotspot.question, hasMagnifier: false },
            });
          }
        }
      },
    );
  };

  const handleReportError = (questionId?: string) => {
    if (!questionId || reportSent) return;
    socketRef.current?.emit(
      'player:report_error',
      { roomCode: code, participantToken, questionId, note: 'Học sinh nghi ngờ sai đáp án' },
      () => setReportSent(true),
    );
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
  };

  if (kickedMsg) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <div className="dossier-card p-6 bg-paper space-y-4">
          <XCircle className="w-10 h-10 text-stamp mx-auto" />
          <p className="font-bold text-navy">{kickedMsg}</p>
          <Link to="/" className="btn-primary">Về trang chủ</Link>
        </div>
      </div>
    );
  }

  // Join screen
  if (!snap) {
    if (infoError) {
      return (
        <div className="max-w-md mx-auto px-4 py-16 text-center">
          <div className="dossier-card p-6 bg-paper space-y-4">
            <p className="font-bold text-stamp">{infoError}</p>
            <Link to="/" className="btn-primary">Nhập mã phòng khác</Link>
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-lg mx-auto px-4 py-8 space-y-4">
        <div className="flex justify-end"><AccessibilityBar compact /></div>
        <div className="dossier-card p-6 bg-paper space-y-5">
          <div className="text-center space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-marker text-navy text-sm font-black tracking-[0.12em]">
              <Search className="w-3.5 h-3.5" /> {code}
            </div>
            <h1 className="font-display font-black text-navy text-2xl">
              {roomInfo?.quizTitle || 'Tham gia phòng thám tử'}
            </h1>
            {roomInfo?.caseTitle && (
              <p className="text-xs font-semibold text-amber-800">Vụ án: {roomInfo.caseTitle}</p>
            )}
          </div>

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label className="text-xs font-bold text-slate-700 mb-1 block">Tên hiển thị *</label>
              <input
                required
                maxLength={28}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="VD: Hoàng Nam 8A"
                className="input-field !text-lg font-bold"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 mb-1.5 block">Chọn nhân vật thám tử</label>
              <AvatarPicker value={avatarId} onChange={setAvatarId} />
            </div>

            {roomInfo?.mode === 'TEAM' && roomInfo.teams?.length > 0 && (
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1.5 block">Chọn đội chơi</label>
                <div className="grid grid-cols-2 gap-2">
                  {roomInfo.teams.map((t: any) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTeamId(t.id)}
                      className={`p-2.5 rounded-xl border-2 text-sm font-bold ${
                        selectedTeamId === t.id ? 'bg-navy text-white border-navy' : 'bg-white border-navy/20 text-navy'
                      }`}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-slate-700 mb-1 block">Mã Thám tử (tùy chọn)</label>
              <input
                value={detectiveCode}
                onChange={(e) => setDetectiveCode(e.target.value.toUpperCase())}
                placeholder="Để trống sẽ tự cấp mã mới"
                className="input-field text-sm uppercase font-bold"
              />
            </div>

            {joinError && <p className="text-xs font-bold text-stamp">{joinError}</p>}

            <button type="submit" disabled={joining} className="btn-amber w-full text-lg !py-3.5">
              {joining ? 'Đang vào phòng...' : 'Vào phòng điều tra!'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const solvedCount = snap.hotspots.filter((h) => h.status === 'SOLVED').length;
  const needToAccuse = Math.ceil(snap.totalQuestions * 0.5);
  const filteredPeers = livePeers.filter((p) => p.id !== snap.me.id);

  // Also shown over the full-screen map, where the page timer is covered
  const statusBar = (withTimer: boolean) => (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-black text-marker text-base shrink-0">{snap.me.score}đ</span>
            <span className="text-xs truncate font-semibold">{snap.me.displayName}</span>
            {snap.gameFormat === 'EXPLORATION' && (
              <span className="hidden sm:inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-lg bg-clue/80">
                ✓ {solvedCount}/{snap.totalQuestions}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {withTimer && (
              <span className={`inline-flex items-center gap-1 text-sm font-bold px-2 py-0.5 rounded-lg tabular-nums ${timeLeft <= 60 ? 'bg-stamp text-white' : 'bg-white/15'}`}>
                <Clock className="w-4 h-4" /> {snap.paused ? 'Tạm dừng' : formatTimer(timeLeft)}
              </span>
            )}
            {withTimer && snap.me.eligibleToAccuse && (
              <button type="button" onClick={() => setShowAccuseModal(true)} className="px-2.5 py-1 rounded-lg bg-stamp text-white text-xs font-bold">
                Buộc tội
              </button>
            )}
            {snap.gameFormat === 'EXPLORATION' && (
              <span className="inline-flex items-center gap-1 text-xs font-black px-2 py-0.5 rounded-lg bg-amberx/25 border border-amberx/50 text-amber-200">
                <KeyRound className="w-3 h-3" /> {snap.me.keysHeld}
              </span>
            )}
            <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-white/15">
              Lỗi {snap.me.wrongCount}/{snap.maxMistakes}
            </span>
            <button
              type="button"
              onClick={() => setShowNotebook(true)}
              className="px-2.5 py-1 rounded-lg bg-marker text-navy text-xs font-bold inline-flex items-center gap-1"
            >
              <BookOpen className="w-3.5 h-3.5" /> {snap.clues.length}
            </button>
          </div>
        </div>
  );

  return (
    <div className="min-h-screen bg-parchment pb-10">
      {/* Compact mobile status header */}
      <div className="sticky top-0 z-20 bg-navy text-white px-3 py-2.5 shadow-md">
        <div className="max-w-5xl mx-auto">{statusBar(false)}</div>
      </div>

      <div className="max-w-5xl mx-auto px-3 py-4 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-bold text-slate-600">
            {snap.phase !== 'EXPLORING' && (
              <>Hạng hiện tại: <strong className="text-navy">#{snap.me.rank}/{snap.me.totalPlayers}</strong></>
            )}
            {snap.phase === 'EXPLORING' && (
              <span className="text-clue">
                🎯 Cần ≥{needToAccuse} câu đúng để buộc tội (đã giải {solvedCount}/{snap.totalQuestions})
              </span>
            )}
          </span>
          <div className="flex items-center gap-2">
            {snap.phase === 'EXPLORING' && (
              <span className={`inline-flex items-center gap-1 text-sm font-black px-3 py-1 rounded-xl ${timeLeft <= 60 ? 'bg-stamp text-white' : 'bg-amberx-light text-amber-900'}`}>
                <Clock className="w-4 h-4" /> {snap.paused ? 'TẠM DỪNG' : formatTimer(timeLeft)}
              </span>
            )}
            <AccessibilityBar compact />
          </div>
        </div>

        {toast && (
          <div className="p-3 rounded-xl bg-navy text-amber-100 text-xs font-bold text-center shadow-card">
            {toast}
          </div>
        )}

        {!connected && (
          <div className="p-3 rounded-xl bg-stamp-light text-stamp text-xs font-bold flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            Mất kết nối tạm thời — đang tự kết nối lại.
          </div>
        )}

        {snap.regradedMessage && (
          <div className="p-3 rounded-xl bg-amberx-light border border-amberx text-amber-950 text-xs font-bold">
            🔄 {snap.regradedMessage}
          </div>
        )}

        {!snap.me.approved && (
          <div className="dossier-card p-6 bg-paper text-center space-y-2">
            <div className="text-2xl">⏳</div>
            <h2 className="font-display font-bold text-navy text-lg">Đang chờ giáo viên duyệt tên</h2>
          </div>
        )}

        {/* LOBBY */}
        {snap.me.approved && snap.phase === 'LOBBY' && (
          <div className="dossier-card p-7 bg-paper text-center space-y-3">
            <div className="text-4xl">🕵️</div>
            <h2 className="font-display font-black text-navy text-2xl">Đã vào phòng {snap.roomCode}!</h2>
            <p className="text-sm text-slate-600">
              Xin chào <strong>{snap.me.displayName}</strong>! Chờ giáo viên bấm bắt đầu để xem Hồi 1 (bối cảnh vụ án mạng).
            </p>
            {snap.me.detectiveCode && (
              <div className="inline-block px-3 py-1.5 rounded-xl bg-paper-dark text-xs font-bold text-navy">
                Mã Thám tử: <span className="text-amberx">{snap.me.detectiveCode}</span>
              </div>
            )}
          </div>
        )}

        {/* ACT 1: SYNCHRONIZED STORY & VOICE INTRO */}
        {snap.me.approved && snap.phase === 'INTRO' && (
          <Act1StoryIntro
            caseData={snap.caseData}
            suspectStatements={snap.suspectStatements}
            introStartedAt={snap.introStartedAt}
          />
        )}

        {/* ACT 2: 2D CRIME SCENE EXPLORATION */}
        {snap.me.approved && snap.phase === 'EXPLORING' && (
          snap.me.waitingAfterFinish ? (
            <div className="dossier-card p-8 bg-paper text-center space-y-4 max-w-2xl mx-auto">
              <Trophy className={`w-12 h-12 mx-auto ${snap.me.accusationCorrect ? 'text-amberx' : 'text-slate-400'}`} />
              <h2 className="font-display font-black text-navy text-2xl">
                {snap.me.accusationCorrect
                  ? 'Bạn đã phá án CHÍNH XÁC! Đang chờ kết thúc...'
                  : 'Bạn đã gửi kết luận — Đang chờ kết thúc...'}
              </h2>
              <p className="text-sm text-slate-600">
                {snap.me.accusationCorrect
                  ? 'Bạn đang nằm trong nhóm đua tốc độ xếp hạng cao nhất!'
                  : 'Kết luận chưa khớp hoàn toàn nên bạn sẽ xếp sau các bạn phá đúng.'}
              </p>
              <div className="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-paper-dark text-sm font-black text-navy">
                <span>Hạng tạm thời: #{snap.me.rank}</span>
                <span>•</span>
                <span>{snap.me.score} điểm</span>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {snap.me.eligibleToAccuse && (
                <div className="p-3 rounded-xl bg-stamp text-white text-xs sm:text-sm font-bold flex items-center justify-between gap-2 flex-wrap shadow-card">
                  <span>🎯 Bạn đã đủ điều kiện phá án ({solvedCount}/{snap.totalQuestions} câu đúng)! Hãy chạy tới Bàn Kết Luận ⚖️ hoặc bấm nút bên cạnh:</span>
                  <button
                    type="button"
                    onClick={() => setShowAccuseModal(true)}
                    className="px-3 py-1.5 rounded-lg bg-marker text-navy font-black text-xs"
                  >
                    Buộc tội ngay!
                  </button>
                </div>
              )}

              <CrimeSceneMap
                caseData={snap.caseData}
                hotspots={snap.hotspots}
                visibleKeySpots={snap.visibleKeySpots}
                peers={filteredPeers}
                myX={snap.me.posX}
                myY={snap.me.posY}
                myAvatarId={snap.me.avatarId}
                myName={snap.me.displayName}
                keysHeld={snap.me.keysHeld}
                eligibleToAccuse={snap.me.eligibleToAccuse}
                paused={Boolean(snap.paused || activeHotspot || talkSuspect || showAccuseModal || showNotebook)}
                hud={statusBar(true)}
                gateNote="Đồng hồ của phòng vẫn đang chạy."
                message={connected ? toast : 'Mất kết nối, đang tự kết nối lại.'}
                onMove={handleMove}
                onInteractHotspot={handleOpenHotspot}
                onCollectKey={handleCollectKey}
                onUnlockHotspot={handleUnlockHotspot}
                onOpenAccusation={() =>
                  snap.me.eligibleToAccuse
                    ? setShowAccuseModal(true)
                    : showToast(`Cần giải đúng ít nhất ${Math.ceil(snap.totalQuestions / 2)}/${snap.totalQuestions} chứng cứ trước khi buộc tội.`)
                }
                onTalkSuspect={(s) => setTalkSuspect(s)}
              />
            </div>
          )
        )}

        {/* CLASSIC QUESTION PHASE */}
        {snap.me.approved && snap.phase === 'QUESTION' && snap.currentQuestion && (
          <div
            className="dossier-card p-4 sm:p-6 bg-paper space-y-4 select-none"
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="stamp-badge bg-navy text-white border-navy">
                Câu {snap.currentQuestion.questionNumber}/{snap.currentQuestion.totalQuestions}
              </span>
              <span className={`inline-flex items-center gap-1 text-lg font-black px-3 py-0.5 rounded-xl ${timeLeft <= 5 ? 'bg-stamp text-white' : 'bg-amberx-light text-amber-900'}`}>
                <Clock className="w-4 h-4" />
                {snap.paused ? 'Tạm dừng' : `${timeLeft}s`}
              </span>
            </div>
            <h2 className="font-display font-bold text-navy text-lg sm:text-xl leading-snug">
              <MathText text={snap.currentQuestion.prompt} />
            </h2>
            {snap.me.hasAnsweredCurrent ? (
              <div className="p-6 rounded-2xl bg-clue-light/50 border-2 border-clue/35 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-clue mx-auto" />
                <div className="font-bold text-navy">Đã nộp câu trả lời!</div>
              </div>
            ) : (
              <QuestionInput
                question={snap.currentQuestion}
                disabled={snap.paused}
                magnifierHint={magnifierHint}
                onSubmit={handleSubmitClassicAnswer}
              />
            )}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-navy/10 flex-wrap">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => speakVietnamese(snap.currentQuestion!.prompt)} className="btn-outline !py-1.5 !px-2.5 text-xs">
                  <Volume2 className="w-3.5 h-3.5" /> Đọc
                </button>
                <button
                  type="button"
                  disabled={!snap.currentQuestion.hasMagnifier || !snap.currentQuestion.magnifierApplicable || snap.me.hasAnsweredCurrent}
                  onClick={() => handleUseMagnifier(snap.currentQuestion!.id)}
                  className="btn-amber !py-1.5 !px-2.5 text-xs"
                >
                  🔍 Kính lúp
                </button>
              </div>
              <button
                type="button"
                disabled={reportSent}
                onClick={() => handleReportError(snap.currentQuestion?.id)}
                className="text-xs font-bold text-slate-500 hover:text-stamp inline-flex items-center gap-1"
              >
                <Flag className="w-3.5 h-3.5" />
                {reportSent ? 'Đã báo lỗi' : 'Báo lỗi đề'}
              </button>
            </div>
          </div>
        )}

        {/* CLASSIC REVEAL */}
        {snap.me.approved && snap.phase === 'REVEAL' && snap.revealResult && (
          <div className={`dossier-card p-6 space-y-4 ${snap.revealResult.isCorrect ? 'bg-clue-light/45 !border-clue' : 'bg-stamp-light/40 !border-stamp'}`}>
            <div className="flex items-center gap-3">
              {snap.revealResult.isCorrect ? <CheckCircle2 className="w-8 h-8 text-clue" /> : <XCircle className="w-8 h-8 text-stamp" />}
              <div>
                <div className="font-display font-black text-xl text-navy">
                  {snap.revealResult.isCorrect ? `Chính xác! +${snap.revealResult.pointsEarned}đ` : 'Chưa đúng rồi!'}
                </div>
                <div className="text-sm font-semibold text-slate-700">
                  Đáp án đúng: <MathText text={snap.revealResult.correctAnswerText} />
                </div>
              </div>
            </div>
            {snap.revealResult.unlockedClue && (
              <div className="p-3.5 rounded-xl bg-amberx-light border-2 border-amberx/50 text-sm font-bold text-amber-950">
                🔎 Manh mối mới: {snap.revealResult.unlockedClue.text}
              </div>
            )}
          </div>
        )}

        {/* CLASSIC ACCUSATION */}
        {snap.me.approved && snap.phase === 'ACCUSATION' && (
          <div className="space-y-4">
            {snap.me.eligibleToAccuse && !snap.me.accusationSuspectId ? (
              <AccusationModal
                caseData={snap.caseData}
                suspectStatements={snap.suspectStatements}
                evidenceOptions={snap.evidenceOptions}
                clues={snap.clues}
                onClose={() => {}}
                onConfirm={(sId, evId) => {
                  setAccuseId(sId);
                  socketRef.current?.emit('player:submit_accusation', {
                    roomCode: code,
                    participantToken,
                    suspectId: sId,
                    evidenceId: evId,
                  });
                }}
              />
            ) : (
              <div className="dossier-card p-6 bg-paper text-center space-y-2">
                <h2 className="font-display font-black text-navy text-xl">
                  {accuseId || snap.me.accusationSuspectId ? 'Đã gửi buộc tội! Chờ công bố...' : 'Chưa đủ ≥50% câu đúng để buộc tội.'}
                </h2>
              </div>
            )}
          </div>
        )}

        {/* FINISHED */}
        {snap.me.approved && snap.phase === 'FINISHED' && snap.culpritReveal && (
          <div className="space-y-4">
            <div className="dossier-card p-5 bg-navy text-white space-y-3">
              <div className="flex items-center gap-3">
                <SuspectAvatar suspect={snap.culpritReveal.culprit} size={68} />
                <div>
                  <div className="text-sm font-bold text-marker">
                    {snap.me.accusationCorrect
                      ? `BẠN PHÁ ÁN THÀNH CÔNG! ${snap.me.accusationBonus > 0 ? '+200đ' : '(Danh hiệu kiên cường)'}`
                      : 'KẾT THÚC VỤ ÁN'}
                  </div>
                  <div className="font-display font-black text-2xl">
                    Thủ phạm: {snap.culpritReveal.culprit.name}
                  </div>
                  {snap.culpritReveal.correctEvidenceLabel && (
                    <div className="text-xs text-red-200 font-semibold">
                      Bằng chứng then chốt: {snap.culpritReveal.correctEvidenceLabel}
                    </div>
                  )}
                </div>
              </div>
              <p className="text-xs text-slate-200">{snap.culpritReveal.resolutionText}</p>
              <div className="grid grid-cols-3 gap-2 text-center pt-1">
                <div className="bg-white/10 rounded-xl p-2.5">
                  <div className="font-black text-xl text-marker">#{snap.me.rank}</div>
                  <div className="text-xs text-slate-300">Hạng của bạn</div>
                </div>
                <div className="bg-white/10 rounded-xl p-2.5">
                  <div className="font-black text-xl">{snap.me.score}</div>
                  <div className="text-xs text-slate-300">Điểm</div>
                </div>
                <div className="bg-white/10 rounded-xl p-2.5">
                  <div className="font-black text-xl text-emerald-400">
                    {snap.me.correctCount}/{snap.totalQuestions}
                  </div>
                  <div className="text-xs text-slate-300">Câu đúng</div>
                </div>
              </div>
              {snap.me.earnedBadges && snap.me.earnedBadges.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {snap.me.earnedBadges.map((b) => (
                    <span key={b.code} className="px-2.5 py-1 rounded-full bg-amberx/25 border border-amberx text-amber-200 text-xs font-bold inline-flex items-center gap-1">
                      <Award className="w-3 h-3" /> {b.icon} {b.name}
                    </span>
                  ))}
                </div>
              )}
              {snap.me.detectiveCode && (
                <Link to={`/detective/${snap.me.detectiveCode}`} className="block text-center text-xs font-bold text-amber-200 underline pt-1">
                  Xem Mã Thám tử {snap.me.detectiveCode} ({snap.me.newRankTitle || 'Cấp bậc'})
                </Link>
              )}
            </div>

            {snap.wrongQuestionsReview && snap.wrongQuestionsReview.length > 0 && (
              <div className="dossier-card p-4 bg-paper space-y-2.5">
                <h3 className="font-display font-bold text-navy text-base">
                  Ôn lại câu làm sai ({snap.wrongQuestionsReview.length})
                </h3>
                {snap.wrongQuestionsReview.map((wq, i) => (
                  <div key={i} className="p-3 rounded-xl bg-stamp-light/20 border border-stamp/25 text-xs space-y-1">
                    <div className="font-bold text-navy">Câu {wq.questionNumber}: <MathText text={wq.prompt} /></div>
                    <div className="text-stamp">Bạn trả lời: <MathText text={wq.yourAnswerText} /></div>
                    <div className="text-clue font-bold">Đáp án đúng: <MathText text={wq.correctAnswerText} /></div>
                    {wq.explanation && <div className="text-slate-600"><MathText text={wq.explanation} /></div>}
                  </div>
                ))}
              </div>
            )}

            <Link to="/" className="btn-primary w-full">Về trang chủ</Link>
          </div>
        )}
      </div>

      {/* Hotspot Question Modal (anti-copy + server-enforced per-question timer) */}
      {activeHotspot && (
        <div
          className="fixed inset-0 z-50 bg-navy/70 backdrop-blur-sm flex items-center justify-center p-3 select-none"
          onCopy={(e) => e.preventDefault()}
          onCut={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="dossier-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 bg-paper space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="stamp-badge bg-clue-light text-clue border-clue/30">
                  Chứng cứ #{activeHotspot.hs.questionNumber} • {activeHotspot.hs.label}
                </span>
                {hotspotTimeLeft !== null && !hotspotFeedback && (
                  <span className={`inline-flex items-center gap-1 text-sm font-black px-2.5 py-0.5 rounded-xl tabular-nums ${hotspotTimeLeft <= 5 ? 'bg-stamp text-white animate-pulse' : 'bg-amberx-light text-amber-900'}`}>
                    <Clock className="w-4 h-4" /> {hotspotTimeLeft}s
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveHotspot(null);
                  setHotspotFeedback(null);
                }}
                className="p-1.5 rounded-lg hover:bg-paper-dark"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <h3 className="font-display font-bold text-navy text-lg sm:text-xl leading-snug">
              <MathText text={activeHotspot.question.prompt} />
            </h3>

            {hotspotFeedback ? (
              <div className={`p-4 rounded-2xl border-2 space-y-2 ${hotspotFeedback.isCorrect ? 'bg-clue-light/50 border-clue' : 'bg-stamp-light/50 border-stamp'}`}>
                <div className="font-display font-black text-lg flex items-center gap-2 text-navy">
                  {hotspotFeedback.isCorrect ? <CheckCircle2 className="w-6 h-6 text-clue" /> : <Lock className="w-6 h-6 text-stamp" />}
                  {hotspotFeedback.isCorrect
                    ? `Chính xác! +${hotspotFeedback.pointsEarned}đ`
                    : hotspotFeedback.timedOut
                      ? `Hết giờ! Điểm này bị khóa ${hotspotFeedback.lockedSec}s`
                      : `Sai rồi! Điểm này bị khóa ${hotspotFeedback.lockedSec}s`}
                </div>
                {hotspotFeedback.isCorrect ? (
                  <>
                    {hotspotFeedback.clueText && (
                      <div className="p-3 rounded-xl bg-amberx-light border border-amberx/50 text-sm font-bold text-amber-950">
                        🔎 Manh mối mới: {hotspotFeedback.clueText}
                      </div>
                    )}
                    <p className="text-xs text-slate-600">
                      Lời giải chi tiết sẽ được mở sau khi kết thúc ván chơi để đảm bảo công bằng.
                    </p>
                  </>
                ) : (
                  <p className="text-sm font-semibold text-red-900">
                    {hotspotFeedback.timedOut
                      ? 'Bạn không bị cộng lỗi sai! Hãy tìm Chìa khóa vàng 🔑 để mở ngay hoặc chờ hết 60 giây rồi làm lại.'
                      : 'Đáp án đúng sẽ được giữ bí mật! Hãy đi tìm Chìa khóa vàng 🔑 ẩn trong các phòng mang quay lại để mở khóa ngay (hoặc chờ đủ 60 giây).'}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveHotspot(null);
                    setHotspotFeedback(null);
                  }}
                  className="btn-primary !py-2 text-sm"
                >
                  Quay lại bản đồ hiện trường
                </button>
              </div>
            ) : (
              <>
                <QuestionInput
                  question={activeHotspot.question}
                  magnifierHint={magnifierHint}
                  onSubmit={handleAnswerHotspot}
                />
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-navy/10 flex-wrap">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => speakVietnamese(activeHotspot.question.prompt)} className="btn-outline !py-1.5 !px-2.5 text-xs">
                      <Volume2 className="w-3.5 h-3.5" /> Đọc
                    </button>
                    <button
                      type="button"
                      disabled={!activeHotspot.question.hasMagnifier || !activeHotspot.question.magnifierApplicable}
                      onClick={() => handleUseMagnifier(activeHotspot.question.id)}
                      className="btn-amber !py-1.5 !px-2.5 text-xs"
                    >
                      🔍 Kính lúp {activeHotspot.question.hasMagnifier ? '' : '(Đã dùng)'}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={reportSent}
                    onClick={() => handleReportError(activeHotspot.question.id)}
                    className="text-xs font-bold text-slate-500 hover:text-stamp inline-flex items-center gap-1"
                  >
                    <Flag className="w-3.5 h-3.5" /> {reportSent ? 'Đã báo lỗi' : 'Báo lỗi đề'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Suspect statement quick popup */}
      {talkSuspect && (
        <div className="fixed inset-0 z-50 bg-navy/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="dossier-card p-5 max-w-md w-full bg-paper space-y-3">
            <div className="flex items-center gap-3">
              <SuspectAvatar suspect={talkSuspect} size={56} />
              <div className="flex-1">
                <h3 className="font-display font-black text-navy text-lg">{talkSuspect.name}</h3>
                <p className="text-xs text-slate-500">{talkSuspect.role}</p>
              </div>
              <button type="button" onClick={() => setTalkSuspect(null)} className="p-1.5 rounded-lg hover:bg-paper-dark">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3.5 rounded-xl bg-amberx-light/50 border border-amberx/35 text-sm italic text-slate-800">
              “{snap.suspectStatements[talkSuspect.id] || talkSuspect.alibi}”
            </div>
            <button type="button" onClick={() => setTalkSuspect(null)} className="btn-primary w-full !py-2 text-sm">
              Ghi nhớ & Tiếp tục điều tra
            </button>
          </div>
        </div>
      )}

      {/* 2-Step Accusation Desk Modal */}
      {showAccuseModal && (
        <AccusationModal
          caseData={snap.caseData}
          suspectStatements={snap.suspectStatements}
          evidenceOptions={snap.evidenceOptions}
          clues={snap.clues}
          onClose={() => setShowAccuseModal(false)}
          onConfirm={handleExplorationAccuse}
        />
      )}

      {/* Detective Notebook Drawer */}
      {showNotebook && (
        <div className="fixed inset-0 z-50 bg-navy/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-parchment w-full sm:max-w-4xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between sticky top-0 bg-parchment pb-2 border-b border-navy/10 z-10">
              <h2 className="font-display font-black text-navy text-xl flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-amberx" /> Sổ tay Thám tử
              </h2>
              <button type="button" onClick={() => setShowNotebook(false)} className="btn-outline !py-1.5 !px-3 text-xs">
                <X className="w-4 h-4" /> Đóng
              </button>
            </div>
            <DetectiveNotebook
              caseData={snap.caseData}
              clues={snap.clues}
              suspectStatements={snap.suspectStatements}
              eliminatedIds={eliminatedIds}
              onToggleEliminate={(id) =>
                setEliminatedIds((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                )
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}

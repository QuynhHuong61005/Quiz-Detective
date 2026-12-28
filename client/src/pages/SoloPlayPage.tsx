import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Search,
  Volume2,
  BookOpen,
  Compass,
  Award,
  CheckCircle2,
  Lock,
  KeyRound,
  RotateCcw,
  X,
  Play,
} from 'lucide-react';
import type {
  AccusationEvidenceOption,
  ClueItem,
  DetectiveCaseData,
  ExplorationHotspotState,
  MagnifierHint,
  MapKeySpotDef,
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
import { CasePicker } from '../components/CasePicker';
import { AvatarPicker } from '../components/AvatarPicker';
import { Act1StoryIntro } from '../components/Act1StoryIntro';
import { CrimeSceneMap } from '../components/CrimeSceneMap';
import { AccusationModal } from '../components/AccusationModal';

type SoloStage = 'SETUP' | 'INTRO' | 'EXPLORING' | 'FINISHED';

export function SoloPlayPage() {
  const [params] = useSearchParams();
  const { detectiveCode, setDetectiveCode, soundEnabled } = useApp();

  const [stage, setStage] = useState<SoloStage>('SETUP');
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [cases, setCases] = useState<DetectiveCaseData[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState(params.get('quizId') || '');
  const [selectedCaseId, setSelectedCaseId] = useState(params.get('caseId') || '');
  const [displayName, setDisplayName] = useState('');
  const [avatarId, setAvatarId] = useState('classic');

  const [soloId, setSoloId] = useState('');
  const [caseData, setCaseData] = useState<DetectiveCaseData | null>(null);
  const [suspectStatements, setSuspectStatements] = useState<Record<string, string>>({});
  const [evidenceOptions, setEvidenceOptions] = useState<AccusationEvidenceOption[]>([]);
  const [introStartedAt, setIntroStartedAt] = useState<number | null>(null);

  const [myPos, setMyPos] = useState({ x: 600, y: 540 });
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [totalQ, setTotalQ] = useState(0);
  const [keysHeld, setKeysHeld] = useState(0);
  const [eligible, setEligible] = useState(false);
  const [clues, setClues] = useState<ClueItem[]>([]);
  const [hotspots, setHotspots] = useState<ExplorationHotspotState[]>([]);
  const [visibleKeys, setVisibleKeys] = useState<MapKeySpotDef[]>([]);
  const [eliminatedIds, setEliminatedIds] = useState<string[]>([]);
  const [showNotebook, setShowNotebook] = useState(false);
  const [showAccuse, setShowAccuse] = useState(false);
  const [talkSuspect, setTalkSuspect] = useState<Suspect | null>(null);

  const [activeHotspot, setActiveHotspot] = useState<{ hs: ExplorationHotspotState; question: PublicQuestionData; openedAt: number } | null>(null);
  const [hint, setHint] = useState<MagnifierHint | null>(null);
  const [feedback, setFeedback] = useState<any>(null);
  const [finalResult, setFinalResult] = useState<any>(null);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  const showToast = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(''), 3000);
  };

  useEffect(() => {
    apiFetch('/api/quizzes?scope=all').then((r) => {
      setQuizzes(r.quizzes);
      if (!selectedQuizId && r.quizzes[0]) setSelectedQuizId(r.quizzes[0].id);
    });
    apiFetch('/api/cases').then((r) => {
      setCases(r.cases);
      if (!r.cases.some((c: DetectiveCaseData) => c.id === selectedCaseId) && r.cases[0]) setSelectedCaseId(r.cases[0].id);
    });
  }, []);

  const syncStats = (st: any) => {
    setScore(st.score);
    setCorrectCount(st.correctCount);
    setWrongCount(st.wrongCount);
    setTotalQ(st.totalQuestions);
    setKeysHeld(st.keysHeld);
    setClues(st.clues);
    setHotspots(st.hotspots);
    setVisibleKeys(st.visibleKeySpots);
    setEligible(st.eligibleToAccuse);
  };

  const handleStart = async () => {
    setError('');
    try {
      const res = await apiFetch('/api/solo/start', {
        method: 'POST',
        body: JSON.stringify({
          quizId: selectedQuizId,
          caseId: selectedCaseId,
          detectiveCode: detectiveCode || undefined,
          displayName: displayName.trim() || undefined,
          avatarId,
        }),
      });
      setSoloId(res.soloId);
      setCaseData(res.caseData);
      setSuspectStatements(res.suspectStatements || {});
      setEvidenceOptions(res.evidenceOptions || []);
      setMyPos(res.caseData.spawnPoint || { x: 600, y: 540 });
      syncStats(res.stats);
      setEliminatedIds([]);
      setHint(null);
      setFinalResult(null);
      if (res.detectiveCode) setDetectiveCode(res.detectiveCode);
      setIntroStartedAt(Date.now());
      setStage('INTRO');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleOpenHotspot = async (hs: ExplorationHotspotState) => {
    setFeedback(null);
    setHint(null);
    try {
      const res = await apiFetch(`/api/solo/${soloId}/open-hotspot`, {
        method: 'POST',
        body: JSON.stringify({ hotspotId: hs.hotspotId }),
      });
      setActiveHotspot({ hs, question: res.question, openedAt: Date.now() });
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleAnswerHotspot = async (answer: string | string[]) => {
    if (!activeHotspot) return;
    try {
      const res = await apiFetch(`/api/solo/${soloId}/answer-hotspot`, {
        method: 'POST',
        body: JSON.stringify({
          hotspotId: activeHotspot.hs.hotspotId,
          answer,
          responseTimeMs: Date.now() - activeHotspot.openedAt,
        }),
      });
      syncStats(res.stats);
      setFeedback(res.result);
      playTone(res.result.isCorrect ? (res.result.unlockedClue ? 'clue' : 'correct') : 'wrong', soundEnabled);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleCollectKey = async (ks: MapKeySpotDef) => {
    try {
      const res = await apiFetch(`/api/solo/${soloId}/collect-key`, {
        method: 'POST',
        body: JSON.stringify({ keySpotId: ks.id }),
      });
      syncStats(res.stats);
      playTone(res.foundKey ? 'clue' : 'tick', soundEnabled);
      showToast(res.message);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleUnlockHotspot = async (hs: ExplorationHotspotState) => {
    try {
      const res = await apiFetch(`/api/solo/${soloId}/unlock-hotspot`, {
        method: 'POST',
        body: JSON.stringify({ hotspotId: hs.hotspotId }),
      });
      syncStats(res.stats);
      playTone('clue', soundEnabled);
      showToast('Đã dùng Chìa khóa mở khóa!');
      handleOpenHotspot(hs);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleUseMagnifier = async () => {
    if (!activeHotspot) return;
    try {
      const res = await apiFetch(`/api/solo/${soloId}/magnifier`, {
        method: 'POST',
        body: JSON.stringify({ questionId: activeHotspot.question.id }),
      });
      setHint(res.hint);
      setActiveHotspot({
        ...activeHotspot,
        question: { ...activeHotspot.question, hasMagnifier: false },
      });
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleAccuse = async (suspectId: string, evidenceId: string) => {
    let res: any;
    try {
      res = await apiFetch(`/api/solo/${soloId}/accuse`, {
        method: 'POST',
        body: JSON.stringify({ suspectId, evidenceId }),
      });
    } catch (err: any) {
      setShowAccuse(false);
      showToast(err.message);
      return;
    }
    setShowAccuse(false);
    setFinalResult(res);
    playTone(res.accusationCorrect ? 'win' : 'wrong', soundEnabled);
    setStage('FINISHED');
  };

  if (stage === 'SETUP') {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        <div className="dossier-card p-6 bg-paper space-y-5">
          <div>
            <h1 className="font-display font-black text-navy text-4xl">Tự điều tra</h1>
            <p className="text-sm text-slate-600 mt-1">
              Đọc hồ sơ án mạng, tự điều khiển nhân vật đi tìm chứng cứ và chìa khóa ẩn, suy luận mâu thuẫn lời khai để tìm hung thủ!
            </p>
          </div>
          {error && <div className="p-3 rounded-xl bg-stamp-light text-stamp text-sm font-bold">{error}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Tên thám tử (tùy chọn)" className="input-field" />
            <input value={detectiveCode} onChange={(e) => setDetectiveCode(e.target.value.toUpperCase())} placeholder="Mã Thám tử TM-XXXX (tùy chọn)" className="input-field uppercase font-bold" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700 mb-1.5 block">Chọn nhân vật</label>
            <AvatarPicker value={avatarId} onChange={setAvatarId} />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700 mb-1.5 block">Chọn bộ câu hỏi</label>
            <select value={selectedQuizId} onChange={(e) => setSelectedQuizId(e.target.value)} className="input-field font-semibold">
              {quizzes.map((q) => (
                <option key={q.id} value={q.id}>[{q.subject}] {q.title} ({q.questionCount} câu)</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700 mb-1.5 block">Chọn vụ án</label>
            <CasePicker cases={cases} value={selectedCaseId} onChange={setSelectedCaseId} />
          </div>
          <button type="button" onClick={handleStart} disabled={!selectedQuizId || !selectedCaseId} className="btn-amber w-full text-lg !py-3.5">
            Mở hồ sơ vụ án
          </button>
        </div>
      </div>
    );
  }

  if (stage === 'INTRO' && caseData) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-6">
        <Act1StoryIntro
          caseData={caseData}
          suspectStatements={suspectStatements}
          introStartedAt={introStartedAt}
          actionSlot={
            <button type="button" onClick={() => setStage('EXPLORING')} className="btn-amber text-lg !px-8 !py-3.5">
              <Play className="w-5 h-5" /> Vào hiện trường
            </button>
          }
        />
      </div>
    );
  }

  const statusBar = (
      <div className="flex items-center justify-between gap-3 flex-wrap w-full">
        <div className="flex items-center gap-3 flex-wrap text-sm font-bold">
          <span className="text-marker">{score} điểm</span>
          <span>Đúng: {correctCount}/{totalQ}</span>
          <span className="inline-flex items-center gap-1 text-amber-200"><KeyRound className="w-4 h-4" /> {keysHeld} chìa</span>
          <span>Lỗi: {wrongCount}/3</span>
        </div>
        <div className="flex items-center gap-2">
          {eligible && stage === 'EXPLORING' && (
            <button type="button" onClick={() => setShowAccuse(true)} className="px-3 py-1.5 rounded-xl bg-stamp text-white text-xs font-bold">
              ⚖️ Buộc tội ngay
            </button>
          )}
          <button type="button" onClick={() => setShowNotebook(true)} className="px-3 py-1.5 rounded-xl bg-marker text-navy text-xs font-bold inline-flex items-center gap-1.5">
            <BookOpen className="w-4 h-4" /> Sổ tay ({clues.length})
          </button>
        </div>
      </div>
  );

  return (
    <div className="max-w-5xl mx-auto px-3 py-5 space-y-4">
      <div className="dossier-card p-3.5 bg-navy text-white">{statusBar}</div>

      {toast && <div className="p-2.5 rounded-xl bg-navy text-amber-100 text-xs font-bold text-center">{toast}</div>}

      {stage === 'EXPLORING' && caseData && (
        <CrimeSceneMap
          caseData={caseData}
          hotspots={hotspots}
          visibleKeySpots={visibleKeys}
          peers={[]}
          myX={myPos.x}
          myY={myPos.y}
          myAvatarId={avatarId}
          myName={displayName || 'Bạn'}
          keysHeld={keysHeld}
          eligibleToAccuse={eligible}
          paused={Boolean(activeHotspot || talkSuspect || showAccuse || showNotebook)}
          hud={statusBar}
          message={toast}
          onMove={(x, y) => setMyPos({ x, y })}
          onInteractHotspot={handleOpenHotspot}
          onCollectKey={handleCollectKey}
          onUnlockHotspot={handleUnlockHotspot}
          onOpenAccusation={() =>
            eligible
              ? setShowAccuse(true)
              : showToast(`Cần giải đúng ít nhất ${Math.ceil(totalQ / 2)}/${totalQ} chứng cứ trước khi buộc tội.`)
          }
          onTalkSuspect={(s) => setTalkSuspect(s)}
        />
      )}

      {stage === 'FINISHED' && finalResult && (
        <div className="space-y-5">
          <div className="dossier-card p-6 bg-navy text-white space-y-4">
            <div className="flex items-center gap-4 flex-wrap">
              <SuspectAvatar suspect={finalResult.culprit} size={84} />
              <div className="space-y-1 flex-1 min-w-[200px]">
                <div className="text-sm font-bold text-marker">
                  {finalResult.accusationCorrect
                    ? `PHÁ ÁN THÀNH CÔNG! ${finalResult.accusationBonus > 0 ? '+200đ' : '(Danh hiệu)'}`
                    : 'CHƯA CHÍNH XÁC — ĐÃ KHÉP LẠI HỒ SƠ'}
                </div>
                <h2 className="font-display font-black text-3xl">Thủ phạm: {finalResult.culprit.name}</h2>
                {finalResult.correctEvidenceLabel && (
                  <p className="text-xs text-red-200 font-semibold">Bằng chứng vạch trần: {finalResult.correctEvidenceLabel}</p>
                )}
                <p className="text-sm text-slate-200">{finalResult.resolutionText}</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-white/10 rounded-xl p-3">
                <div className="text-2xl font-black text-marker">{finalResult.score}</div>
                <div className="text-xs text-slate-300">Tổng điểm</div>
              </div>
              <div className="bg-white/10 rounded-xl p-3">
                <div className="text-2xl font-black text-emerald-400">{finalResult.correctCount}/{finalResult.totalQuestions}</div>
                <div className="text-xs text-slate-300">Câu đúng</div>
              </div>
              <div className="bg-white/10 rounded-xl p-3">
                <div className="text-lg font-black text-sky-300">{finalResult.detectiveCode || 'Solo'}</div>
                <div className="text-xs text-slate-300">{finalResult.newRankTitle || 'Mã Thám tử'}</div>
              </div>
            </div>
            {finalResult.earnedBadges?.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {finalResult.earnedBadges.map((b: any) => (
                  <span key={b.code} className="px-3 py-1 rounded-full bg-amberx/20 border border-amberx text-amber-200 text-xs font-bold inline-flex items-center gap-1">
                    <Award className="w-3.5 h-3.5" /> {b.icon} {b.name}
                  </span>
                ))}
              </div>
            )}
          </div>
          {finalResult.wrongQuestionsReview?.length > 0 && (
            <div className="dossier-card p-5 bg-paper space-y-3">
              <h3 className="font-display font-bold text-navy text-lg">Ôn lại các câu từng trả lời sai</h3>
              {finalResult.wrongQuestionsReview.map((wq: any, i: number) => (
                <div key={i} className="p-3.5 rounded-xl border border-stamp/25 bg-stamp-light/20 space-y-1 text-sm">
                  <div className="font-bold text-navy">Câu {wq.questionNumber}: <MathText text={wq.prompt} /></div>
                  <div className="text-stamp">Bạn trả lời: <MathText text={wq.yourAnswerText} /></div>
                  <div className="text-clue font-bold">Đáp án đúng: <MathText text={wq.correctAnswerText} /></div>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-3">
            <button type="button" onClick={() => setStage('SETUP')} className="btn-amber">
              <RotateCcw className="w-4 h-4" /> Chơi ván mới (đổi thủ phạm)
            </button>
            <Link to="/library" className="btn-outline">Về Kho đề</Link>
          </div>
        </div>
      )}

      {/* Hotspot Modal */}
      {activeHotspot && (
        <div className="fixed inset-0 z-50 bg-navy/70 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="dossier-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 bg-paper space-y-4">
            <div className="flex items-start justify-between">
              <span className="stamp-badge bg-clue-light text-clue border-clue/30">
                Chứng cứ #{activeHotspot.hs.questionNumber} • {activeHotspot.hs.label}
              </span>
              <button type="button" onClick={() => { setActiveHotspot(null); setFeedback(null); }} className="p-1.5 rounded-lg hover:bg-paper-dark">
                <X className="w-5 h-5" />
              </button>
            </div>
            <h3 className="font-display font-bold text-navy text-lg sm:text-xl"><MathText text={activeHotspot.question.prompt} /></h3>
            {feedback ? (
              <div className={`p-4 rounded-2xl border-2 space-y-2 ${feedback.isCorrect ? 'bg-clue-light/50 border-clue' : 'bg-stamp-light/50 border-stamp'}`}>
                <div className="font-display font-black text-lg flex items-center gap-2 text-navy">
                  {feedback.isCorrect ? <CheckCircle2 className="w-6 h-6 text-clue" /> : <Lock className="w-6 h-6 text-stamp" />}
                  {feedback.isCorrect ? `Chính xác! +${feedback.pointsEarned}đ` : 'Sai rồi! Điểm này bị khóa 60s'}
                </div>
                {feedback.isCorrect ? (
                  <>
                    {feedback.explanation && <p className="text-sm"><strong>Giải thích:</strong> <MathText text={feedback.explanation} /></p>}
                    {feedback.unlockedClue && (
                      <div className="p-3 rounded-xl bg-amberx-light border border-amberx/50 text-sm font-bold text-amber-950">
                        🔎 Manh mối mới: {feedback.unlockedClue.text}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-sm font-semibold text-red-900">
                    Đáp án đúng đang được giữ bí mật! Hãy tìm <strong>Chìa khóa vàng 🔑</strong> ẩn trong phòng để mở ngay hoặc chờ 60 giây.
                  </p>
                )}
                <button type="button" onClick={() => { setActiveHotspot(null); setFeedback(null); }} className="btn-primary !py-2 text-sm">
                  Quay lại bản đồ
                </button>
              </div>
            ) : (
              <>
                <QuestionInput question={activeHotspot.question} magnifierHint={hint} onSubmit={handleAnswerHotspot} />
                <div className="flex items-center gap-2 pt-2 border-t border-navy/10">
                  <button type="button" onClick={() => speakVietnamese(activeHotspot.question.prompt)} className="btn-outline !py-1.5 !px-2.5 text-xs">
                    <Volume2 className="w-3.5 h-3.5" /> Đọc
                  </button>
                  <button
                    type="button"
                    disabled={!activeHotspot.question.hasMagnifier || !activeHotspot.question.magnifierApplicable}
                    onClick={handleUseMagnifier}
                    className="btn-amber !py-1.5 !px-2.5 text-xs"
                  >
                    🔍 Kính lúp
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {talkSuspect && (
        <div className="fixed inset-0 z-50 bg-navy/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="dossier-card p-5 max-w-md w-full bg-paper space-y-3">
            <div className="flex items-center gap-3">
              <SuspectAvatar suspect={talkSuspect} size={56} />
              <div className="flex-1">
                <h3 className="font-display font-black text-navy">{talkSuspect.name}</h3>
                <p className="text-xs text-slate-500">{talkSuspect.role}</p>
              </div>
              <button type="button" onClick={() => setTalkSuspect(null)} className="p-1.5"><X className="w-5 h-5" /></button>
            </div>
            <p className="p-3 rounded-xl bg-amberx-light/50 text-sm italic">“{suspectStatements[talkSuspect.id] || talkSuspect.alibi}”</p>
            <button type="button" onClick={() => setTalkSuspect(null)} className="btn-primary w-full !py-2 text-sm">Đóng</button>
          </div>
        </div>
      )}

      {showAccuse && caseData && (
        <AccusationModal
          caseData={caseData}
          suspectStatements={suspectStatements}
          evidenceOptions={evidenceOptions}
          clues={clues}
          onClose={() => setShowAccuse(false)}
          onConfirm={handleAccuse}
        />
      )}

      {showNotebook && caseData && (
        <div className="fixed inset-0 z-50 bg-navy/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-parchment w-full sm:max-w-4xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-navy/10">
              <h2 className="font-display font-black text-navy text-xl">Sổ tay Thám tử</h2>
              <button type="button" onClick={() => setShowNotebook(false)} className="btn-outline !py-1.5 !px-3 text-xs"><X className="w-4 h-4" /> Đóng</button>
            </div>
            <DetectiveNotebook
              caseData={caseData}
              clues={clues}
              suspectStatements={suspectStatements}
              eliminatedIds={eliminatedIds}
              onToggleEliminate={(id) =>
                setEliminatedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}

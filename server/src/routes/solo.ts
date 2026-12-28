import { Router } from 'express';
import { prisma } from '../db';
import { hydrateCaseRow } from '../utils/caseHydrate';
import { buildHotspotAssignments } from '../services/roomManager';
import {
  buildAccusationEvidenceOptions,
  buildResolutionText,
  generateCaseClues,
  getSuspectStatementsForMatch,
  pickRandomCulprit,
  toPlayerCaseData,
} from '../../../shared/detectiveEngine';
import {
  calculateQuestionPoints,
  formatCorrectAnswerText,
  formatSubmittedAnswerText,
  generateMagnifierHint,
  gradeAnswer,
  isEligibleToAccuse,
  isMagnifierApplicable,
  shuffleOptionsForPlayer,
} from '../../../shared/grading';
import { evaluateGameBadges, generateDetectiveCode, getRankFromXp } from '../../../shared/ranks';
import type {
  AccusationEvidenceOption,
  ClueItem,
  DetectiveCaseData,
  ExplorationHotspotState,
  MapHotspotDef,
  QuestionData,
  Suspect,
} from '../../../shared/types';

const router = Router();
const LOCK_DURATION_MS = 60_000;

interface SoloState {
  id: string;
  quizTitle: string;
  caseData: DetectiveCaseData;
  culpritId: string;
  suspectStatements: Record<string, string>;
  evidenceOptions: AccusationEvidenceOption[];
  cluesPool: ClueItem[];
  questions: QuestionData[];
  hotspotAssignments: Array<{ hotspot: MapHotspotDef; questionId: string; questionNumber: number }>;
  solvedQuestionIds: string[];
  lockedQuestionUntil: Record<string, number>;
  openedAt: Record<string, number>; // server clock, per question
  collectedKeySpotIds: string[];
  keyedSpotIds: string[]; // server-only secret key locations
  keysHeld: number;
  maxMistakes: number;
  score: number;
  correctCount: number;
  wrongCount: number;
  totalResponseTimeMs: number;
  fastestCorrectMs: number | null;
  isStruckOut: boolean;
  magnifierUsed: boolean;
  unlockedClues: ClueItem[];
  answers: Map<
    string,
    {
      questionId: string;
      prompt: string;
      type: QuestionData['type'];
      submittedAnswer: string | string[];
      isCorrect: boolean;
      yourAnswerText: string;
      correctAnswerText: string;
      explanation?: string;
      pointsEarned: number;
    }
  >;
  accusationSuspectId: string | null;
  accusationEvidenceId: string | null;
  accusationCorrect: boolean | null;
  accusationBonus: number;
  detectiveCode: string | null;
  avatarId: string;
  finished: boolean;
  createdAt: number;
}

const soloSessions = new Map<string, SoloState>();

function buildSoloHotspots(st: SoloState): ExplorationHotspotState[] {
  const now = Date.now();
  return st.hotspotAssignments.map((a) => {
    const isSolved = st.solvedQuestionIds.includes(a.questionId);
    const lockUntil = st.lockedQuestionUntil[a.questionId] || 0;
    const isLocked = !isSolved && lockUntil > now;
    return {
      hotspotId: a.hotspot.id,
      label: a.hotspot.label,
      roomId: a.hotspot.roomId,
      x: a.hotspot.x,
      y: a.hotspot.y,
      icon: a.hotspot.icon,
      questionId: a.questionId,
      questionNumber: a.questionNumber,
      status: isSolved ? 'SOLVED' : isLocked ? 'LOCKED' : 'AVAILABLE',
      lockedUntilMs: isLocked ? lockUntil : null,
    };
  });
}

function buildSoloMeta(st: SoloState) {
  return {
    score: st.score,
    correctCount: st.correctCount,
    wrongCount: st.wrongCount,
    totalQuestions: st.questions.length,
    isStruckOut: st.isStruckOut,
    magnifierUsed: st.magnifierUsed,
    keysHeld: st.keysHeld,
    clues: st.unlockedClues,
    hotspots: buildSoloHotspots(st),
    visibleKeySpots: (st.caseData.keySpots || []).filter(
      (k) => !st.collectedKeySpotIds.includes(k.id),
    ),
    eligibleToAccuse: isEligibleToAccuse(st.solvedQuestionIds.length, st.questions.length),
  };
}

setInterval(() => {
  const cutoff = Date.now() - 3 * 60 * 60 * 1000;
  for (const [id, st] of soloSessions.entries()) {
    if (st.createdAt < cutoff) soloSessions.delete(id);
  }
}, 30 * 60 * 1000).unref();

router.post('/start', async (req, res) => {
  const { quizId, caseId, detectiveCode, displayName, avatarId } = req.body || {};

  const quiz = quizId
    ? await prisma.quizSet.findUnique({
        where: { id: String(quizId) },
        include: { questions: { orderBy: { orderIndex: 'asc' } } },
      })
    : await prisma.quizSet.findFirst({
        where: { isBuiltin: true },
        include: { questions: { orderBy: { orderIndex: 'asc' } } },
      });

  if (!quiz || quiz.questions.length === 0) {
    res.status(404).json({ error: 'Không tìm thấy bộ câu hỏi phù hợp.' });
    return;
  }

  const caseRow = caseId
    ? await prisma.detectiveCase.findUnique({ where: { id: String(caseId) } })
    : await prisma.detectiveCase.findFirst({ orderBy: { createdAt: 'asc' } });

  if (!caseRow) {
    res.status(404).json({ error: 'Không tìm thấy vụ án.' });
    return;
  }

  const caseData = hydrateCaseRow(caseRow);
  const questions: QuestionData[] = quiz.questions.map((q) => ({
    id: q.id,
    type: q.type as QuestionData['type'],
    prompt: q.prompt,
    options: (q.options as any) || [],
    correctAnswer: q.correctAnswer as any,
    ignoreDiacritics: q.ignoreDiacritics,
    timeLimitSec: q.timeLimitSec,
    explanation: q.explanation,
    hintText: q.hintText,
    isCalculation: q.isCalculation,
    imageUrl: q.imageUrl,
  }));

  const culprit = pickRandomCulprit(caseData);
  const suspectStatements = getSuspectStatementsForMatch(caseData, culprit.id);
  const evidenceOptions = buildAccusationEvidenceOptions(caseData, culprit.id);
  const cluesPool = generateCaseClues(caseData, culprit.id, questions.length);
  const hotspotAssignments = buildHotspotAssignments(caseData, questions);
  const id = `solo_${Math.random().toString(36).slice(2, 12)}`;

  let cleanCode: string | null = detectiveCode ? String(detectiveCode).trim().toUpperCase() : null;
  if (cleanCode) {
    const existing = await prisma.detectiveProfile.findUnique({ where: { code: cleanCode } });
    if (!existing) cleanCode = null;
  }
  if (!cleanCode && displayName) {
    const newCode = generateDetectiveCode();
    const profile = await prisma.detectiveProfile.create({
      data: { code: newCode, displayName: String(displayName).trim().slice(0, 28) || 'Thám tử Solo' },
    });
    cleanCode = profile.code;
  }

  const shuffledSpots = [...(caseData.keySpots || [])];
  for (let i = shuffledSpots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledSpots[i], shuffledSpots[j]] = [shuffledSpots[j], shuffledSpots[i]];
  }
  const keyedSpotIds = shuffledSpots
    .slice(0, Math.max(4, Math.ceil(shuffledSpots.length / 2)))
    .map((s) => s.id);

  const state: SoloState = {
    id,
    quizTitle: quiz.title,
    caseData,
    culpritId: culprit.id,
    suspectStatements,
    evidenceOptions,
    cluesPool,
    questions,
    hotspotAssignments,
    solvedQuestionIds: [],
    lockedQuestionUntil: {},
    openedAt: {},
    collectedKeySpotIds: [],
    keyedSpotIds,
    keysHeld: 0,
    maxMistakes: 3,
    score: 0,
    correctCount: 0,
    wrongCount: 0,
    totalResponseTimeMs: 0,
    fastestCorrectMs: null,
    isStruckOut: false,
    magnifierUsed: false,
    unlockedClues: [],
    answers: new Map(),
    accusationSuspectId: null,
    accusationEvidenceId: null,
    accusationCorrect: null,
    accusationBonus: 0,
    detectiveCode: cleanCode,
    avatarId: avatarId || 'classic',
    finished: false,
    createdAt: Date.now(),
  };
  soloSessions.set(id, state);

  res.status(201).json({
    soloId: id,
    quizTitle: state.quizTitle,
    caseData: toPlayerCaseData(state.caseData),
    suspectStatements,
    evidenceOptions,
    maxMistakes: state.maxMistakes,
    detectiveCode: state.detectiveCode,
    avatarId: state.avatarId,
    stats: buildSoloMeta(state),
  });
});

router.post('/:id/open-hotspot', (req, res) => {
  const st = soloSessions.get(req.params.id);
  if (!st || st.finished) {
    res.status(404).json({ error: 'Phiên tự luyện không tồn tại.' });
    return;
  }
  const assigned = st.hotspotAssignments.find((a) => a.hotspot.id === req.body?.hotspotId);
  if (!assigned) {
    res.status(404).json({ error: 'Không tìm thấy điểm chứng cứ.' });
    return;
  }
  if (st.solvedQuestionIds.includes(assigned.questionId)) {
    res.status(400).json({ error: 'Bạn đã giải mã điểm chứng cứ này rồi.' });
    return;
  }
  const lockedUntil = st.lockedQuestionUntil[assigned.questionId] || 0;
  if (lockedUntil > Date.now()) {
    res.status(423).json({
      error: 'Điểm chứng cứ đang bị khóa 60s! Tìm Chìa khóa ẩn trong phòng để mở ngay.',
      lockedUntilMs: lockedUntil,
    });
    return;
  }
  // The clock starts on the first look, so closing and reopening cannot reset the speed bonus
  st.openedAt[assigned.questionId] ??= Date.now();

  const q = st.questions.find((qq) => qq.id === assigned.questionId)!;
  const options =
    q.type === 'SINGLE_CHOICE' || q.type === 'MULTI_CHOICE' || q.type === 'ORDERING'
      ? shuffleOptionsForPlayer(q.options, st.id, q.id)
      : q.options;

  res.json({
    question: {
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      options,
      timeLimitSec: q.timeLimitSec || (q.isCalculation ? 45 : 30),
      isCalculation: q.isCalculation,
      imageUrl: q.imageUrl,
      questionNumber: assigned.questionNumber,
      totalQuestions: st.questions.length,
      hasMagnifier: !st.magnifierUsed,
      magnifierApplicable: isMagnifierApplicable(q),
    },
  });
});

router.post('/:id/magnifier', (req, res) => {
  const st = soloSessions.get(req.params.id);
  if (!st || st.finished) {
    res.status(404).json({ error: 'Phiên tự luyện không tồn tại.' });
    return;
  }
  if (st.magnifierUsed) {
    res.status(400).json({ error: 'Bạn đã dùng Kính lúp trong ván này rồi.' });
    return;
  }
  const q = st.questions.find((qq) => qq.id === req.body?.questionId) || st.questions[0];
  const hint = generateMagnifierHint(q);
  if (!hint.applicable) {
    res.status(400).json({ error: hint.message });
    return;
  }
  st.magnifierUsed = true;
  res.json({ hint });
});

router.post('/:id/answer-hotspot', (req, res) => {
  const st = soloSessions.get(req.params.id);
  if (!st || st.finished) {
    res.status(404).json({ error: 'Phiên tự luyện không tồn tại.' });
    return;
  }
  const assigned = st.hotspotAssignments.find((a) => a.hotspot.id === req.body?.hotspotId);
  if (!assigned) {
    res.status(404).json({ error: 'Không tìm thấy điểm chứng cứ.' });
    return;
  }
  const q = st.questions.find((qq) => qq.id === assigned.questionId)!;
  if (st.solvedQuestionIds.includes(q.id)) {
    res.status(400).json({ error: 'Bạn đã giải mã điểm chứng cứ này rồi.' });
    return;
  }
  const lockedUntil = st.lockedQuestionUntil[q.id] || 0;
  if (lockedUntil > Date.now()) {
    res.status(423).json({ error: 'Điểm chứng cứ đang bị khóa!', lockedUntilMs: lockedUntil });
    return;
  }
  if (!st.openedAt[q.id]) {
    res.status(400).json({ error: 'Hãy mở điểm chứng cứ trước khi trả lời.' });
    return;
  }

  const submitted = req.body?.answer;
  const limitMs = (q.timeLimitSec || (q.isCalculation ? 45 : 30)) * 1000;
  const responseTimeMs = Math.max(300, Math.min(Date.now() - st.openedAt[q.id], limitMs * 3));
  delete st.openedAt[q.id];
  const isCorrect = gradeAnswer(q, submitted);
  const { pointsEarned, speedBonus } = calculateQuestionPoints(
    isCorrect,
    responseTimeMs,
    limitMs,
    st.isStruckOut,
  );

  let unlockedClue: ClueItem | null = null;
  let lockedUntilMs: number | undefined;

  if (isCorrect) {
    st.correctCount += 1;
    st.score += pointsEarned;
    if (!st.solvedQuestionIds.includes(q.id)) st.solvedQuestionIds.push(q.id);
    delete st.lockedQuestionUntil[q.id];
    if (st.fastestCorrectMs === null || responseTimeMs < st.fastestCorrectMs) {
      st.fastestCorrectMs = responseTimeMs;
    }
    const nextClue = st.cluesPool[st.correctCount - 1];
    if (nextClue && !st.unlockedClues.some((c) => c.id === nextClue.id)) {
      st.unlockedClues.push(nextClue);
      unlockedClue = nextClue;
    }
  } else {
    st.wrongCount += 1;
    if (st.wrongCount >= st.maxMistakes) st.isStruckOut = true;
    lockedUntilMs = Date.now() + LOCK_DURATION_MS;
    st.lockedQuestionUntil[q.id] = lockedUntilMs;
  }

  st.totalResponseTimeMs += responseTimeMs;
  st.answers.set(q.id, {
    questionId: q.id,
    prompt: q.prompt,
    type: q.type,
    submittedAnswer: submitted ?? '',
    isCorrect,
    yourAnswerText: formatSubmittedAnswerText(q, submitted),
    correctAnswerText: formatCorrectAnswerText(q),
    explanation: q.explanation,
    pointsEarned,
  });

  res.json({
    result: {
      isCorrect,
      pointsEarned,
      speedBonus,
      explanation: isCorrect ? q.explanation : undefined, // Keep answer hidden on wrong!
      unlockedClue,
      lockedUntilMs,
    },
    stats: buildSoloMeta(st),
  });
});

router.post('/:id/collect-key', (req, res) => {
  const st = soloSessions.get(req.params.id);
  if (!st || st.finished) {
    res.status(404).json({ error: 'Phiên tự luyện không tồn tại.' });
    return;
  }
  const allSpots = st.caseData.keySpots || [];
  const keySpot = allSpots.find((k) => k.id === req.body?.keySpotId);
  if (!keySpot || st.collectedKeySpotIds.includes(keySpot.id)) {
    res.status(400).json({ error: 'Bạn đã lục soát vị trí này rồi.' });
    return;
  }
  st.collectedKeySpotIds.push(keySpot.id);
  const foundKey = st.keyedSpotIds.includes(keySpot.id);
  if (foundKey) {
    st.keysHeld += 1;
  } else if (st.collectedKeySpotIds.length >= allSpots.length && st.keysHeld === 0 && allSpots.length > 0) {
    const others = allSpots.filter((s) => s.id !== keySpot.id);
    const respawn = others[Math.floor(Math.random() * others.length)] || allSpots[0];
    st.collectedKeySpotIds = st.collectedKeySpotIds.filter((id) => id !== respawn.id);
    st.keyedSpotIds = Array.from(new Set([...st.keyedSpotIds, respawn.id]));
  }
  res.json({
    ok: true,
    foundKey,
    message: foundKey
      ? `🔑 Tìm thấy Chìa khóa ẩn tại "${keySpot.label}"!`
      : `Trống rỗng! Không thấy chìa khóa tại "${keySpot.label}" — hãy thử chỗ khác.`,
    stats: buildSoloMeta(st),
  });
});

router.post('/:id/unlock-hotspot', (req, res) => {
  const st = soloSessions.get(req.params.id);
  if (!st || st.finished) {
    res.status(404).json({ error: 'Phiên tự luyện không tồn tại.' });
    return;
  }
  if (st.keysHeld <= 0) {
    res.status(400).json({ error: 'Bạn chưa có Chìa khóa! Hãy tìm chìa vàng ẩn trong các phòng.' });
    return;
  }
  const assigned = st.hotspotAssignments.find((a) => a.hotspot.id === req.body?.hotspotId);
  if (!assigned) {
    res.status(404).json({ error: 'Không tìm thấy điểm chứng cứ.' });
    return;
  }
  if ((st.lockedQuestionUntil[assigned.questionId] || 0) <= Date.now()) {
    delete st.lockedQuestionUntil[assigned.questionId];
    res.json({ ok: true, stats: buildSoloMeta(st) }); // lock already expired: keep the key
    return;
  }
  st.keysHeld -= 1;
  delete st.lockedQuestionUntil[assigned.questionId];
  res.json({ ok: true, stats: buildSoloMeta(st) });
});

router.post('/:id/accuse', async (req, res) => {
  const st = soloSessions.get(req.params.id);
  if (!st) {
    res.status(404).json({ error: 'Phiên tự luyện không tồn tại.' });
    return;
  }

  if (st.finished) {
    res.status(400).json({ error: 'Vụ án này đã khép lại. Hãy bắt đầu ván mới.' });
    return;
  }

  const suspectId = req.body?.suspectId ? String(req.body.suspectId) : null;
  const evidenceId = req.body?.evidenceId ? String(req.body.evidenceId) : null;
  const eligible = isEligibleToAccuse(st.solvedQuestionIds.length, st.questions.length);

  if (!eligible) {
    res.status(400).json({
      error: `Cần giải đúng ít nhất ${Math.ceil(st.questions.length * 0.5)}/${st.questions.length} chứng cứ trước khi buộc tội.`,
    });
    return;
  }
  if (!suspectId || !st.caseData.suspects.some((s) => s.id === suspectId)) {
    res.status(400).json({ error: 'Hãy chọn một nghi phạm.' });
    return;
  }

  const culpritCorrect = suspectId === st.culpritId;
  const evidenceCorrect = evidenceId === `ev_${st.culpritId}`;

  st.accusationSuspectId = suspectId;
  st.accusationEvidenceId = evidenceId;
  st.accusationCorrect = culpritCorrect && evidenceCorrect;
  if (st.accusationCorrect && !st.isStruckOut) {
    st.accusationBonus = 200;
    st.score += 200;
  }
  st.finished = true;

  const culprit = st.caseData.suspects.find((s) => s.id === st.culpritId) as Suspect;
  const resolutionText = buildResolutionText(st.caseData, culprit);

  let earnedBadges: any[] = [];
  let newRankTitle: string | undefined;

  if (st.detectiveCode) {
    const profile = await prisma.detectiveProfile.findUnique({ where: { code: st.detectiveCode } });
    if (profile) {
      const prevAvg =
        profile.totalAnswered > 0 ? profile.totalCorrect / profile.totalAnswered : null;
      earnedBadges = evaluateGameBadges({
        gamesPlayedBefore: profile.gamesPlayed,
        previousAvgAccuracy: prevAvg,
        correctCount: st.correctCount,
        wrongCount: st.wrongCount,
        totalQuestions: st.questions.length,
        accusationCorrect: st.accusationCorrect,
        isStruckOut: st.isStruckOut,
        magnifierUsed: st.magnifierUsed,
        fastestCorrectMs: st.fastestCorrectMs,
      });
      const existingCodes = Array.isArray(profile.badges) ? (profile.badges as string[]) : [];
      const mergedBadges = Array.from(new Set([...existingCodes, ...earnedBadges.map((b) => b.code)]));
      const xpGain = Math.max(50, Math.round(st.score / 5)) + (st.accusationCorrect ? 80 : 0);
      const newXp = profile.xp + xpGain;
      const rank = getRankFromXp(newXp);
      newRankTitle = rank.title;

      await prisma.detectiveProfile.update({
        where: { id: profile.id },
        data: {
          xp: newXp,
          rankTitle: rank.title,
          gamesPlayed: { increment: 1 },
          casesSolved: { increment: st.accusationCorrect ? 1 : 0 },
          totalCorrect: { increment: st.correctCount },
          totalAnswered: { increment: st.questions.length },
          badges: mergedBadges,
        },
      });
    }
  }

  res.json({
    finished: true,
    score: st.score,
    correctCount: st.correctCount,
    wrongCount: st.wrongCount,
    totalQuestions: st.questions.length,
    isStruckOut: st.isStruckOut,
    eligibleToAccuse: eligible,
    culpritCorrect,
    evidenceCorrect,
    accusationCorrect: st.accusationCorrect,
    accusationBonus: st.accusationBonus,
    culprit,
    correctEvidenceLabel: culprit.contradictionLabel,
    resolutionText,
    wrongQuestionsReview: Array.from(st.answers.values())
      .filter((a) => !a.isCorrect)
      .map((a) => ({
        questionNumber: st.questions.findIndex((q) => q.id === a.questionId) + 1,
        prompt: a.prompt,
        type: a.type,
        yourAnswerText: a.yourAnswerText,
        correctAnswerText: a.correctAnswerText,
        explanation: a.explanation,
      })),
    earnedBadges,
    newRankTitle,
    detectiveCode: st.detectiveCode,
  });
});

export default router;

import type {
  AnswerRecord,
  ClueItem,
  LeaderboardEntry,
  MagnifierHint,
  PlayerState,
  QuestionData,
  TeamState,
} from './types';

export const TEAM_COLORS = [
  '#1B2A4A',
  '#B91C1C',
  '#0F766E',
  '#D97706',
  '#4F46E5',
  '#9333EA',
  '#0369A1',
  '#15803D',
];

/**
 * Normalize Vietnamese/English text for short answer comparison.
 * Strips whitespace, lowercases, optionally removes diacritics (including đ/Đ -> d).
 */
export function normalizeShortAnswer(text: string, ignoreDiacritics = true): string {
  let out = String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,!?;:"'""'']/g, '');

  if (ignoreDiacritics) {
    out = out
      .replace(/đ/g, 'd')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  } else {
    out = out.normalize('NFC');
  }

  return out.trim();
}

export function gradeAnswer(
  question: Pick<QuestionData, 'type' | 'correctAnswer' | 'ignoreDiacritics'>,
  submitted: string | string[] | null | undefined,
): boolean {
  if (submitted === null || submitted === undefined) return false;

  switch (question.type) {
    case 'SINGLE_CHOICE':
    case 'TRUE_FALSE': {
      if (Array.isArray(submitted)) return false;
      const expected = String(question.correctAnswer).trim();
      return String(submitted).trim() === expected;
    }

    case 'MULTI_CHOICE': {
      const expectedArr = Array.isArray(question.correctAnswer)
        ? question.correctAnswer.map((v) => String(v).trim())
        : [String(question.correctAnswer).trim()];
      const submittedArr = Array.isArray(submitted)
        ? submitted.map((v) => String(v).trim())
        : [];
      const expectedSet = new Set(expectedArr.filter(Boolean));
      const submittedSet = new Set(submittedArr.filter(Boolean));
      if (expectedSet.size === 0 || expectedSet.size !== submittedSet.size) return false;
      for (const id of expectedSet) {
        if (!submittedSet.has(id)) return false;
      }
      return true;
    }

    case 'SHORT_ANSWER': {
      if (Array.isArray(submitted)) return false;
      const ignoreDia = question.ignoreDiacritics !== false;
      const userNorm = normalizeShortAnswer(submitted, ignoreDia);
      if (!userNorm) return false;
      const acceptedList = Array.isArray(question.correctAnswer)
        ? question.correctAnswer
        : [question.correctAnswer];
      return acceptedList.some((acc) => normalizeShortAnswer(acc, ignoreDia) === userNorm);
    }

    case 'ORDERING': {
      const expectedArr = Array.isArray(question.correctAnswer)
        ? question.correctAnswer.map((v) => String(v).trim())
        : [];
      const submittedArr = Array.isArray(submitted)
        ? submitted.map((v) => String(v).trim())
        : [];
      if (expectedArr.length === 0 || expectedArr.length !== submittedArr.length) return false;
      return expectedArr.every((id, idx) => submittedArr[idx] === id);
    }

    default:
      return false;
  }
}

export function calculateQuestionPoints(
  isCorrect: boolean,
  responseTimeMs: number,
  effectiveTimeLimitMs: number,
  isStruckOut: boolean,
): { pointsEarned: number; speedBonus: number } {
  if (!isCorrect || isStruckOut) {
    return { pointsEarned: 0, speedBonus: 0 };
  }
  const safeLimit = Math.max(effectiveTimeLimitMs, 1000);
  const clampedTime = Math.max(0, Math.min(responseTimeMs, safeLimit));
  const ratio = 1 - clampedTime / safeLimit;
  const speedBonus = Math.round(Math.max(0, Math.min(50, ratio * 50)));
  return { pointsEarned: 100 + speedBonus, speedBonus };
}

export function isMagnifierApplicable(question: Pick<QuestionData, 'type' | 'options'>): boolean {
  if (question.type === 'TRUE_FALSE') return false;
  if (question.type === 'SINGLE_CHOICE') return question.options.length >= 3;
  if (question.type === 'MULTI_CHOICE') return question.options.length >= 3;
  if (question.type === 'SHORT_ANSWER') return true;
  if (question.type === 'ORDERING') return question.options.length >= 2;
  return false;
}

export function generateMagnifierHint(question: QuestionData): MagnifierHint {
  if (!isMagnifierApplicable(question)) {
    return {
      type: question.type,
      applicable: false,
      message: 'Kính lúp không áp dụng cho câu hỏi Đúng/Sai.',
    };
  }

  switch (question.type) {
    case 'SINGLE_CHOICE': {
      const correctId = String(question.correctAnswer);
      const wrongIds = question.options.filter((o) => o.id !== correctId).map((o) => o.id);
      const hideCount = Math.min(2, Math.max(1, wrongIds.length - 1));
      const hiddenOptionIds = deterministicSlice(wrongIds, question.id, hideCount);
      return {
        type: question.type,
        applicable: true,
        hiddenOptionIds,
        message: `Đã dùng Kính lúp: loại bỏ ${hiddenOptionIds.length} đáp án sai.`,
      };
    }

    case 'MULTI_CHOICE': {
      const correctSet = new Set(
        Array.isArray(question.correctAnswer)
          ? question.correctAnswer.map(String)
          : [String(question.correctAnswer)],
      );
      const wrongIds = question.options.filter((o) => !correctSet.has(o.id)).map((o) => o.id);
      const hideCount = Math.min(2, wrongIds.length);
      const hiddenOptionIds = deterministicSlice(wrongIds, question.id, hideCount);
      if (hiddenOptionIds.length === 0) {
        return {
          type: question.type,
          applicable: false,
          message: 'Không có đáp án sai để loại bỏ trong câu này.',
        };
      }
      return {
        type: question.type,
        applicable: true,
        hiddenOptionIds,
        message: `Đã dùng Kính lúp: loại bỏ ${hiddenOptionIds.length} đáp án nhiễu.`,
      };
    }

    case 'SHORT_ANSWER': {
      const accepted = Array.isArray(question.correctAnswer)
        ? question.correctAnswer[0] ?? ''
        : question.correctAnswer;
      const clean = String(accepted).trim();
      const firstChar = clean.charAt(0).toUpperCase();
      const wordCount = clean.split(/\s+/).filter(Boolean).length;
      const hintParts = [];
      if (question.hintText && question.hintText.trim()) {
        hintParts.push(question.hintText.trim());
      }
      if (clean.length > 0) {
        hintParts.push(`Bắt đầu bằng "${firstChar}..." (${clean.length} ký tự, ${wordCount} từ)`);
      }
      return {
        type: question.type,
        applicable: true,
        shortAnswerHint: hintParts.join(' • '),
        message: 'Đã dùng Kính lúp: hé lộ gợi ý đáp án ngắn.',
      };
    }

    case 'ORDERING': {
      const correctOrder = Array.isArray(question.correctAnswer)
        ? question.correctAnswer.map(String)
        : [];
      const firstId = correctOrder[0];
      const opt = question.options.find((o) => o.id === firstId);
      if (!opt) {
        return {
          type: question.type,
          applicable: false,
          message: 'Không thể tạo gợi ý cho câu sắp xếp này.',
        };
      }
      return {
        type: question.type,
        applicable: true,
        pinnedOrderItem: { index: 0, optionId: opt.id, text: opt.text },
        message: `Đã dùng Kính lúp: mục đầu tiên (vị trí #1) là "${opt.text}".`,
      };
    }

    default:
      return {
        type: question.type,
        applicable: false,
        message: 'Kính lúp không khả dụng cho dạng câu hỏi này.',
      };
  }
}

function deterministicSlice<T>(items: T[], seedStr: string, count: number): T[] {
  const arr = [...items];
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    const j = hash % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, count);
}

export function formatCorrectAnswerText(question: QuestionData): string {
  switch (question.type) {
    case 'SINGLE_CHOICE':
    case 'TRUE_FALSE': {
      const opt = question.options.find((o) => o.id === String(question.correctAnswer));
      return opt ? opt.text : String(question.correctAnswer);
    }
    case 'MULTI_CHOICE': {
      const ids = Array.isArray(question.correctAnswer)
        ? question.correctAnswer.map(String)
        : [String(question.correctAnswer)];
      return ids
        .map((id) => question.options.find((o) => o.id === id)?.text ?? id)
        .join(' | ');
    }
    case 'SHORT_ANSWER': {
      const list = Array.isArray(question.correctAnswer)
        ? question.correctAnswer
        : [question.correctAnswer];
      return list.join(' / ');
    }
    case 'ORDERING': {
      const ids = Array.isArray(question.correctAnswer)
        ? question.correctAnswer.map(String)
        : [];
      return ids
        .map((id, i) => `${i + 1}. ${question.options.find((o) => o.id === id)?.text ?? id}`)
        .join(' → ');
    }
  }
}

export function formatSubmittedAnswerText(
  question: QuestionData,
  submitted: string | string[] | null | undefined,
): string {
  if (submitted === null || submitted === undefined || submitted === '') return '(Chưa trả lời)';
  switch (question.type) {
    case 'SINGLE_CHOICE':
    case 'TRUE_FALSE': {
      const opt = question.options.find((o) => o.id === String(submitted));
      return opt ? opt.text : String(submitted);
    }
    case 'MULTI_CHOICE': {
      if (!Array.isArray(submitted) || submitted.length === 0) return '(Chưa chọn)';
      return submitted
        .map((id) => question.options.find((o) => o.id === id)?.text ?? id)
        .join(' | ');
    }
    case 'SHORT_ANSWER':
      return String(submitted).trim() || '(Để trống)';
    case 'ORDERING': {
      if (!Array.isArray(submitted) || submitted.length === 0) return '(Chưa sắp xếp)';
      return submitted
        .map((id, i) => `${i + 1}. ${question.options.find((o) => o.id === id)?.text ?? id}`)
        .join(' → ');
    }
  }
}

export function isEligibleToAccuse(correctCount: number, totalQuestions: number): boolean {
  if (totalQuestions <= 0) return false;
  return correctCount * 2 >= totalQuestions; // >= 50%
}

export function buildTeamsFromPlayers(
  players: PlayerState[],
  teamDefs: Array<{ id: string; name: string; color: string }>,
): TeamState[] {
  const teams: TeamState[] = teamDefs.map((def) => {
    const members = players.filter((p) => p.teamId === def.id);
    const clueSet = new Set<string>();
    const solvedSet = new Set<string>();
    let totalScore = 0;
    let totalCorrect = 0;
    let totalTime = 0;
    for (const m of members) {
      totalScore += m.score;
      totalCorrect += m.correctCount;
      totalTime += m.totalResponseTimeMs;
      for (const cid of m.clueIds) clueSet.add(cid);
      for (const qid of m.solvedQuestionIds || []) solvedSet.add(qid);
    }
    const averageScore = members.length > 0 ? Math.round(totalScore / members.length) : 0;
    return {
      id: def.id,
      name: def.name,
      color: def.color,
      memberIds: members.map((m) => m.id),
      memberCount: members.length,
      averageScore,
      totalCorrect,
      totalResponseTimeMs: totalTime,
      clueIds: Array.from(clueSet),
      solvedQuestionIds: Array.from(solvedSet),
      rank: 1,
    };
  });

  teams.sort((a, b) => {
    if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
    if (b.totalCorrect !== a.totalCorrect) return b.totalCorrect - a.totalCorrect;
    return a.totalResponseTimeMs - b.totalResponseTimeMs;
  });

  teams.forEach((t, idx) => {
    t.rank = idx + 1;
  });
  return teams;
}

/**
 * Race-to-finish leaderboard for EXPLORATION mode:
 * 1) Everyone who solved the case correctly (accusationCorrect === true) ranks FIRST,
 *    sorted by fastest finish time (finishedAtMs ASC), then score DESC.
 * 2) Everyone else (wrong accusation or still exploring) ranks AFTER them,
 *    sorted by score DESC, then correctCount DESC, then totalResponseTimeMs ASC.
 */
export function buildExplorationLeaderboard(
  players: PlayerState[],
  mode: 'INDIVIDUAL' | 'TEAM',
  teams: TeamState[],
): LeaderboardEntry[] {
  if (mode === 'TEAM') {
    const sortedTeams = [...teams].sort((a, b) => {
      const aMembers = players.filter((p) => p.teamId === a.id);
      const bMembers = players.filter((p) => p.teamId === b.id);
      const aSolved = aMembers.find((m) => m.accusationCorrect === true);
      const bSolved = bMembers.find((m) => m.accusationCorrect === true);
      if (aSolved && !bSolved) return -1;
      if (!aSolved && bSolved) return 1;
      if (aSolved && bSolved) {
        return (aSolved.finishedAtMs ?? Infinity) - (bSolved.finishedAtMs ?? Infinity);
      }
      if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
      return b.totalCorrect - a.totalCorrect;
    });
    return sortedTeams.map((t, idx) => {
      const solved = players.find((p) => p.teamId === t.id && p.accusationCorrect === true);
      return {
        rank: idx + 1,
        id: t.id,
        name: t.name,
        score: t.averageScore,
        correctCount: t.totalCorrect,
        totalResponseTimeMs: t.totalResponseTimeMs,
        isTeam: true,
        memberCount: t.memberCount,
        color: t.color,
        accusationCorrect: solved ? true : null,
        finishedAtMs: solved?.finishedAtMs ?? null,
      };
    });
  }

  const sorted = [...players].sort((a, b) => {
    const aWon = a.accusationCorrect === true;
    const bWon = b.accusationCorrect === true;
    if (aWon && !bWon) return -1;
    if (!aWon && bWon) return 1;
    if (aWon && bWon) {
      const tDiff = (a.finishedAtMs ?? Infinity) - (b.finishedAtMs ?? Infinity);
      if (tDiff !== 0) return tDiff;
    }
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.totalResponseTimeMs - b.totalResponseTimeMs;
  });

  return sorted.map((p, idx) => ({
    rank: idx + 1,
    id: p.id,
    name: p.displayName,
    score: p.score,
    correctCount: p.correctCount,
    totalResponseTimeMs: p.totalResponseTimeMs,
    isTeam: false,
    accusationCorrect: p.accusationCorrect,
    finishedAtMs: p.finishedAtMs ?? null,
    isStruckOut: p.isStruckOut,
    avatarId: p.avatarId,
  }));
}

export function buildLeaderboard(
  players: PlayerState[],
  mode: 'INDIVIDUAL' | 'TEAM',
  teams: TeamState[],
): LeaderboardEntry[] {
  if (mode === 'TEAM') {
    return teams.map((t) => ({
      rank: t.rank,
      id: t.id,
      name: t.name,
      score: t.averageScore,
      correctCount: t.totalCorrect,
      totalResponseTimeMs: t.totalResponseTimeMs,
      isTeam: true,
      memberCount: t.memberCount,
      color: t.color,
    }));
  }

  const sorted = [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.totalResponseTimeMs - b.totalResponseTimeMs;
  });

  return sorted.map((p, idx) => ({
    rank: idx + 1,
    id: p.id,
    name: p.displayName,
    score: p.score,
    correctCount: p.correctCount,
    totalResponseTimeMs: p.totalResponseTimeMs,
    isTeam: false,
    accusationCorrect: p.accusationCorrect,
    isStruckOut: p.isStruckOut,
  }));
}

/**
 * Pure re-grade timeline function used when a teacher edits a question's correct answer live.
 * Replays every participant's answers in question order, recomputes mistakes, strike-out status,
 * speed bonus, unlocked clues, accusation eligibility/bonus, team averages, and leaderboard ranks.
 */
export function regradeSessionTimeline(params: {
  questions: QuestionData[];
  players: PlayerState[];
  cluesPool: ClueItem[];
  culpritId: string;
  getPlayerCulpritId?: (p: PlayerState) => string;
  getPlayerCluesPool?: (p: PlayerState) => ClueItem[];
  maxMistakes: number;
  defaultTimeSec: number;
  calculationExtraSec: number;
  mode: 'INDIVIDUAL' | 'TEAM';
  teamDefs: Array<{ id: string; name: string; color: string }>;
}): { players: PlayerState[]; teams: TeamState[]; leaderboard: LeaderboardEntry[] } {
  const {
    questions,
    cluesPool,
    culpritId,
    getPlayerCulpritId,
    getPlayerCluesPool,
    maxMistakes,
    defaultTimeSec,
    calculationExtraSec,
    mode,
    teamDefs,
  } = params;

  const qIndexMap = new Map<string, number>();
  questions.forEach((q, idx) => qIndexMap.set(q.id, idx));

  const updatedPlayers: PlayerState[] = params.players.map((p) => {
    const playerCulpritId = getPlayerCulpritId ? getPlayerCulpritId(p) : (p.culpritId || culpritId);
    const playerCluesPool = getPlayerCluesPool ? getPlayerCluesPool(p) : cluesPool;
    const answerByQId = new Map<string, AnswerRecord>();
    for (const a of p.answers) {
      answerByQId.set(a.questionId, a);
    }

    let score = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let totalResponseTimeMs = 0;
    let isStruckOut = false;
    const clueIds: string[] = [];
    const newAnswers: AnswerRecord[] = [];

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const existing = answerByQId.get(q.id);
      if (!existing) continue;

      const isCorrect = gradeAnswer(q, existing.submittedAnswer);
      const baseLimitSec =
        q.timeLimitSec && q.timeLimitSec > 0
          ? q.timeLimitSec
          : defaultTimeSec + (q.isCalculation ? calculationExtraSec : 0);
      const effectiveLimitMs = (baseLimitSec + (p.needsExtraTime ? p.extraTimeSec || 15 : 0)) * 1000;

      const { pointsEarned, speedBonus } = calculateQuestionPoints(
        isCorrect,
        existing.responseTimeMs,
        effectiveLimitMs,
        isStruckOut,
      );

      let clueIdUnlocked: string | null = null;
      if (isCorrect) {
        correctCount += 1;
        score += pointsEarned;
        if (playerCluesPool.length > 0) {
          const nextClue = playerCluesPool[correctCount - 1];
          if (nextClue && !clueIds.includes(nextClue.id)) {
            clueIds.push(nextClue.id);
            clueIdUnlocked = nextClue.id;
          }
        }
      } else {
        wrongCount += 1;
        if (wrongCount >= maxMistakes) {
          isStruckOut = true;
        }
      }

      totalResponseTimeMs += existing.responseTimeMs;

      newAnswers.push({
        ...existing,
        isCorrect,
        pointsEarned,
        speedBonus,
        clueIdUnlocked,
      });
    }

    // Recompute accusation bonus if already accused
    let accusationCorrect = p.accusationCorrect;
    let accusationBonus = 0;
    if (p.accusationSuspectId) {
      const eligible = isEligibleToAccuse(correctCount, questions.length);
      if (eligible) {
        const culpritOk = p.accusationSuspectId === playerCulpritId;
        const evOk = p.accusationEvidenceId ? p.accusationEvidenceId === `ev_${playerCulpritId}` : true;
        accusationCorrect = culpritOk && evOk;
        if (accusationCorrect && !isStruckOut) {
          accusationBonus = 200;
          score += accusationBonus;
        }
      } else {
        accusationCorrect = null;
      }
    }

    if (p.tabPenaltyPoints && p.tabPenaltyPoints > 0) {
      score = Math.max(0, score - p.tabPenaltyPoints);
    }

    const lastAns = newAnswers.length > 0 ? newAnswers[newAnswers.length - 1] : undefined;

    return {
      ...p,
      score,
      correctCount,
      wrongCount,
      totalResponseTimeMs,
      isStruckOut,
      clueIds,
      accusationCorrect,
      accusationBonus,
      lastAnswerCorrect: lastAns ? lastAns.isCorrect : null,
      answers: newAnswers,
    };
  });

  // Sort & assign individual ranks
  const sortedIndiv = [...updatedPlayers].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.totalResponseTimeMs - b.totalResponseTimeMs;
  });
  const rankMap = new Map<string, number>();
  sortedIndiv.forEach((p, idx) => rankMap.set(p.id, idx + 1));

  const rankedPlayers = updatedPlayers.map((p) => ({
    ...p,
    rank: rankMap.get(p.id) ?? 1,
  }));

  const teams = buildTeamsFromPlayers(rankedPlayers, teamDefs);
  const leaderboard = buildLeaderboard(rankedPlayers, mode, teams);

  return { players: rankedPlayers, teams, leaderboard };
}

/**
 * Shuffle options deterministically per (playerId, questionId) so each student sees
 * a different order, while reconnecting keeps the same order for that student.
 */
export function shuffleOptionsForPlayer<T extends { id: string }>(
  options: T[],
  playerId: string,
  questionId: string,
): T[] {
  const arr = [...options];
  const seed = `${playerId}::${questionId}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    const j = hash % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

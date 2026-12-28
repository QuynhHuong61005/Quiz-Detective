import { describe, it, expect } from 'vitest';
import {
  gradeAnswer,
  calculateQuestionPoints,
  generateMagnifierHint,
  normalizeShortAnswer,
  regradeSessionTimeline,
  buildTeamsFromPlayers,
  buildExplorationLeaderboard,
} from '../../../shared/grading';
import type { PlayerState, QuestionData } from '../../../shared/types';
import { SEED_CASES } from '../../../prisma/seedData/cases';
import { generateCaseClues } from '../../../shared/detectiveEngine';

describe('Grading & Normalization', () => {
  it('normalizes Vietnamese diacritics and đ/Đ correctly', () => {
    expect(normalizeShortAnswer('  Điện Biên Phủ! ', true)).toBe('dien bien phu');
    expect(normalizeShortAnswer('Hà Nội', true)).toBe('ha noi');
    expect(normalizeShortAnswer('Hà Nội', false)).toBe('hà nội');
  });

  it('grades all 5 question types all-or-nothing', () => {
    const sc: QuestionData = {
      id: 'q1',
      type: 'SINGLE_CHOICE',
      prompt: '1+1=?',
      options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }],
      correctAnswer: 'b',
    };
    expect(gradeAnswer(sc, 'b')).toBe(true);
    expect(gradeAnswer(sc, 'a')).toBe(false);

    const mc: QuestionData = {
      id: 'q2',
      type: 'MULTI_CHOICE',
      prompt: 'Primes',
      options: [{ id: 'a', text: '2' }, { id: 'b', text: '4' }, { id: 'c', text: '5' }],
      correctAnswer: ['a', 'c'],
    };
    expect(gradeAnswer(mc, ['c', 'a'])).toBe(true);
    expect(gradeAnswer(mc, ['a'])).toBe(false); // all-or-nothing
    expect(gradeAnswer(mc, ['a', 'b', 'c'])).toBe(false);

    const tf: QuestionData = {
      id: 'q3',
      type: 'TRUE_FALSE',
      prompt: 'Sky is blue',
      options: [{ id: 'true', text: 'Đúng' }, { id: 'false', text: 'Sai' }],
      correctAnswer: 'true',
    };
    expect(gradeAnswer(tf, 'true')).toBe(true);
    expect(gradeAnswer(tf, 'false')).toBe(false);

    const sa: QuestionData = {
      id: 'q4',
      type: 'SHORT_ANSWER',
      prompt: 'Capital?',
      options: [],
      correctAnswer: ['Hà Nội', 'Hanoi'],
      ignoreDiacritics: true,
    };
    expect(gradeAnswer(sa, 'ha noi')).toBe(true);
    expect(gradeAnswer(sa, 'hanoi')).toBe(true);
    expect(gradeAnswer(sa, 'da nang')).toBe(false);

    const ord: QuestionData = {
      id: 'q5',
      type: 'ORDERING',
      prompt: 'Order',
      options: [{ id: '1', text: 'First' }, { id: '2', text: 'Second' }, { id: '3', text: 'Third' }],
      correctAnswer: ['1', '2', '3'],
    };
    expect(gradeAnswer(ord, ['1', '2', '3'])).toBe(true);
    expect(gradeAnswer(ord, ['1', '3', '2'])).toBe(false);
  });

  it('computes base + speed bonus and honors strike-out rule', () => {
    const fast = calculateQuestionPoints(true, 0, 30000, false);
    expect(fast.pointsEarned).toBe(150);
    expect(fast.speedBonus).toBe(50);

    const mid = calculateQuestionPoints(true, 15000, 30000, false);
    expect(mid.pointsEarned).toBe(125);

    const struckOut = calculateQuestionPoints(true, 1000, 30000, true);
    expect(struckOut.pointsEarned).toBe(0);
    expect(struckOut.speedBonus).toBe(0);
  });

  it('generates adaptive magnifier hints for each type', () => {
    const sc: QuestionData = {
      id: 's1',
      type: 'SINGLE_CHOICE',
      prompt: '?',
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
        { id: 'c', text: 'C' },
        { id: 'd', text: 'D' },
      ],
      correctAnswer: 'b',
    };
    const hSc = generateMagnifierHint(sc);
    expect(hSc.applicable).toBe(true);
    expect(hSc.hiddenOptionIds).toHaveLength(2);
    expect(hSc.hiddenOptionIds).not.toContain('b');

    const tf: QuestionData = {
      id: 't1',
      type: 'TRUE_FALSE',
      prompt: '?',
      options: [{ id: 'true', text: 'Đúng' }, { id: 'false', text: 'Sai' }],
      correctAnswer: 'true',
    };
    expect(generateMagnifierHint(tf).applicable).toBe(false);

    const sa: QuestionData = {
      id: 'sa1',
      type: 'SHORT_ANSWER',
      prompt: '?',
      options: [],
      correctAnswer: ['Hanoi'],
    };
    expect(generateMagnifierHint(sa).shortAnswerHint).toContain('H');

    const ord: QuestionData = {
      id: 'o1',
      type: 'ORDERING',
      prompt: '?',
      options: [{ id: 'x', text: 'Bước 1' }, { id: 'y', text: 'Bước 2' }],
      correctAnswer: ['x', 'y'],
    };
    expect(generateMagnifierHint(ord).pinnedOrderItem?.optionId).toBe('x');
  });

  it('regrades entire session timeline cleanly when teacher fixes a question', () => {
    const questions: QuestionData[] = [
      {
        id: 'q1',
        type: 'SINGLE_CHOICE',
        prompt: 'Q1',
        options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
        correctAnswer: 'a', // originally wrong key
      },
      {
        id: 'q2',
        type: 'SINGLE_CHOICE',
        prompt: 'Q2',
        options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
        correctAnswer: 'a',
      },
      {
        id: 'q3',
        type: 'SINGLE_CHOICE',
        prompt: 'Q3',
        options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
        correctAnswer: 'a',
      },
      {
        id: 'q4',
        type: 'SINGLE_CHOICE',
        prompt: 'Q4',
        options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }],
        correctAnswer: 'a',
      },
    ];

    const caseData = { id: 'c1', ...SEED_CASES[0] };
    const cluesPool = generateCaseClues(caseData, 'villa_1', 4);

    const makePlayer = (id: string, name: string, q1Ans: string, teamId: string): PlayerState => ({
      id,
      participantToken: id,
      displayName: name,
      avatarId: 'classic',
      teamId,
      connected: true,
      approved: true,
      needsExtraTime: false,
      extraTimeSec: 15,
      score: 0,
      correctCount: 0,
      wrongCount: 0,
      totalResponseTimeMs: 0,
      isStruckOut: false,
      magnifierUsed: false,
      tabSwitchCount: 0,
      accusationSuspectId: 'villa_1',
      accusationCorrect: null,
      accusationBonus: 0,
      posX: 600,
      posY: 540,
      keysHeld: 0,
      solvedQuestionIds: [],
      lockedQuestionUntil: {},
      collectedKeySpotIds: [],
      clueIds: [],
      hasAnsweredCurrent: true,
      answers: [
        { questionId: 'q1', submittedAnswer: q1Ans, isCorrect: q1Ans === 'a', responseTimeMs: 5000, pointsEarned: 0, speedBonus: 0, answeredAt: '' },
        { questionId: 'q2', submittedAnswer: 'b', isCorrect: false, responseTimeMs: 5000, pointsEarned: 0, speedBonus: 0, answeredAt: '' },
        { questionId: 'q3', submittedAnswer: 'b', isCorrect: false, responseTimeMs: 5000, pointsEarned: 0, speedBonus: 0, answeredAt: '' },
        { questionId: 'q4', submittedAnswer: 'a', isCorrect: true, responseTimeMs: 5000, pointsEarned: 0, speedBonus: 0, answeredAt: '' },
      ],
    });

    // Teacher fixes Q1 correctAnswer from 'a' -> 'b'
    const fixedQuestions = [...questions];
    fixedQuestions[0] = { ...questions[0], correctAnswer: 'b' };

    const pAn = makePlayer('p1', 'An', 'b', 't1'); // now gets Q1 right -> 2 wrong total (NOT struck out!), eligible to accuse -> +200 bonus!
    const pBinh = makePlayer('p2', 'Binh', 'a', 't2'); // now gets Q1 wrong -> 3 wrong before Q4 (struck out!) -> Q4 points = 0, no +200 bonus!

    const res = regradeSessionTimeline({
      questions: fixedQuestions,
      players: [pAn, pBinh],
      cluesPool,
      culpritId: 'villa_1',
      maxMistakes: 3,
      defaultTimeSec: 30,
      calculationExtraSec: 0,
      mode: 'INDIVIDUAL',
      teamDefs: [
        { id: 't1', name: 'Đội 1', color: '#000' },
        { id: 't2', name: 'Đội 2', color: '#111' },
      ],
    });

    const newAn = res.players.find((p) => p.id === 'p1')!;
    const newBinh = res.players.find((p) => p.id === 'p2')!;

    expect(newAn.correctCount).toBe(2);
    expect(newAn.isStruckOut).toBe(false);
    expect(newAn.accusationCorrect).toBe(true);
    expect(newAn.accusationBonus).toBe(200);
    expect(newAn.clueIds).toHaveLength(2);
    expect(newAn.rank).toBe(1);

    expect(newBinh.correctCount).toBe(1);
    expect(newBinh.wrongCount).toBe(3);
    expect(newBinh.isStruckOut).toBe(true);
    expect(newBinh.score).toBe(0); // Q4 happened after 3 mistakes
    expect(newBinh.clueIds).toHaveLength(1); // still unlocked clue!
    expect(newBinh.rank).toBe(2);
  });

  it('computes team average scores and shares team clues fairly', () => {
    const base: PlayerState = {
      id: 'p',
      participantToken: 'p',
      displayName: 'P',
      avatarId: 'classic',
      connected: true,
      approved: true,
      needsExtraTime: false,
      extraTimeSec: 15,
      score: 0,
      correctCount: 0,
      wrongCount: 0,
      totalResponseTimeMs: 1000,
      isStruckOut: false,
      magnifierUsed: false,
      tabSwitchCount: 0,
      accusationBonus: 0,
      posX: 600,
      posY: 540,
      keysHeld: 0,
      solvedQuestionIds: [],
      lockedQuestionUntil: {},
      collectedKeySpotIds: [],
      clueIds: [],
      hasAnsweredCurrent: false,
      answers: [],
    };
    const players: PlayerState[] = [
      { ...base, id: '1', teamId: 't1', score: 300, clueIds: ['c1'] },
      { ...base, id: '2', teamId: 't1', score: 100, clueIds: ['c2'] }, // avg 200
      { ...base, id: '3', teamId: 't2', score: 250, clueIds: ['c3'] }, // avg 250
    ];
    const teams = buildTeamsFromPlayers(players, [
      { id: 't1', name: 'Đội 1', color: '#000' },
      { id: 't2', name: 'Đội 2', color: '#111' },
    ]);
    expect(teams[0].id).toBe('t2');
    expect(teams[0].averageScore).toBe(250);
    expect(teams[1].averageScore).toBe(200);
    expect(teams[1].clueIds).toEqual(['c1', 'c2']);
  });

  it('ranks race-to-finish winners FIRST by fastest solve time, wrong accusers AFTER', () => {
    const base: PlayerState = {
      id: 'p',
      participantToken: 'p',
      displayName: 'P',
      avatarId: 'classic',
      connected: true,
      approved: true,
      needsExtraTime: false,
      extraTimeSec: 15,
      score: 0,
      correctCount: 0,
      wrongCount: 0,
      totalResponseTimeMs: 1000,
      isStruckOut: false,
      magnifierUsed: false,
      tabSwitchCount: 0,
      accusationBonus: 0,
      posX: 600,
      posY: 540,
      keysHeld: 0,
      solvedQuestionIds: [],
      lockedQuestionUntil: {},
      collectedKeySpotIds: [],
      clueIds: [],
      hasAnsweredCurrent: false,
      answers: [],
    };
    const pFastWinner = { ...base, id: '1', displayName: 'Nhanh', score: 600, accusationCorrect: true, finishedAtMs: 1000 };
    const pSlowWinner = { ...base, id: '2', displayName: 'Cham', score: 900, accusationCorrect: true, finishedAtMs: 5000 };
    const pWrongAccuse = { ...base, id: '3', displayName: 'Sai', score: 1500, accusationCorrect: false, finishedAtMs: 500 };

    const lb = buildExplorationLeaderboard([pWrongAccuse, pSlowWinner, pFastWinner], 'INDIVIDUAL', []);
    expect(lb.map((e) => e.name)).toEqual(['Nhanh', 'Cham', 'Sai']);
  });
});

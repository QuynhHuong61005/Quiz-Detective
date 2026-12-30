import { describe, it, expect, afterEach } from 'vitest';
import { SEED_CASES } from '../../../prisma/seedData/cases';
import { buildMapWallRects, PLAYER_RADIUS } from '../../../shared/mapCollision';
import type { DetectiveCaseData, PlayerState, QuestionData } from '../../../shared/types';
import {
  buildCaseScenariosByCulprit,
  buildDeterministicPermutation,
  buildNonOverlappingHotspots,
  pickDeterministicCulpritId,
} from '../services/roomHelpers';
import { DbWriteQueue } from '../services/dbWriteQueue';
import { RoomManager, type ActiveRoom } from '../services/roomManager';

const cases: DetectiveCaseData[] = SEED_CASES.map((c) => ({ id: c.slug, ...c }));

function makeQuestions(count: number): QuestionData[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `q_${i + 1}`,
    type: 'SINGLE_CHOICE',
    prompt: `Câu hỏi trắc nghiệm số ${i + 1}?`,
    options: [
      { id: 'a', text: 'Đáp án A' },
      { id: 'b', text: 'Đáp án B' },
      { id: 'c', text: 'Đáp án C' },
      { id: 'd', text: 'Đáp án D' },
    ],
    correctAnswer: 'a',
    explanation: `Lời giải bí mật của câu ${i + 1}`,
    timeLimitSec: 30,
    orderIndex: i,
  }));
}

function makeMockRoom(
  manager: RoomManager,
  caseData: DetectiveCaseData,
  questionCount: number,
  playerCount: number,
  mode: 'INDIVIDUAL' | 'TEAM' = 'INDIVIDUAL',
): { room: ActiveRoom; tokens: string[] } {
  const questions = makeQuestions(questionCount);
  const hotspotAssignments = buildNonOverlappingHotspots(caseData, questions);
  const culpritScenarios = buildCaseScenariosByCulprit(caseData, questions.length);
  const defaultCulprit = caseData.suspects[0].id;
  const defaultScenario = culpritScenarios.get(defaultCulprit)!;
  const teamDefs =
    mode === 'TEAM'
      ? [
          { id: 'team_1', name: 'Đội 1', color: '#E11D48' },
          { id: 'team_2', name: 'Đội 2', color: '#2563EB' },
        ]
      : [];

  const room: ActiveRoom = {
    roomCode: 'TST50Q',
    sessionId: 'sess_test_50',
    hostToken: 'host_tok',
    hostTeacherId: null,
    hostSocketId: 'sock_host',
    quizId: 'quiz_40',
    quizTitle: 'Đề 40 câu trắc nghiệm',
    isQuickHost: true,
    phase: 'EXPLORING',
    paused: false,
    pauseRemainingMs: null,
    pausedAt: null,
    settings: {
      gameFormat: 'EXPLORATION',
      defaultTimeSec: 30,
      explorationTimeSec: 600,
      calculationExtraSec: 15,
      mode,
      teamCount: Math.max(2, teamDefs.length),
      teamNames: teamDefs.map((t) => t.name),
      maxMistakes: 3,
      allowLateJoin: true,
      locked: false,
      requireApproval: false,
      shuffleOptions: true,
    },
    teamDefs,
    caseData,
    culpritId: defaultCulprit,
    culpritScenarios,
    suspectStatements: defaultScenario.suspectStatements,
    evidenceOptions: defaultScenario.evidenceOptions,
    cluesPool: defaultScenario.cluesPool,
    questions,
    questionById: new Map(questions.map((q) => [q.id, q])),
    hotspotAssignments,
    introStartedAt: Date.now() - 5000,
    explorationEndsAt: Date.now() + 600_000,
    currentQuestionIndex: -1,
    questionStartedAt: null,
    questionEndsAt: null,
    players: new Map(),
    playerSockets: new Map(),
    playerMagnifierHints: new Map(),
    hotspotOpenedAt: new Map(),
    dirtyPeerTokens: new Set(),
    peersTickHandle: null,
    broadcastTimerHandle: null,
    errorReports: [],
    tabAlerts: [],
    joinUrl: 'http://localhost:5173/play/TST50Q',
    qrDataUrl: '',
    timerHandle: null,
    lastRegradedMessage: null,
    createdAt: Date.now(),
  };

  const tokens: string[] = [];
  for (let i = 0; i < playerCount; i++) {
    const token = `tok_${i + 1}`;
    const pid = `player_${i + 1}`;
    const teamId = mode === 'TEAM' ? teamDefs[i % teamDefs.length].id : null;
    const culpritSeed = mode === 'TEAM' && teamId ? `team:${teamId}` : `player:${pid}`;
    const culpritId = pickDeterministicCulpritId(caseData, room.roomCode, culpritSeed);
    const p: PlayerState = {
      id: pid,
      participantToken: token,
      displayName: `Học sinh ${i + 1}`,
      avatarId: 'classic',
      detectiveCode: null,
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
      tabPenaltyPoints: 0,
      culpritId,
      accusationSuspectId: null,
      accusationEvidenceId: null,
      accusationCorrect: null,
      accusationEvidenceCorrect: null,
      accusationBonus: 0,
      finishedAtMs: null,
      waitingAfterFinish: false,
      posX: caseData.spawnPoint?.x ?? 600,
      posY: caseData.spawnPoint?.y ?? 540,
      keysHeld: 0,
      solvedQuestionIds: [],
      lockedQuestionUntil: {},
      collectedKeySpotIds: [],
      keyedSpotIds: [],
      clueIds: [],
      lastAnswerCorrect: null,
      hasAnsweredCurrent: false,
      rank: i + 1,
      answers: [],
    };
    room.players.set(token, p);
    room.playerSockets.set(token, `sock_${i + 1}`);
    tokens.push(token);
  }

  (manager as any).rooms.set(room.roomCode, room);
  return { room, tokens };
}

describe('40 non-overlapping hotspots across all cases', () => {
  it.each(cases.map((c) => [c.slug, c] as const))(
    '%s: places 40 distinct, well-spaced hotspots inside rooms without hitting walls',
    (_slug, c) => {
      const qs = makeQuestions(40);
      const assignments = buildNonOverlappingHotspots(c, qs);
      expect(assignments).toHaveLength(40);

      const ids = new Set(assignments.map((a) => a.hotspot.id));
      expect(ids.size).toBe(40);

      // Generated hotspots (index >= baseHotspots.length) must stay well separated from all others
      const baseLen = c.hotspots?.length ?? 0;
      const walls = buildMapWallRects(c);
      for (let i = baseLen; i < assignments.length; i++) {
        const h = assignments[i].hotspot;
        for (const w of walls) {
          const hits =
            h.x + PLAYER_RADIUS > w.x1 &&
            h.x - PLAYER_RADIUS < w.x2 &&
            h.y + PLAYER_RADIUS > w.y1 &&
            h.y - PLAYER_RADIUS < w.y2;
          expect(hits).toBe(false);
        }
        let minDist = Infinity;
        for (let j = 0; j < assignments.length; j++) {
          if (i === j) continue;
          const o = assignments[j].hotspot;
          minDist = Math.min(minDist, Math.hypot(h.x - o.x, h.y - o.y));
        }
        expect(minDist).toBeGreaterThanOrEqual(44);
      }
    },
  );
});

describe('Per-player mapping & personalized culprits', () => {
  it('assigns different deterministic hotspot->question permutations to different players', () => {
    const p1 = buildDeterministicPermutation('ROOM1', 'player:1', 40);
    const p1Again = buildDeterministicPermutation('ROOM1', 'player:1', 40);
    const p2 = buildDeterministicPermutation('ROOM1', 'player:2', 40);
    expect(p1).toEqual(p1Again);
    expect(p1).not.toEqual(p2);
    expect(new Set(p1).size).toBe(40);
  });

  it('distributes culprits across players in INDIVIDUAL mode and shares per team in TEAM mode', () => {
    const c = cases[0];
    const indivCulprits = new Set<string>();
    for (let i = 0; i < 50; i++) {
      indivCulprits.add(pickDeterministicCulpritId(c, 'ROOM50', `player:${i}`));
    }
    expect(indivCulprits.size).toBeGreaterThan(1);

    const mgr = new RoomManager();
    const { room } = makeMockRoom(mgr, c, 40, 10, 'TEAM');
    const team1Culprits = new Set(
      Array.from(room.players.values())
        .filter((p) => p.teamId === 'team_1')
        .map((p) => p.culpritId),
    );
    expect(team1Culprits.size).toBe(1);
  });
});

describe('Anti-cheat runtime rules', () => {
  let mgr: RoomManager;

  afterEach(() => {
    if (mgr) {
      const r = mgr.getRoom('TST50Q');
      if (r?.broadcastTimerHandle) clearTimeout(r.broadcastTimerHandle);
      if (r?.peersTickHandle) clearInterval(r.peersTickHandle);
    }
  });

  it('hides explanation on correct answer, hides peer identity & top5 for students, and keeps them for host', async () => {
    mgr = new RoomManager();
    const { room, tokens } = makeMockRoom(mgr, cases[0], 40, 5, 'INDIVIDUAL');
    const hsId = room.hotspotAssignments[0].hotspot.id;

    const opened = mgr.openHotspot(room.roomCode, tokens[0], hsId);
    expect(opened.ok).toBe(true);
    expect(opened.question?.expiresAtMs).toBeGreaterThan(Date.now());

    const ans = await mgr.answerHotspot(room.roomCode, tokens[0], hsId, 'a');
    expect(ans.ok).toBe(true);
    expect(ans.isCorrect).toBe(true);
    expect(ans.explanation).toBeUndefined();

    const playerSnap = mgr.buildPlayerSnapshot(room, tokens[0], { includeStatic: true })!;
    expect(playerSnap.top5).toEqual([]);
    expect(playerSnap.peers.length).toBe(4);
    for (const peer of playerSnap.peers) {
      expect(peer.displayName).toBe('');
      expect(peer.correctCount).toBeUndefined();
      expect(peer.finished).toBeUndefined();
    }

    const lightSnap = mgr.buildPlayerSnapshot(room, tokens[0], { includeStatic: false })!;
    expect(lightSnap.caseData).toBeUndefined();

    const hostSnap = mgr.buildHostSnapshot(room);
    expect(hostSnap.hotspots).toHaveLength(40);
    expect(hostSnap.personalizedCulprits).toBe(true);
    expect(hostSnap.peers[0].displayName).toBeTruthy();
  });

  it('enforces hard per-question timer without resetting on reopen and locks 60s without wrongCount', async () => {
    mgr = new RoomManager();
    const { room, tokens } = makeMockRoom(mgr, cases[0], 40, 2, 'INDIVIDUAL');
    const hsId = room.hotspotAssignments[0].hotspot.id;

    const first = mgr.openHotspot(room.roomCode, tokens[0], hsId);
    expect(first.ok).toBe(true);
    const firstExpires = first.question!.expiresAtMs!;

    // Reopening must not reset the timer
    const second = mgr.openHotspot(room.roomCode, tokens[0], hsId);
    expect(second.ok).toBe(true);
    expect(second.question!.expiresAtMs).toBe(firstExpires);

    // Simulate elapsed time past 30s + grace
    const slot = mgr.getPlayerHotspotSlot(room, room.players.get(tokens[0])!, hsId)!;
    room.hotspotOpenedAt.set(`${tokens[0]}:${slot.question.id}`, Date.now() - 35_000);

    const lateAns = await mgr.answerHotspot(room.roomCode, tokens[0], hsId, 'a');
    expect(lateAns.ok).toBe(false);
    expect(lateAns.timedOut).toBe(true);
    expect(lateAns.lockedUntilMs).toBeGreaterThan(Date.now());
    // Must NOT increment wrongCount
    expect(room.players.get(tokens[0])!.wrongCount).toBe(0);
  });

  it('warns on 1st tab switch and deducts 50 points (floored at 0) from 2nd onward', () => {
    mgr = new RoomManager();
    const { room, tokens } = makeMockRoom(mgr, cases[0], 40, 2, 'INDIVIDUAL');
    const player = room.players.get(tokens[0])!;
    player.score = 80;

    const first = mgr.recordTabSwitch(room.roomCode, tokens[0]);
    expect(first).toEqual({ count: 1, penaltyPoints: 0, score: 80 });

    const second = mgr.recordTabSwitch(room.roomCode, tokens[0]);
    expect(second).toEqual({ count: 2, penaltyPoints: 50, score: 30 });

    const third = mgr.recordTabSwitch(room.roomCode, tokens[0]);
    expect(third).toEqual({ count: 3, penaltyPoints: 50, score: 0 });
    expect(room.tabAlerts[0].penaltyPoints).toBe(50);
  });
});

describe('DbWriteQueue batch deduplication', () => {
  it('deduplicates repeated writes to the same answer & participant and flushes per session', async () => {
    const writtenAnswers: any[] = [];
    const writtenParticipants: any[] = [];
    const queue = new DbWriteQueue({
      flushMs: 60_000,
      answerWriter: async (item) => {
        writtenAnswers.push(item);
      },
      participantWriter: async (item) => {
        writtenParticipants.push(item);
      },
    });

    queue.enqueueAnswer({
      sessionId: 's1',
      participantId: 'p1',
      questionId: 'q1',
      submittedAnswer: 'b',
      isCorrect: false,
      responseTimeMs: 2000,
      pointsEarned: 0,
      speedBonus: 0,
      clueIdUnlocked: null,
      usedMagnifier: false,
    });
    queue.enqueueAnswer({
      sessionId: 's1',
      participantId: 'p1',
      questionId: 'q1',
      submittedAnswer: 'a',
      isCorrect: true,
      responseTimeMs: 1500,
      pointsEarned: 150,
      speedBonus: 50,
      clueIdUnlocked: 'c1',
      usedMagnifier: false,
    });
    queue.enqueueParticipant('s1', 'p1', { score: 150 });
    queue.enqueueParticipant('s1', 'p1', { tabSwitchCount: 1 });
    queue.enqueueParticipant('s2', 'p2', { score: 99 });

    expect(queue.getPendingCount()).toEqual({ answers: 1, participants: 2 });

    await queue.flush('s1');
    expect(writtenAnswers).toHaveLength(1);
    expect(writtenAnswers[0].isCorrect).toBe(true);
    expect(writtenParticipants).toHaveLength(1);
    expect(writtenParticipants[0].data).toEqual({ score: 150, tabSwitchCount: 1 });
    expect(queue.getPendingCount()).toEqual({ answers: 0, participants: 1 });

    queue.dispose();
  });
});

describe('50-player x 40-question load simulation', () => {
  it('handles 50 concurrent players moving and answering all 40 questions cleanly and fast', async () => {
    const mgr = new RoomManager();
    let fullBroadcasts = 0;
    let singlePlayerEmits = 0;
    mgr.setOnChange(() => {
      fullBroadcasts++;
    });
    mgr.setOnPlayerState(() => {
      singlePlayerEmits++;
    });

    const { room, tokens } = makeMockRoom(mgr, cases[0], 40, 50, 'INDIVIDUAL');

    const startMs = Date.now();

    // 50 players x 10 movements = 500 moves -> zero immediate broadcasts!
    for (let step = 0; step < 10; step++) {
      for (let i = 0; i < tokens.length; i++) {
        mgr.movePlayer(room.roomCode, tokens[i], 620 + step * 5, 540 + (i % 5) * 4);
      }
    }
    expect(room.dirtyPeerTokens.size).toBe(50);

    // 50 players answer all 40 questions = 2,000 answers
    for (let pIdx = 0; pIdx < tokens.length; pIdx++) {
      const tok = tokens[pIdx];
      for (let qIdx = 0; qIdx < 40; qIdx++) {
        const hsId = room.hotspotAssignments[qIdx].hotspot.id;
        const openRes = mgr.openHotspot(room.roomCode, tok, hsId);
        expect(openRes.ok).toBe(true);
        const ansRes = await mgr.answerHotspot(room.roomCode, tok, hsId, 'a');
        expect(ansRes.ok).toBe(true);
        expect(ansRes.isCorrect).toBe(true);
      }
    }

    const elapsedMs = Date.now() - startMs;

    // Clean up timers
    if (room.broadcastTimerHandle) clearTimeout(room.broadcastTimerHandle);
    if (room.peersTickHandle) clearInterval(room.peersTickHandle);

    // 2,000 answers triggered targeted single-player updates, NOT 2,000 full-room broadcasts!
    expect(singlePlayerEmits).toBe(2000);
    expect(fullBroadcasts).toBeLessThan(10);
    // Should run well under 2 seconds even on modest CPU
    expect(elapsedMs).toBeLessThan(2000);

    // Every player solved all 40 questions
    for (const tok of tokens) {
      const p = room.players.get(tok)!;
      expect(p.correctCount).toBe(40);
      expect(p.score).toBeGreaterThan(0);
    }
  });
});

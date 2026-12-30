import QRCode from 'qrcode';
import { prisma } from '../db';
import { hydrateCaseRow } from '../utils/caseHydrate';
import { resolveMapMovement } from '../../../shared/mapCollision';
import {
  buildAccusationEvidenceOptions,
  buildResolutionText,
  generateCaseClues,
  getSuspectStatementsForMatch,
  pickRandomCulprit,
  toPlayerCaseData,
} from '../../../shared/detectiveEngine';
import {
  buildCaseScenariosByCulprit,
  buildDeterministicPermutation,
  buildNonOverlappingHotspots,
  pickDeterministicCulpritId,
  type CulpritScenario,
} from './roomHelpers';
import { dbWriteQueue } from './dbWriteQueue';
import {
  buildExplorationLeaderboard,
  buildLeaderboard,
  buildTeamsFromPlayers,
  calculateQuestionPoints,
  formatCorrectAnswerText,
  formatSubmittedAnswerText,
  generateMagnifierHint,
  gradeAnswer,
  isEligibleToAccuse,
  isMagnifierApplicable,
  regradeSessionTimeline,
  shuffleOptionsForPlayer,
  TEAM_COLORS,
} from '../../../shared/grading';
import { sanitizeDisplayName } from '../../../shared/profanity';
import {
  evaluateGameBadges,
  generateDetectiveCode,
  generateRoomCode,
  getRankFromXp,
} from '../../../shared/ranks';
import {
  DETECTIVE_AVATARS,
  type AccusationEvidenceOption,
  type ClueItem,
  type DetectiveCaseData,
  type ExplorationHotspotState,
  type ExplorationPeerPos,
  type HostRoomSnapshot,
  type MagnifierHint,
  type MapHotspotDef,
  type MapKeySpotDef,
  type PlayerRoomSnapshot,
  type PlayerState,
  type PublicQuestionData,
  type QuestionData,
  type QuestionErrorReportItem,
  type RoomPhase,
  type RoomSettings,
  type Suspect,
  type TabSwitchAlert,
} from '../../../shared/types';

export interface ActiveRoom {
  roomCode: string;
  sessionId: string;
  hostToken: string;
  hostTeacherId: string | null;
  hostSocketId: string | null;
  quizId: string;
  quizTitle: string;
  isQuickHost: boolean;
  phase: RoomPhase;
  paused: boolean;
  pauseRemainingMs: number | null;
  pausedAt: number | null;
  settings: RoomSettings;
  teamDefs: Array<{ id: string; name: string; color: string }>;
  caseData: DetectiveCaseData;
  culpritId: string;
  culpritScenarios: Map<string, CulpritScenario>;
  suspectStatements: Record<string, string>;
  evidenceOptions: AccusationEvidenceOption[];
  cluesPool: ClueItem[];
  questions: QuestionData[];
  questionById: Map<string, QuestionData>;
  hotspotAssignments: Array<{ hotspot: MapHotspotDef; questionId: string; questionNumber: number }>;
  introStartedAt: number | null;
  explorationEndsAt: number | null;
  currentQuestionIndex: number;
  questionStartedAt: number | null;
  questionEndsAt: number | null;
  players: Map<string, PlayerState>;
  playerSockets: Map<string, string>;
  playerMagnifierHints: Map<string, MagnifierHint>;
  hotspotOpenedAt: Map<string, number>; // `${participantToken}:${questionId}` -> server time
  dirtyPeerTokens: Set<string>;
  peersTickHandle: ReturnType<typeof setInterval> | null;
  broadcastTimerHandle: ReturnType<typeof setTimeout> | null;
  errorReports: QuestionErrorReportItem[];
  tabAlerts: TabSwitchAlert[];
  joinUrl: string;
  qrDataUrl: string;
  timerHandle: ReturnType<typeof setTimeout> | null;
  lastRegradedMessage: string | null;
  createdAt: number;
}

const DEFAULT_TEAM_NAMES = ['Đội Sói Xám', 'Đội Cú Mèo', 'Đội Cáo Đỏ', 'Đội Đại Bàng', 'Đội Sư Tử', 'Đội Báo Đen', 'Đội Cá Heo', 'Đội Hổ Trắng'];
const LOCK_DURATION_MS = 60_000;
const PEERS_TICK_MS = 250;
const BROADCAST_THROTTLE_MS = 350;
const TAB_SWITCH_PENALTY_POINTS = 50;
const HOTSPOT_TIMER_GRACE_MS = 1500;

function pickSecretKeyedSpots(caseData: DetectiveCaseData): string[] {
  const spots = [...(caseData.keySpots || [])];
  if (spots.length <= 6) return spots.map((s) => s.id);
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  return spots.slice(0, Math.max(4, Math.ceil(spots.length / 2))).map((s) => s.id);
}

export function buildTeamDefs(count: number, customNames?: string[]): Array<{ id: string; name: string; color: string }> {
  const safeCount = Math.max(2, Math.min(8, count || 2));
  const defs: Array<{ id: string; name: string; color: string }> = [];
  for (let i = 0; i < safeCount; i++) {
    defs.push({
      id: `team_${i + 1}`,
      name: customNames?.[i]?.trim() || DEFAULT_TEAM_NAMES[i] || `Đội ${i + 1}`,
      color: TEAM_COLORS[i % TEAM_COLORS.length],
    });
  }
  return defs;
}

export function buildHotspotAssignments(
  caseData: DetectiveCaseData,
  questions: QuestionData[],
): Array<{ hotspot: MapHotspotDef; questionId: string; questionNumber: number }> {
  return buildNonOverlappingHotspots(caseData, questions);
}

export class RoomManager {
  private rooms = new Map<string, ActiveRoom>();
  private onChange?: (room: ActiveRoom, opts?: { includeStatic?: boolean; onlyHost?: boolean }) => void;
  private onPlayerState?: (room: ActiveRoom, participantToken: string, includeStatic?: boolean) => void;
  private onPeersChange?: (room: ActiveRoom) => void;
  private onPeersDelta?: (
    room: ActiveRoom,
    hostUpdated: ExplorationPeerPos[],
    studentUpdated: ExplorationPeerPos[],
  ) => void;

  setOnChange(cb: (room: ActiveRoom, opts?: { includeStatic?: boolean; onlyHost?: boolean }) => void) {
    this.onChange = cb;
  }

  setOnPlayerState(cb: (room: ActiveRoom, participantToken: string, includeStatic?: boolean) => void) {
    this.onPlayerState = cb;
  }

  setOnPeersChange(cb: (room: ActiveRoom) => void) {
    this.onPeersChange = cb;
  }

  setOnPeersDelta(
    cb: (room: ActiveRoom, hostUpdated: ExplorationPeerPos[], studentUpdated: ExplorationPeerPos[]) => void,
  ) {
    this.onPeersDelta = cb;
  }

  private emitChange(
    room: ActiveRoom,
    opts?: { immediate?: boolean; playerToken?: string; includeStatic?: boolean },
  ) {
    if (opts?.playerToken && this.onPlayerState) {
      this.onPlayerState(room, opts.playerToken, opts.includeStatic ?? false);
    }

    const immediate = opts?.immediate ?? room.phase !== 'EXPLORING';
    if (immediate) {
      if (room.broadcastTimerHandle) {
        clearTimeout(room.broadcastTimerHandle);
        room.broadcastTimerHandle = null;
      }
      if (this.onChange) {
        this.onChange(room, { includeStatic: opts?.includeStatic ?? true });
      }
      return;
    }

    // In EXPLORING mode with 50 players, coalesce rapid state updates into a single
    // host refresh every BROADCAST_THROTTLE_MS instead of broadcasting 51 full snapshots per answer.
    if (!room.broadcastTimerHandle) {
      room.broadcastTimerHandle = setTimeout(() => {
        room.broadcastTimerHandle = null;
        if (this.onChange) {
          this.onChange(room, {
            includeStatic: false,
            onlyHost: room.phase === 'EXPLORING' && room.settings.mode === 'INDIVIDUAL',
          });
        }
      }, BROADCAST_THROTTLE_MS);
    }
  }

  private emitPeers(room: ActiveRoom) {
    if (this.onPeersChange) this.onPeersChange(room);
  }

  private startPeersTick(room: ActiveRoom) {
    this.stopPeersTick(room);
    room.peersTickHandle = setInterval(() => {
      if (room.phase !== 'EXPLORING' || room.paused || room.dirtyPeerTokens.size === 0) return;
      const tokens = Array.from(room.dirtyPeerTokens);
      room.dirtyPeerTokens.clear();

      const hostUpdated: ExplorationPeerPos[] = [];
      const studentUpdated: ExplorationPeerPos[] = [];
      for (const token of tokens) {
        const p = room.players.get(token);
        if (!p || !p.approved) continue;
        hostUpdated.push(this.toPeerPos(p, false));
        studentUpdated.push(this.toPeerPos(p, true));
      }
      if (hostUpdated.length > 0) {
        if (this.onPeersDelta) {
          this.onPeersDelta(room, hostUpdated, studentUpdated);
        } else {
          this.emitPeers(room);
        }
      }
    }, PEERS_TICK_MS);
  }

  private stopPeersTick(room: ActiveRoom) {
    if (room.peersTickHandle) {
      clearInterval(room.peersTickHandle);
      room.peersTickHandle = null;
    }
    room.dirtyPeerTokens.clear();
  }

  private toPeerPos(p: PlayerState, maskedForStudent: boolean): ExplorationPeerPos {
    if (maskedForStudent) {
      return {
        id: p.id,
        displayName: '',
        avatarId: p.avatarId,
        x: p.posX,
        y: p.posY,
        teamId: p.teamId,
      };
    }
    return {
      id: p.id,
      displayName: p.displayName,
      avatarId: p.avatarId,
      x: p.posX,
      y: p.posY,
      teamId: p.teamId,
      finished: Boolean(p.waitingAfterFinish),
      accusationCorrect: p.accusationCorrect,
      correctCount: p.correctCount,
    };
  }

  private getPlayerMappingSeed(room: ActiveRoom, player: PlayerState): string {
    return room.settings.mode === 'TEAM' && player.teamId ? `team:${player.teamId}` : `player:${player.id}`;
  }

  getPlayerHotspotAssignments(
    room: ActiveRoom,
    player: PlayerState,
  ): Array<{ hotspot: MapHotspotDef; question: QuestionData; questionNumber: number }> {
    const slots = room.hotspotAssignments;
    if (slots.length === 0 || room.questions.length === 0) return [];
    const perm = buildDeterministicPermutation(
      room.roomCode,
      this.getPlayerMappingSeed(room, player),
      room.questions.length,
    );
    return slots.map((slot, idx) => {
      const q = room.questions[perm[idx % perm.length]];
      return {
        hotspot: slot.hotspot,
        question: q,
        questionNumber: idx + 1,
      };
    });
  }

  getPlayerHotspotSlot(
    room: ActiveRoom,
    player: PlayerState,
    hotspotId: string,
  ): { hotspot: MapHotspotDef; question: QuestionData; questionNumber: number } | null {
    const idx = room.hotspotAssignments.findIndex((a) => a.hotspot.id === hotspotId);
    if (idx < 0 || room.questions.length === 0) return null;
    const perm = buildDeterministicPermutation(
      room.roomCode,
      this.getPlayerMappingSeed(room, player),
      room.questions.length,
    );
    const q = room.questions[perm[idx % perm.length]];
    return {
      hotspot: room.hotspotAssignments[idx].hotspot,
      question: q,
      questionNumber: idx + 1,
    };
  }

  getPlayerScenario(room: ActiveRoom, player: PlayerState): CulpritScenario {
    const cid = player.culpritId || room.culpritId;
    return (
      room.culpritScenarios.get(cid) ||
      room.culpritScenarios.get(room.culpritId) || {
        culpritId: room.culpritId,
        suspectStatements: room.suspectStatements,
        evidenceOptions: room.evidenceOptions,
        cluesPool: room.cluesPool,
      }
    );
  }

  private getQuestionLimitSec(room: ActiveRoom, q: QuestionData, player?: PlayerState): number {
    const base =
      q.timeLimitSec && q.timeLimitSec > 0
        ? q.timeLimitSec
        : room.settings.defaultTimeSec + (q.isCalculation ? room.settings.calculationExtraSec : 0);
    return base + (player?.needsExtraTime ? player.extraTimeSec || 15 : 0);
  }

  getRoom(roomCode: string): ActiveRoom | undefined {
    return this.rooms.get(roomCode.trim().toUpperCase());
  }

  listRoomCount(): number {
    return this.rooms.size;
  }

  clearTimer(room: ActiveRoom) {
    if (room.timerHandle) {
      clearTimeout(room.timerHandle);
      room.timerHandle = null;
    }
  }

  private scheduleQuestionEnd(room: ActiveRoom) {
    this.clearTimer(room);
    if (room.phase !== 'QUESTION' || room.paused) return;

    const now = Date.now();
    let maxEnd = room.questionEndsAt ?? now + 30000;
    for (const p of room.players.values()) {
      if (p.approved && p.needsExtraTime && !p.hasAnsweredCurrent) {
        const pEnd = (room.questionEndsAt ?? now) + (p.extraTimeSec || 15) * 1000;
        if (pEnd > maxEnd) maxEnd = pEnd;
      }
    }
    const delay = Math.max(200, maxEnd - now);
    room.timerHandle = setTimeout(() => {
      this.revealCurrentQuestion(room.roomCode);
    }, delay);
  }

  private scheduleExplorationEnd(room: ActiveRoom) {
    this.clearTimer(room);
    if (room.phase !== 'EXPLORING' || room.paused || !room.explorationEndsAt) return;
    const delay = Math.max(300, room.explorationEndsAt - Date.now());
    room.timerHandle = setTimeout(() => {
      this.finishGame(room.roomCode);
    }, delay);
  }

  async createRoom(params: {
    quizId: string;
    caseId?: string;
    hostTeacherId?: string | null;
    isQuickHost?: boolean;
    settings?: Partial<RoomSettings>;
    baseUrl: string;
  }): Promise<{ room: ActiveRoom; hostToken: string }> {
    const quiz = await prisma.quizSet.findUnique({
      where: { id: params.quizId },
      include: { questions: { orderBy: { orderIndex: 'asc' } } },
    });
    if (!quiz || quiz.questions.length === 0) {
      throw new Error('Bộ câu hỏi không tồn tại hoặc chưa có câu hỏi nào.');
    }

    const caseRow = params.caseId
      ? await prisma.detectiveCase.findUnique({ where: { id: params.caseId } })
      : await prisma.detectiveCase.findFirst({ orderBy: { createdAt: 'asc' } });
    if (!caseRow) {
      throw new Error('Không tìm thấy cốt truyện vụ án.');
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
      source: q.source as any,
      aiReviewed: q.aiReviewed,
      orderIndex: q.orderIndex,
    }));

    let roomCode = generateRoomCode();
    for (let i = 0; i < 10; i++) {
      if (!this.rooms.has(roomCode)) {
        const exists = await prisma.gameSession.findUnique({ where: { roomCode } });
        if (!exists) break;
      }
      roomCode = generateRoomCode();
    }

    const culprit = pickRandomCulprit(caseData);
    const culpritScenarios = buildCaseScenariosByCulprit(caseData, questions.length);
    const defaultScenario = culpritScenarios.get(culprit.id);
    const suspectStatements = defaultScenario?.suspectStatements ?? getSuspectStatementsForMatch(caseData, culprit.id);
    const evidenceOptions = defaultScenario?.evidenceOptions ?? buildAccusationEvidenceOptions(caseData, culprit.id);
    const cluesPool = defaultScenario?.cluesPool ?? generateCaseClues(caseData, culprit.id, questions.length);
    const hotspotAssignments = buildHotspotAssignments(caseData, questions);
    const questionById = new Map<string, QuestionData>(questions.map((q) => [q.id, q]));

    const teamCount = Math.max(2, Math.min(8, params.settings?.teamCount ?? 2));
    const teamDefs = buildTeamDefs(teamCount, params.settings?.teamNames);
    const settings: RoomSettings = {
      gameFormat: params.settings?.gameFormat === 'CLASSIC' ? 'CLASSIC' : 'EXPLORATION',
      defaultTimeSec: Math.max(10, Math.min(180, params.settings?.defaultTimeSec ?? 30)),
      explorationTimeSec: Math.max(120, Math.min(3600, params.settings?.explorationTimeSec ?? 600)),
      calculationExtraSec: Math.max(0, Math.min(120, params.settings?.calculationExtraSec ?? 15)),
      mode: params.settings?.mode === 'TEAM' ? 'TEAM' : 'INDIVIDUAL',
      teamCount,
      teamNames: teamDefs.map((t) => t.name),
      maxMistakes: Math.max(1, Math.min(10, params.settings?.maxMistakes ?? 3)),
      allowLateJoin: params.settings?.allowLateJoin ?? true,
      locked: false,
      requireApproval: params.settings?.requireApproval ?? false,
      shuffleOptions: params.settings?.shuffleOptions ?? true,
    };

    const session = await prisma.gameSession.create({
      data: {
        roomCode,
        quizSetId: quiz.id,
        caseId: caseRow.id,
        hostTeacherId: params.hostTeacherId ?? null,
        isQuickHost: Boolean(params.isQuickHost),
        mode: settings.mode,
        settings: settings as any,
        culpritId: culprit.id,
        cluesPool: cluesPool as any,
        status: 'LOBBY',
      },
    });

    const hostToken = `host_${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
    const joinUrl = `${params.baseUrl.replace(/\/$/, '')}/play/${roomCode}`;
    const qrDataUrl = await QRCode.toDataURL(joinUrl, {
      margin: 2,
      width: 280,
      color: { dark: '#1B2A4A', light: '#FFFDF8' },
    });

    const room: ActiveRoom = {
      roomCode,
      sessionId: session.id,
      hostToken,
      hostTeacherId: params.hostTeacherId ?? null,
      hostSocketId: null,
      quizId: quiz.id,
      quizTitle: quiz.title,
      isQuickHost: Boolean(params.isQuickHost),
      phase: 'LOBBY',
      paused: false,
      pauseRemainingMs: null,
      pausedAt: null,
      settings,
      teamDefs,
      caseData,
      culpritId: culprit.id,
      culpritScenarios,
      suspectStatements,
      evidenceOptions,
      cluesPool,
      questions,
      questionById,
      hotspotAssignments,
      introStartedAt: null,
      explorationEndsAt: null,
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
      joinUrl,
      qrDataUrl,
      timerHandle: null,
      lastRegradedMessage: null,
      createdAt: Date.now(),
    };

    this.rooms.set(roomCode, room);
    return { room, hostToken };
  }

  async joinPlayer(params: {
    roomCode: string;
    displayName: string;
    avatarId?: string;
    participantToken?: string;
    teamId?: string | null;
    detectiveCode?: string | null;
    socketId: string;
  }): Promise<{ room: ActiveRoom; player: PlayerState; reconnected: boolean }> {
    const room = this.getRoom(params.roomCode);
    if (!room) throw new Error('Không tìm thấy phòng chơi với mã này.');

    if (params.participantToken && room.players.has(params.participantToken)) {
      const existing = room.players.get(params.participantToken)!;
      existing.connected = true;
      room.playerSockets.set(existing.participantToken, params.socketId);
      this.emitChange(room);
      return { room, player: existing, reconnected: true };
    }

    if (room.settings.locked) {
      throw new Error('Phòng chơi đã bị khóa. Vui lòng liên hệ giáo viên.');
    }
    if (room.phase !== 'LOBBY' && !room.settings.allowLateJoin) {
      throw new Error('Ván chơi đã bắt đầu và giáo viên đang tạm tắt vào trễ.');
    }

    const { cleanName, flagged, error } = sanitizeDisplayName(params.displayName);
    if (error || !cleanName) {
      throw new Error(error || 'Tên hiển thị không hợp lệ.');
    }

    for (const p of room.players.values()) {
      if (!p.connected && p.displayName.toLowerCase() === cleanName.toLowerCase()) {
        p.connected = true;
        room.playerSockets.set(p.participantToken, params.socketId);
        this.emitChange(room);
        return { room, player: p, reconnected: true };
      }
    }

    let finalName = cleanName;
    const taken = new Set(Array.from(room.players.values()).map((p) => p.displayName.toLowerCase()));
    if (taken.has(finalName.toLowerCase())) {
      let suffix = 2;
      while (taken.has(`${cleanName} (${suffix})`.toLowerCase())) suffix++;
      finalName = `${cleanName} (${suffix})`;
    }

    let assignedTeamId: string | null = null;
    let assignedTeamName: string | null = null;
    if (room.settings.mode === 'TEAM') {
      if (params.teamId && room.teamDefs.some((t) => t.id === params.teamId)) {
        assignedTeamId = params.teamId;
      } else {
        const counts = new Map<string, number>();
        room.teamDefs.forEach((t) => counts.set(t.id, 0));
        for (const p of room.players.values()) {
          if (p.teamId && counts.has(p.teamId)) counts.set(p.teamId, counts.get(p.teamId)! + 1);
        }
        let minId = room.teamDefs[0].id;
        let minVal = Infinity;
        for (const [tid, c] of counts.entries()) {
          if (c < minVal) {
            minVal = c;
            minId = tid;
          }
        }
        assignedTeamId = minId;
      }
      assignedTeamName = room.teamDefs.find((t) => t.id === assignedTeamId)?.name ?? null;
    }

    let detectiveProfileId: string | null = null;
    let resolvedCode: string | null = null;
    if (params.detectiveCode) {
      const candidate = params.detectiveCode.trim().toUpperCase();
      const prof = await prisma.detectiveProfile.findUnique({ where: { code: candidate } });
      if (prof) {
        detectiveProfileId = prof.id;
        resolvedCode = prof.code;
      }
    }
    if (!resolvedCode) {
      const newCode = generateDetectiveCode();
      try {
        const prof = await prisma.detectiveProfile.create({
          data: { code: newCode, displayName: finalName },
        });
        detectiveProfileId = prof.id;
        resolvedCode = prof.code;
      } catch {
        resolvedCode = null;
      }
    }

    const validAvatar = DETECTIVE_AVATARS.some((a) => a.id === params.avatarId)
      ? params.avatarId!
      : DETECTIVE_AVATARS[room.players.size % DETECTIVE_AVATARS.length].id;

    const spawn = room.caseData.spawnPoint || { x: 600, y: 540 };
    const jitterX = Math.round((Math.random() - 0.5) * 90);
    const jitterY = Math.round((Math.random() - 0.5) * 70);

    const participantToken = `p_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
    const dbPart = await prisma.sessionParticipant.create({
      data: {
        sessionId: room.sessionId,
        participantToken,
        displayName: flagged ? 'Thám tử ẩn danh' : finalName,
        teamId: assignedTeamId,
        teamName: assignedTeamName,
        detectiveProfileId,
      },
    });

    const culpritSeed =
      room.settings.mode === 'TEAM' && assignedTeamId ? `team:${assignedTeamId}` : `player:${dbPart.id}`;
    const assignedCulpritId =
      pickDeterministicCulpritId(room.caseData, room.roomCode, culpritSeed) || room.culpritId;

    const player: PlayerState = {
      id: dbPart.id,
      participantToken,
      displayName: flagged ? 'Thám tử ẩn danh' : finalName,
      avatarId: validAvatar,
      detectiveCode: resolvedCode,
      teamId: assignedTeamId,
      connected: true,
      approved: flagged ? false : !room.settings.requireApproval,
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
      culpritId: assignedCulpritId,
      accusationSuspectId: null,
      accusationEvidenceId: null,
      accusationCorrect: null,
      accusationEvidenceCorrect: null,
      accusationBonus: 0,
      finishedAtMs: null,
      waitingAfterFinish: false,
      posX: Math.max(60, Math.min((room.caseData.mapWidth || 1200) - 60, spawn.x + jitterX)),
      posY: Math.max(60, Math.min((room.caseData.mapHeight || 800) - 60, spawn.y + jitterY)),
      keysHeld: 0,
      solvedQuestionIds: [],
      lockedQuestionUntil: {},
      collectedKeySpotIds: [],
      keyedSpotIds: pickSecretKeyedSpots(room.caseData),
      clueIds: [],
      lastAnswerCorrect: null,
      hasAnsweredCurrent: false,
      rank: room.players.size + 1,
      answers: [],
    };

    room.players.set(participantToken, player);
    room.playerSockets.set(participantToken, params.socketId);
    this.emitChange(room);
    return { room, player, reconnected: false };
  }

  markDisconnected(socketId: string) {
    for (const room of this.rooms.values()) {
      if (room.hostSocketId === socketId) {
        room.hostSocketId = null;
      }
      for (const [token, sid] of room.playerSockets.entries()) {
        if (sid === socketId) {
          room.playerSockets.delete(token);
          const p = room.players.get(token);
          if (p) {
            p.connected = false;
            this.emitChange(room);
          }
          return;
        }
      }
    }
  }

  async updatePhase(roomCode: string, phase: RoomPhase) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    room.phase = phase;
    await prisma.gameSession.update({
      where: { id: room.sessionId },
      data: {
        status: phase,
        ...(phase === 'FINISHED' ? { finishedAt: new Date() } : {}),
      },
    });
    this.emitChange(room);
  }

  async startIntro(roomCode: string) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    room.lastRegradedMessage = null;
    room.introStartedAt = Date.now();
    await this.updatePhase(roomCode, 'INTRO');
  }

  async startExploration(roomCode: string) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    room.lastRegradedMessage = null;
    room.phase = 'EXPLORING';
    room.paused = false;
    room.pauseRemainingMs = null;
    room.explorationEndsAt = Date.now() + (room.settings.explorationTimeSec || 600) * 1000;
    await prisma.gameSession.update({
      where: { id: room.sessionId },
      data: { status: 'EXPLORING' },
    });
    this.scheduleExplorationEnd(room);
    this.startPeersTick(room);
    this.emitChange(room, { immediate: true, includeStatic: true });
  }

  movePlayer(roomCode: string, participantToken: string, x: number, y: number) {
    const room = this.getRoom(roomCode);
    if (!room || room.phase !== 'EXPLORING' || room.paused) return;
    const player = room.players.get(participantToken);
    if (!player || player.waitingAfterFinish) return;
    const next = resolveMapMovement(room.caseData, player.posX, player.posY, x, y);
    const rx = Math.round(next.x);
    const ry = Math.round(next.y);
    if (rx === player.posX && ry === player.posY) return;
    player.posX = rx;
    player.posY = ry;
    room.dirtyPeerTokens.add(participantToken);
  }

  private getPlayerEffectiveSolvedSet(room: ActiveRoom, player: PlayerState): Set<string> {
    const set = new Set<string>(player.solvedQuestionIds);
    if (room.settings.mode === 'TEAM' && player.teamId) {
      for (const other of room.players.values()) {
        if (other.teamId === player.teamId) {
          for (const qid of other.solvedQuestionIds) set.add(qid);
        }
      }
    }
    return set;
  }

  openHotspot(
    roomCode: string,
    participantToken: string,
    hotspotId: string,
  ): {
    ok: boolean;
    error?: string;
    timedOut?: boolean;
    lockedUntilMs?: number;
    question?: PublicQuestionData;
    magnifierHint?: MagnifierHint | null;
  } {
    const room = this.getRoom(roomCode);
    if (!room || room.phase !== 'EXPLORING' || room.paused) {
      return { ok: false, error: 'Chưa thể kiểm tra lúc này.' };
    }
    const player = room.players.get(participantToken);
    if (!player || !player.approved || player.waitingAfterFinish) {
      return { ok: false, error: 'Bạn đã hoàn thành lượt điều tra.' };
    }

    const assigned = this.getPlayerHotspotSlot(room, player, hotspotId);
    if (!assigned) return { ok: false, error: 'Không tìm thấy điểm chứng cứ.' };
    const q = assigned.question;

    const solvedSet = this.getPlayerEffectiveSolvedSet(room, player);
    if (solvedSet.has(q.id)) {
      return { ok: false, error: 'Điểm chứng cứ này đã được giải mã rồi!' };
    }

    const now = Date.now();
    const lockedUntil = player.lockedQuestionUntil[q.id] || 0;
    if (lockedUntil > now) {
      return {
        ok: false,
        error: 'Điểm chứng cứ đang bị khóa 60s! Tìm Chìa khóa ẩn trong phòng để mở ngay hoặc chờ hết giờ.',
        lockedUntilMs: lockedUntil,
      };
    }
    // Previous 60s lock expired naturally: clear lock & stale timer so player gets a fresh countdown
    const openKey = `${participantToken}:${q.id}`;
    if (lockedUntil > 0 && lockedUntil <= now) {
      delete player.lockedQuestionUntil[q.id];
      room.hotspotOpenedAt.delete(openKey);
    }

    const limitSec = this.getQuestionLimitSec(room, q, player);
    const limitMs = limitSec * 1000;

    // The clock starts on the first look, so closing and reopening cannot reset the timer
    let openedAt = room.hotspotOpenedAt.get(openKey);
    if (!openedAt) {
      openedAt = now;
      room.hotspotOpenedAt.set(openKey, openedAt);
    }
    const expiresAtMs = openedAt + limitMs;
    if (now >= expiresAtMs) {
      // Time already ran out while player closed the modal! Lock 60s without adding wrongCount.
      const nextLock = now + LOCK_DURATION_MS;
      player.lockedQuestionUntil[q.id] = nextLock;
      room.hotspotOpenedAt.delete(openKey);
      this.emitChange(room, { playerToken: participantToken });
      return {
        ok: false,
        timedOut: true,
        lockedUntilMs: nextLock,
        error: 'Đã hết thời gian cho câu hỏi này! Điểm chứng cứ bị khóa 60 giây.',
      };
    }

    const options =
      room.settings.shuffleOptions &&
      (q.type === 'SINGLE_CHOICE' || q.type === 'MULTI_CHOICE' || q.type === 'ORDERING')
        ? shuffleOptionsForPlayer(q.options, player.id, q.id)
        : q.options;

    const magnifierHint = room.playerMagnifierHints.get(`${participantToken}:${q.id}`) ?? null;

    return {
      ok: true,
      question: {
        id: q.id,
        type: q.type,
        prompt: q.prompt,
        options,
        timeLimitSec: limitSec,
        expiresAtMs,
        isCalculation: q.isCalculation,
        imageUrl: q.imageUrl,
        questionNumber: assigned.questionNumber,
        totalQuestions: room.questions.length,
        hasMagnifier: !player.magnifierUsed,
        magnifierApplicable: isMagnifierApplicable(q),
      },
      magnifierHint,
    };
  }

  timeoutHotspot(
    roomCode: string,
    participantToken: string,
    hotspotId: string,
  ): { ok: boolean; lockedUntilMs?: number } {
    const room = this.getRoom(roomCode);
    if (!room || room.phase !== 'EXPLORING' || room.paused) return { ok: false };
    const player = room.players.get(participantToken);
    if (!player || !player.approved || player.waitingAfterFinish) return { ok: false };
    const assigned = this.getPlayerHotspotSlot(room, player, hotspotId);
    if (!assigned) return { ok: false };
    const q = assigned.question;
    const solvedSet = this.getPlayerEffectiveSolvedSet(room, player);
    if (solvedSet.has(q.id)) return { ok: false };

    const openKey = `${participantToken}:${q.id}`;
    const openedAt = room.hotspotOpenedAt.get(openKey);
    const limitMs = this.getQuestionLimitSec(room, q, player) * 1000;
    const now = Date.now();
    // Verify the timer genuinely elapsed (small 500ms tolerance)
    if (openedAt && now + 500 < openedAt + limitMs) {
      return { ok: false };
    }

    const lockedUntilMs = now + LOCK_DURATION_MS;
    player.lockedQuestionUntil[q.id] = lockedUntilMs;
    room.hotspotOpenedAt.delete(openKey);
    this.emitChange(room, { playerToken: participantToken });
    return { ok: true, lockedUntilMs };
  }

  useMagnifierForQuestion(roomCode: string, participantToken: string, questionId?: string): MagnifierHint {
    const room = this.getRoom(roomCode);
    if (!room) throw new Error('Không tìm thấy phòng chơi.');
    const player = room.players.get(participantToken);
    if (!player) throw new Error('Không tìm thấy người chơi.');
    if (player.magnifierUsed) throw new Error('Bạn đã sử dụng quyền Kính lúp rồi.');

    const targetQ =
      room.phase === 'EXPLORING' && questionId
        ? room.questions.find((q) => q.id === questionId)
        : room.questions[room.currentQuestionIndex];
    if (!targetQ) throw new Error('Không tìm thấy câu hỏi.');

    const hint = generateMagnifierHint(targetQ);
    if (!hint.applicable) throw new Error(hint.message);

    player.magnifierUsed = true;
    room.playerMagnifierHints.set(`${participantToken}:${targetQ.id}`, hint);
    prisma.sessionParticipant
      .update({ where: { id: player.id }, data: { magnifierUsed: true } })
      .catch(() => {});
    this.emitChange(room);
    return hint;
  }

  async answerHotspot(
    roomCode: string,
    participantToken: string,
    hotspotId: string,
    answer: string | string[],
    responseTimeMs = 5000,
  ): Promise<{
    ok: boolean;
    error?: string;
    timedOut?: boolean;
    isCorrect?: boolean;
    pointsEarned?: number;
    speedBonus?: number;
    explanation?: string;
    unlockedClue?: ClueItem | null;
    lockedUntilMs?: number;
  }> {
    const room = this.getRoom(roomCode);
    if (!room || room.phase !== 'EXPLORING' || room.paused) {
      return { ok: false, error: 'Chưa thể trả lời lúc này.' };
    }
    const player = room.players.get(participantToken);
    if (!player || !player.approved || player.waitingAfterFinish) {
      return { ok: false, error: 'Không thể gửi câu trả lời.' };
    }

    const assigned = this.getPlayerHotspotSlot(room, player, hotspotId);
    if (!assigned) return { ok: false, error: 'Không tìm thấy điểm chứng cứ.' };
    const q = assigned.question;

    const solvedSet = this.getPlayerEffectiveSolvedSet(room, player);
    if (solvedSet.has(q.id)) {
      return { ok: false, error: 'Câu hỏi này đã được giải mã.' };
    }

    const now = Date.now();
    const lockUntil = player.lockedQuestionUntil[q.id] || 0;
    if (lockUntil > now) {
      return { ok: false, error: 'Điểm chứng cứ đang bị khóa!', lockedUntilMs: lockUntil };
    }

    const limitMs = this.getQuestionLimitSec(room, q, player) * 1000;
    const openKey = `${participantToken}:${q.id}`;
    const openedAt = room.hotspotOpenedAt.get(openKey);
    if (openedAt && now > openedAt + limitMs + HOTSPOT_TIMER_GRACE_MS) {
      // Hard per-question timer expired: lock 60s without counting as wrongCount
      const lockedUntilMs = now + LOCK_DURATION_MS;
      player.lockedQuestionUntil[q.id] = lockedUntilMs;
      room.hotspotOpenedAt.delete(openKey);
      this.emitChange(room, { playerToken: participantToken });
      return {
        ok: false,
        timedOut: true,
        lockedUntilMs,
        error: 'Đã hết giờ trả lời! Điểm chứng cứ bị khóa 60 giây.',
      };
    }

    const isCorrect = gradeAnswer(q, answer);
    const elapsed = openedAt ? now - openedAt : Number(responseTimeMs) || 5000;
    const safeResp = Math.max(300, Math.min(elapsed, limitMs * 3));
    room.hotspotOpenedAt.delete(openKey);
    const { pointsEarned, speedBonus } = calculateQuestionPoints(
      isCorrect,
      safeResp,
      limitMs,
      player.isStruckOut,
    );

    const usedMagnifier = room.playerMagnifierHints.has(`${participantToken}:${q.id}`);
    const scenario = this.getPlayerScenario(room, player);
    let unlockedClue: ClueItem | null = null;
    let lockedUntilMs: number | undefined;

    if (isCorrect) {
      player.correctCount += 1;
      player.score += pointsEarned;
      if (!player.solvedQuestionIds.includes(q.id)) {
        player.solvedQuestionIds.push(q.id);
      }
      delete player.lockedQuestionUntil[q.id];

      const nextClue = scenario.cluesPool[player.correctCount - 1];
      if (nextClue && !player.clueIds.includes(nextClue.id)) {
        player.clueIds.push(nextClue.id);
        unlockedClue = nextClue;
      }
    } else {
      // WRONG: DO NOT reveal correct answer! Lock hotspot for 60s and require key OR wait.
      player.wrongCount += 1;
      if (player.wrongCount >= room.settings.maxMistakes) {
        player.isStruckOut = true;
      }
      lockedUntilMs = now + LOCK_DURATION_MS;
      player.lockedQuestionUntil[q.id] = lockedUntilMs;
    }

    player.totalResponseTimeMs += safeResp;
    player.lastAnswerCorrect = isCorrect;

    // Replace existing attempt record for same question so live regrade sees latest state
    const existingIdx = player.answers.findIndex((a) => a.questionId === q.id);
    const rec = {
      questionId: q.id,
      submittedAnswer: answer,
      isCorrect,
      responseTimeMs: safeResp,
      pointsEarned,
      speedBonus,
      clueIdUnlocked: unlockedClue?.id ?? null,
      usedMagnifier,
      answeredAt: new Date(now).toISOString(),
    };
    if (existingIdx >= 0) player.answers[existingIdx] = rec;
    else player.answers.push(rec);

    // Queue batched DB write so student gets an instant response on Render Free
    dbWriteQueue.enqueueAnswer({
      sessionId: room.sessionId,
      participantId: player.id,
      questionId: q.id,
      submittedAnswer: answer as any,
      isCorrect,
      responseTimeMs: safeResp,
      pointsEarned,
      speedBonus,
      clueIdUnlocked: unlockedClue?.id ?? null,
      usedMagnifier,
    });
    dbWriteQueue.enqueueParticipant(room.sessionId, player.id, {
      score: player.score,
      correctCount: player.correctCount,
      wrongCount: player.wrongCount,
      totalResponseTimeMs: player.totalResponseTimeMs,
      isStruckOut: player.isStruckOut,
      clueIds: player.clueIds as any,
    });

    this.emitChange(room, { playerToken: participantToken });
    return {
      ok: true,
      isCorrect,
      pointsEarned,
      speedBonus,
      explanation: undefined, // Anti-cheat: hide explanation during EXPLORING; shown at FINISHED!
      unlockedClue,
      lockedUntilMs,
    };
  }

  collectKey(
    roomCode: string,
    participantToken: string,
    keySpotId: string,
  ): { ok: boolean; foundKey: boolean; keysHeld: number; message?: string } {
    const room = this.getRoom(roomCode);
    if (!room || room.phase !== 'EXPLORING' || room.paused) {
      return { ok: false, foundKey: false, keysHeld: 0 };
    }
    const player = room.players.get(participantToken);
    if (!player || player.waitingAfterFinish) {
      return { ok: false, foundKey: false, keysHeld: 0 };
    }

    const allSpots = room.caseData.keySpots || [];
    const keySpot = allSpots.find((k) => k.id === keySpotId);
    if (!keySpot) return { ok: false, foundKey: false, keysHeld: player.keysHeld };
    if (player.collectedKeySpotIds.includes(keySpotId)) {
      return {
        ok: false,
        foundKey: false,
        keysHeld: player.keysHeld,
        message: 'Bạn đã lục soát vị trí này rồi!',
      };
    }

    if (!player.keyedSpotIds || player.keyedSpotIds.length === 0) {
      player.keyedSpotIds = pickSecretKeyedSpots(room.caseData);
    }

    player.collectedKeySpotIds.push(keySpotId);
    const foundKey = player.keyedSpotIds.includes(keySpotId);

    if (foundKey) {
      player.keysHeld += 1;
    } else if (
      player.collectedKeySpotIds.length >= allSpots.length &&
      player.keysHeld === 0 &&
      allSpots.length > 0
    ) {
      // Prevent permanent soft-lock: hide a fresh key in another room
      const others = allSpots.filter((s) => s.id !== keySpotId);
      const respawn = others[Math.floor(Math.random() * others.length)] || allSpots[0];
      player.collectedKeySpotIds = player.collectedKeySpotIds.filter((id) => id !== respawn.id);
      player.keyedSpotIds = Array.from(new Set([...(player.keyedSpotIds || []), respawn.id]));
    }

    this.emitChange(room, { playerToken: participantToken });
    return {
      ok: true,
      foundKey,
      keysHeld: player.keysHeld,
      message: foundKey
        ? `🔑 Tìm thấy Chìa khóa ẩn tại "${keySpot.label}"! Mang về điểm bị khóa để mở ngay.`
        : `Trống rỗng! Không thấy chìa khóa tại "${keySpot.label}" — hãy lục soát chỗ khác.`,
    };
  }

  unlockHotspotWithKey(
    roomCode: string,
    participantToken: string,
    hotspotId: string,
  ): { ok: boolean; error?: string; keysHeld?: number } {
    const room = this.getRoom(roomCode);
    if (!room || room.phase !== 'EXPLORING' || room.paused) return { ok: false, error: 'Phòng không ở trạng thái điều tra.' };
    const player = room.players.get(participantToken);
    if (!player) return { ok: false, error: 'Không tìm thấy người chơi.' };
    if (player.keysHeld <= 0) return { ok: false, error: 'Bạn chưa có Chìa khóa! Hãy tìm chìa vàng ẩn trong các phòng.' };

    const assigned = this.getPlayerHotspotSlot(room, player, hotspotId);
    if (!assigned) return { ok: false, error: 'Không tìm thấy điểm chứng cứ.' };
    const qId = assigned.question.id;

    if ((player.lockedQuestionUntil[qId] || 0) <= Date.now()) {
      delete player.lockedQuestionUntil[qId];
      room.hotspotOpenedAt.delete(`${participantToken}:${qId}`);
      return { ok: true, keysHeld: player.keysHeld }; // lock already expired: keep the key
    }

    player.keysHeld -= 1;
    delete player.lockedQuestionUntil[qId];
    room.hotspotOpenedAt.delete(`${participantToken}:${qId}`);
    this.emitChange(room, { playerToken: participantToken });
    return { ok: true, keysHeld: player.keysHeld };
  }

  async submitExplorationAccusation(
    roomCode: string,
    participantToken: string,
    suspectId: string,
    evidenceId: string,
  ): Promise<{ accepted: boolean; isCorrect?: boolean; culpritCorrect?: boolean; evidenceCorrect?: boolean; rank?: number; error?: string }> {
    const room = this.getRoom(roomCode);
    if (!room || room.phase !== 'EXPLORING') return { accepted: false, error: 'Ván chơi chưa ở giai đoạn điều tra.' };
    const player = room.players.get(participantToken);
    if (!player || player.waitingAfterFinish) return { accepted: false, error: 'Bạn đã gửi kết luận rồi.' };

    const solvedCount = this.getPlayerEffectiveSolvedSet(room, player).size;
    if (!isEligibleToAccuse(solvedCount, room.questions.length)) {
      return {
        accepted: false,
        error: `Cần trả lời đúng ít nhất ${Math.ceil(room.questions.length * 0.5)}/${room.questions.length} câu hỏi trước khi buộc tội.`,
      };
    }

    const scenario = this.getPlayerScenario(room, player);
    const culpritCorrect = suspectId === scenario.culpritId;
    const evidenceCorrect = evidenceId === `ev_${scenario.culpritId}`;
    const isCorrect = culpritCorrect && evidenceCorrect;
    const now = Date.now();

    player.accusationSuspectId = suspectId;
    player.accusationEvidenceId = evidenceId;
    player.accusationCorrect = isCorrect;
    player.accusationEvidenceCorrect = evidenceCorrect;
    player.finishedAtMs = now;
    player.waitingAfterFinish = true;

    if (isCorrect && !player.isStruckOut) {
      player.accusationBonus = 200;
      player.score += 200;
    } else {
      player.accusationBonus = 0;
    }

    const playersArr = Array.from(room.players.values());
    const teams = buildTeamsFromPlayers(playersArr, room.teamDefs);
    const lb = buildExplorationLeaderboard(playersArr, 'INDIVIDUAL', teams);
    const myRank = lb.find((e) => e.id === player.id)?.rank ?? 1;
    player.rank = myRank;

    dbWriteQueue.enqueueParticipant(room.sessionId, player.id, {
      accusationSuspectId: suspectId,
      accusationCorrect: isCorrect,
      accusationBonus: player.accusationBonus,
      score: player.score,
      finalRank: myRank,
    });

    // If every connected approved player finished accusing, auto-finish game!
    const activeApproved = playersArr.filter((p) => p.approved && p.connected);
    if (activeApproved.length > 0 && activeApproved.every((p) => p.waitingAfterFinish)) {
      await this.finishGame(roomCode);
      return { accepted: true, isCorrect, culpritCorrect, evidenceCorrect, rank: myRank };
    }

    this.emitChange(room, { playerToken: participantToken });
    return { accepted: true, isCorrect, culpritCorrect, evidenceCorrect, rank: myRank };
  }

  // Classic mode methods
  async startNextQuestion(roomCode: string) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    if (room.settings.gameFormat === 'EXPLORATION') {
      await this.startExploration(roomCode);
      return;
    }
    const nextIdx = room.currentQuestionIndex + 1;
    if (nextIdx >= room.questions.length) {
      await this.startAccusation(roomCode);
      return;
    }

    room.currentQuestionIndex = nextIdx;
    room.phase = 'QUESTION';
    room.paused = false;
    room.pauseRemainingMs = null;
    room.lastRegradedMessage = null;

    const q = room.questions[nextIdx];
    const limitSec =
      q.timeLimitSec && q.timeLimitSec > 0
        ? q.timeLimitSec
        : room.settings.defaultTimeSec + (q.isCalculation ? room.settings.calculationExtraSec : 0);

    const now = Date.now();
    room.questionStartedAt = now;
    room.questionEndsAt = now + limitSec * 1000;

    for (const p of room.players.values()) {
      p.hasAnsweredCurrent = false;
      p.lastAnswerCorrect = null;
    }

    await prisma.gameSession.update({
      where: { id: room.sessionId },
      data: { status: 'QUESTION' },
    });

    this.scheduleQuestionEnd(room);
    this.emitChange(room);
  }

  async revealCurrentQuestion(roomCode: string) {
    const room = this.getRoom(roomCode);
    if (!room || room.phase !== 'QUESTION') return;
    this.clearTimer(room);
    room.phase = 'REVEAL';
    room.paused = false;
    room.pauseRemainingMs = null;
    await prisma.gameSession.update({
      where: { id: room.sessionId },
      data: { status: 'REVEAL' },
    });
    this.emitChange(room);
  }

  pauseOrResume(roomCode: string) {
    const room = this.getRoom(roomCode);
    if (!room || (room.phase !== 'QUESTION' && room.phase !== 'EXPLORING')) return;
    const now = Date.now();
    if (!room.paused) {
      room.paused = true;
      room.pausedAt = now;
      const targetEnd = room.phase === 'EXPLORING' ? room.explorationEndsAt : room.questionEndsAt;
      room.pauseRemainingMs = Math.max(1000, (targetEnd ?? now) - now);
      this.clearTimer(room);
    } else {
      room.paused = false;
      // Time spent paused must not eat into anyone's speed bonus
      const pausedFor = room.pausedAt ? now - room.pausedAt : 0;
      for (const [k, at] of room.hotspotOpenedAt) room.hotspotOpenedAt.set(k, at + pausedFor);
      room.pausedAt = null;
      if (room.phase === 'EXPLORING') {
        room.explorationEndsAt = now + (room.pauseRemainingMs ?? 60000);
        this.scheduleExplorationEnd(room);
      } else {
        room.questionEndsAt = now + (room.pauseRemainingMs ?? 15000);
        this.scheduleQuestionEnd(room);
      }
      room.pauseRemainingMs = null;
    }
    this.emitChange(room, { immediate: true, includeStatic: false });
  }

  addTimeAll(roomCode: string, seconds = 15) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    const ms = Math.max(5, Math.min(600, seconds)) * 1000;
    if (room.phase === 'EXPLORING') {
      if (room.paused) room.pauseRemainingMs = (room.pauseRemainingMs ?? 0) + ms;
      else {
        room.explorationEndsAt = (room.explorationEndsAt ?? Date.now()) + ms;
        this.scheduleExplorationEnd(room);
      }
      this.emitChange(room, { immediate: true, includeStatic: false });
      return;
    }
    if (room.phase !== 'QUESTION') return;
    if (room.paused) room.pauseRemainingMs = (room.pauseRemainingMs ?? 0) + ms;
    else {
      room.questionEndsAt = (room.questionEndsAt ?? Date.now()) + ms;
      this.scheduleQuestionEnd(room);
    }
    this.emitChange(room);
  }

  async togglePlayerExtraTime(roomCode: string, playerId: string, enabled: boolean) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    for (const p of room.players.values()) {
      if (p.id === playerId) {
        p.needsExtraTime = enabled;
        await prisma.sessionParticipant.update({
          where: { id: p.id },
          data: { needsExtraTime: enabled },
        });
        break;
      }
    }
    if (room.phase === 'QUESTION' && !room.paused) {
      this.scheduleQuestionEnd(room);
    }
    this.emitChange(room);
  }

  async updateSettings(roomCode: string, partial: Partial<RoomSettings>) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    room.settings = { ...room.settings, ...partial };
    if (partial.teamCount && room.phase === 'LOBBY') {
      room.teamDefs = buildTeamDefs(partial.teamCount, partial.teamNames || room.settings.teamNames);
      room.settings.teamNames = room.teamDefs.map((t) => t.name);
    }
    await prisma.gameSession.update({
      where: { id: room.sessionId },
      data: {
        mode: room.settings.mode,
        settings: room.settings as any,
      },
    });
    this.emitChange(room);
  }

  async approvePlayer(roomCode: string, playerId: string, approved: boolean) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    for (const p of room.players.values()) {
      if (p.id === playerId) {
        p.approved = approved;
        break;
      }
    }
    this.emitChange(room);
  }

  async renamePlayer(roomCode: string, playerId: string, newName: string) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    const { cleanName, error } = sanitizeDisplayName(newName);
    if (error || !cleanName) return;
    for (const p of room.players.values()) {
      if (p.id === playerId) {
        p.displayName = cleanName;
        p.approved = true;
        await prisma.sessionParticipant.update({
          where: { id: p.id },
          data: { displayName: cleanName },
        });
        break;
      }
    }
    this.emitChange(room);
  }

  async kickPlayer(roomCode: string, playerId: string): Promise<string | null> {
    const room = this.getRoom(roomCode);
    if (!room) return null;
    for (const [token, p] of room.players.entries()) {
      if (p.id === playerId) {
        const sockId = room.playerSockets.get(token) ?? null;
        room.players.delete(token);
        room.playerSockets.delete(token);
        await prisma.sessionParticipant.delete({ where: { id: p.id } }).catch(() => {});
        this.emitChange(room, { immediate: true, includeStatic: false });
        return sockId;
      }
    }
    return null;
  }

  useMagnifier(roomCode: string, participantToken: string, questionId?: string): MagnifierHint {
    return this.useMagnifierForQuestion(roomCode, participantToken, questionId);
  }

  async submitAnswer(
    roomCode: string,
    participantToken: string,
    answer: string | string[],
  ): Promise<{ accepted: boolean; earlyReveal?: boolean }> {
    const room = this.getRoom(roomCode);
    if (!room || room.phase !== 'QUESTION' || room.paused) return { accepted: false };
    const player = room.players.get(participantToken);
    if (!player || !player.approved || player.hasAnsweredCurrent) return { accepted: false };

    const q = room.questions[room.currentQuestionIndex];
    const now = Date.now();
    const baseEnd = room.questionEndsAt ?? now + 30000;
    const playerEnd = baseEnd + (player.needsExtraTime ? (player.extraTimeSec || 15) * 1000 : 0);
    if (now > playerEnd + 2500) return { accepted: false };

    const responseTimeMs = Math.max(200, now - (room.questionStartedAt ?? now));
    const effectiveLimitMs = Math.max(1000, playerEnd - (room.questionStartedAt ?? now));
    const isCorrect = gradeAnswer(q, answer);
    const { pointsEarned, speedBonus } = calculateQuestionPoints(
      isCorrect,
      responseTimeMs,
      effectiveLimitMs,
      player.isStruckOut,
    );

    const usedMagnifier = room.playerMagnifierHints.has(`${participantToken}:${q.id}`);
    const scenario = this.getPlayerScenario(room, player);
    let clueIdUnlocked: string | null = null;
    if (isCorrect) {
      player.correctCount += 1;
      player.score += pointsEarned;
      if (!player.solvedQuestionIds.includes(q.id)) player.solvedQuestionIds.push(q.id);
      const nextClue = scenario.cluesPool[player.correctCount - 1];
      if (nextClue && !player.clueIds.includes(nextClue.id)) {
        player.clueIds.push(nextClue.id);
        clueIdUnlocked = nextClue.id;
      }
    } else {
      player.wrongCount += 1;
      if (player.wrongCount >= room.settings.maxMistakes) player.isStruckOut = true;
    }

    player.totalResponseTimeMs += responseTimeMs;
    player.lastAnswerCorrect = isCorrect;
    player.hasAnsweredCurrent = true;
    player.answers.push({
      questionId: q.id,
      submittedAnswer: answer,
      isCorrect,
      responseTimeMs,
      pointsEarned,
      speedBonus,
      clueIdUnlocked,
      usedMagnifier,
      answeredAt: new Date(now).toISOString(),
    });

    dbWriteQueue.enqueueAnswer({
      sessionId: room.sessionId,
      participantId: player.id,
      questionId: q.id,
      submittedAnswer: answer as any,
      isCorrect,
      responseTimeMs,
      pointsEarned,
      speedBonus,
      clueIdUnlocked,
      usedMagnifier,
    });
    dbWriteQueue.enqueueParticipant(room.sessionId, player.id, {
      score: player.score,
      correctCount: player.correctCount,
      wrongCount: player.wrongCount,
      totalResponseTimeMs: player.totalResponseTimeMs,
      isStruckOut: player.isStruckOut,
      clueIds: player.clueIds as any,
    });

    const activeApproved = Array.from(room.players.values()).filter((p) => p.approved && p.connected);
    const allAnswered = activeApproved.length > 0 && activeApproved.every((p) => p.hasAnsweredCurrent);
    if (allAnswered) {
      await this.revealCurrentQuestion(roomCode);
      return { accepted: true, earlyReveal: true };
    }

    this.emitChange(room, { playerToken: participantToken });
    return { accepted: true };
  }

  recordTabSwitch(
    roomCode: string,
    participantToken: string,
  ): { count: number; penaltyPoints: number; score: number } | null {
    const room = this.getRoom(roomCode);
    if (!room || room.phase === 'LOBBY' || room.phase === 'FINISHED') return null;
    const player = room.players.get(participantToken);
    if (!player || player.waitingAfterFinish) return null;

    player.tabSwitchCount += 1;
    let penaltyPoints = 0;
    if (player.tabSwitchCount >= 2) {
      penaltyPoints = TAB_SWITCH_PENALTY_POINTS;
      player.score = Math.max(0, player.score - penaltyPoints);
      player.tabPenaltyPoints = (player.tabPenaltyPoints || 0) + penaltyPoints;
    }

    room.tabAlerts.unshift({
      id: `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: player.id,
      playerName: player.displayName,
      count: player.tabSwitchCount,
      penaltyPoints,
      at: new Date().toISOString(),
    });
    if (room.tabAlerts.length > 50) room.tabAlerts.length = 50;

    dbWriteQueue.enqueueParticipant(room.sessionId, player.id, {
      tabSwitchCount: player.tabSwitchCount,
      score: player.score,
    });
    this.emitChange(room, { playerToken: participantToken });
    return { count: player.tabSwitchCount, penaltyPoints, score: player.score };
  }

  async reportQuestionError(
    roomCode: string,
    participantToken: string,
    questionId: string,
    note: string,
  ) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    const player = room.players.get(participantToken);
    if (!player) return;
    const qIdx = room.questions.findIndex((q) => q.id === questionId);
    const q = room.questions[qIdx];
    if (!q) return;

    const saved = await prisma.questionErrorReport.create({
      data: {
        sessionId: room.sessionId,
        questionId,
        playerName: player.displayName,
        note: String(note || '').slice(0, 300),
      },
    });

    room.errorReports.unshift({
      id: saved.id,
      questionId,
      questionNumber: qIdx + 1,
      questionPrompt: q.prompt,
      playerId: player.id,
      playerName: player.displayName,
      note: saved.note,
      createdAt: saved.createdAt.toISOString(),
      resolved: false,
    });
    this.emitChange(room);
  }

  async fixQuestionAndRegrade(params: {
    roomCode: string;
    questionId: string;
    correctAnswer: string | string[];
    explanation?: string;
    prompt?: string;
  }) {
    const room = this.getRoom(params.roomCode);
    if (!room) throw new Error('Không tìm thấy phòng chơi.');

    const qIdx = room.questions.findIndex((q) => q.id === params.questionId);
    if (qIdx < 0) throw new Error('Không tìm thấy câu hỏi cần sửa.');

    const q = room.questions[qIdx];
    q.correctAnswer = params.correctAnswer;
    if (params.explanation !== undefined) q.explanation = params.explanation;
    if (params.prompt !== undefined && params.prompt.trim()) q.prompt = params.prompt.trim();

    await prisma.question.update({
      where: { id: q.id },
      data: {
        correctAnswer: q.correctAnswer as any,
        explanation: q.explanation ?? '',
        prompt: q.prompt,
      },
    });

    await prisma.questionErrorReport.updateMany({
      where: { sessionId: room.sessionId, questionId: q.id },
      data: { resolved: true },
    });
    room.errorReports = room.errorReports.map((r) =>
      r.questionId === q.id ? { ...r, resolved: true } : r,
    );

    const regraded = regradeSessionTimeline({
      questions: room.questions,
      players: Array.from(room.players.values()),
      cluesPool: room.cluesPool,
      culpritId: room.culpritId,
      getPlayerCulpritId: (p) => this.getPlayerScenario(room, p).culpritId,
      getPlayerCluesPool: (p) => this.getPlayerScenario(room, p).cluesPool,
      maxMistakes: room.settings.maxMistakes,
      defaultTimeSec: room.settings.defaultTimeSec,
      calculationExtraSec: room.settings.calculationExtraSec,
      mode: room.settings.mode,
      teamDefs: room.teamDefs,
    });

    for (const rp of regraded.players) {
      room.players.set(rp.participantToken, rp);
      dbWriteQueue.enqueueParticipant(room.sessionId, rp.id, {
        score: rp.score,
        correctCount: rp.correctCount,
        wrongCount: rp.wrongCount,
        isStruckOut: rp.isStruckOut,
        clueIds: rp.clueIds as any,
        accusationCorrect: rp.accusationCorrect,
        accusationBonus: rp.accusationBonus,
        finalRank: rp.rank ?? null,
      });
    }

    room.lastRegradedMessage = `Giáo viên đã sửa đáp án câu ${qIdx + 1} và chấm lại toàn bộ bảng điểm.`;
    this.emitChange(room, { immediate: true, includeStatic: false });
  }

  async startAccusation(roomCode: string) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    this.clearTimer(room);
    room.phase = 'ACCUSATION';
    await prisma.gameSession.update({
      where: { id: room.sessionId },
      data: { status: 'ACCUSATION' },
    });
    this.emitChange(room);
  }

  async submitAccusation(roomCode: string, participantToken: string, suspectId: string, evidenceId?: string) {
    const room = this.getRoom(roomCode);
    if (!room) return { accepted: false };
    if (room.settings.gameFormat === 'EXPLORATION' && room.phase === 'EXPLORING') {
      return this.submitExplorationAccusation(roomCode, participantToken, suspectId, evidenceId || `ev_${suspectId}`);
    }
    if (room.phase !== 'ACCUSATION') return { accepted: false };
    const player = room.players.get(participantToken);
    if (!player || player.accusationSuspectId) return { accepted: false };

    const eligible = isEligibleToAccuse(player.correctCount, room.questions.length);
    if (!eligible) return { accepted: false };

    const scenario = this.getPlayerScenario(room, player);
    const culpritCorrect = suspectId === scenario.culpritId;
    const evidenceCorrect = evidenceId ? evidenceId === `ev_${scenario.culpritId}` : true;
    const isCorrect = culpritCorrect && evidenceCorrect;

    player.accusationSuspectId = suspectId;
    player.accusationEvidenceId = evidenceId ?? null;
    player.accusationCorrect = isCorrect;
    player.accusationEvidenceCorrect = evidenceCorrect;
    player.finishedAtMs = Date.now();
    if (isCorrect && !player.isStruckOut) {
      player.accusationBonus = 200;
      player.score += 200;
    } else {
      player.accusationBonus = 0;
    }

    dbWriteQueue.enqueueParticipant(room.sessionId, player.id, {
      accusationSuspectId: suspectId,
      accusationCorrect: isCorrect,
      accusationBonus: player.accusationBonus,
      score: player.score,
    });

    this.emitChange(room, { playerToken: participantToken });
    return { accepted: true, isCorrect };
  }

  async finishGame(roomCode: string) {
    const room = this.getRoom(roomCode);
    if (!room) return;
    this.clearTimer(room);
    this.stopPeersTick(room);
    if (room.broadcastTimerHandle) {
      clearTimeout(room.broadcastTimerHandle);
      room.broadcastTimerHandle = null;
    }
    room.phase = 'FINISHED';

    // Drain any queued background writes first so DB reflects all answers/scores
    await dbWriteQueue.flush(room.sessionId);

    const playersArr = Array.from(room.players.values());
    const teams = buildTeamsFromPlayers(playersArr, room.teamDefs);
    const lb =
      room.settings.gameFormat === 'EXPLORATION'
        ? buildExplorationLeaderboard(playersArr, 'INDIVIDUAL', teams)
        : buildLeaderboard(playersArr, 'INDIVIDUAL', teams);

    lb.forEach((entry) => {
      const p = playersArr.find((x) => x.id === entry.id);
      if (p) p.rank = entry.rank;
    });

    // Prefetch all detective profiles in ONE query instead of 50 sequential findUnique calls
    const codes = Array.from(
      new Set(playersArr.map((p) => p.detectiveCode).filter((c): c is string => Boolean(c))),
    );
    const profiles =
      codes.length > 0
        ? await prisma.detectiveProfile.findMany({ where: { code: { in: codes } } })
        : [];
    const profileByCode = new Map(profiles.map((prof) => [prof.code, prof]));

    const dbTasks: Array<() => Promise<unknown>> = [];
    for (const p of playersArr) {
      const profile = p.detectiveCode ? profileByCode.get(p.detectiveCode) ?? null : null;
      const gamesPlayedBefore = profile ? profile.gamesPlayed : 0;
      const previousAvgAccuracy =
        profile && profile.totalAnswered > 0 ? profile.totalCorrect / profile.totalAnswered : null;

      const fastest = p.answers
        .filter((a) => a.isCorrect)
        .reduce<number | null>((min, a) => (min === null || a.responseTimeMs < min ? a.responseTimeMs : min), null);

      const badges = evaluateGameBadges({
        gamesPlayedBefore,
        previousAvgAccuracy,
        correctCount: p.correctCount,
        wrongCount: p.wrongCount,
        totalQuestions: room.questions.length,
        accusationCorrect: p.accusationCorrect,
        isStruckOut: p.isStruckOut,
        magnifierUsed: p.magnifierUsed,
        fastestCorrectMs: fastest,
      });
      p.earnedBadges = badges;

      if (profile) {
        const xpGain = Math.max(40, Math.round(p.score / 5)) + (p.accusationCorrect ? 80 : 0);
        const newXp = profile.xp + xpGain;
        const rankInfo = getRankFromXp(newXp);
        p.newRankTitle = rankInfo.title;
        const prevCodes = Array.isArray(profile.badges) ? (profile.badges as string[]) : [];
        const merged = Array.from(new Set([...prevCodes, ...badges.map((b) => b.code)]));

        dbTasks.push(() =>
          prisma.detectiveProfile.update({
            where: { id: profile.id },
            data: {
              xp: newXp,
              rankTitle: rankInfo.title,
              gamesPlayed: { increment: 1 },
              casesSolved: { increment: p.accusationCorrect ? 1 : 0 },
              totalCorrect: { increment: p.correctCount },
              totalAnswered: { increment: room.questions.length },
              badges: merged,
            },
          }),
        );
      }

      dbTasks.push(() =>
        prisma.sessionParticipant.update({
          where: { id: p.id },
          data: {
            score: p.score,
            finalRank: p.rank ?? null,
          },
        }),
      );
    }

    // Run final DB updates in small bounded batches (max 5 concurrent) for Render Free Postgres
    let idx = 0;
    const workers = Array.from({ length: Math.min(5, dbTasks.length) }, async () => {
      while (idx < dbTasks.length) {
        const cur = idx++;
        try {
          await dbTasks[cur]();
        } catch (err: any) {
          console.error('[finishGame] DB update error:', err?.message || err);
        }
      }
    });
    await Promise.all(workers);

    await prisma.gameSession.update({
      where: { id: room.sessionId },
      data: { status: 'FINISHED', finishedAt: new Date() },
    });

    this.emitChange(room, { immediate: true, includeStatic: true });
  }

  getPeers(room: ActiveRoom, maskedForStudent = false): ExplorationPeerPos[] {
    const hideIdentity = maskedForStudent && room.phase === 'EXPLORING';
    return Array.from(room.players.values())
      .filter((p) => p.approved)
      .map((p) => this.toPeerPos(p, hideIdentity));
  }

  buildHostSnapshot(room: ActiveRoom): HostRoomSnapshot {
    const playersArr = Array.from(room.players.values());
    const teams = buildTeamsFromPlayers(playersArr, room.teamDefs);
    const leaderboard =
      room.settings.gameFormat === 'EXPLORATION'
        ? buildExplorationLeaderboard(playersArr, room.settings.mode, teams)
        : buildLeaderboard(playersArr, room.settings.mode, teams);
    const playerLeaderboard =
      room.settings.mode === 'TEAM'
        ? room.settings.gameFormat === 'EXPLORATION'
          ? buildExplorationLeaderboard(playersArr, 'INDIVIDUAL', teams)
          : buildLeaderboard(playersArr, 'INDIVIDUAL', teams)
        : leaderboard;
    const currentQuestion =
      room.currentQuestionIndex >= 0 && room.currentQuestionIndex < room.questions.length
        ? room.questions[room.currentQuestionIndex]
        : null;

    let revealStats: HostRoomSnapshot['revealStats'];
    if ((room.phase === 'REVEAL' || room.phase === 'FINISHED') && currentQuestion) {
      const optionCounts: Record<string, number> = {};
      let correctCount = 0;
      let wrongCount = 0;
      let unansweredCount = 0;
      for (const p of playersArr) {
        if (!p.approved) continue;
        const ans = p.answers.find((a) => a.questionId === currentQuestion.id);
        if (!ans) {
          unansweredCount++;
          continue;
        }
        if (ans.isCorrect) correctCount++;
        else wrongCount++;
        if (Array.isArray(ans.submittedAnswer)) {
          for (const id of ans.submittedAnswer) optionCounts[id] = (optionCounts[id] || 0) + 1;
        } else {
          const key = String(ans.submittedAnswer);
          optionCounts[key] = (optionCounts[key] || 0) + 1;
        }
      }
      revealStats = {
        correctCount,
        wrongCount,
        unansweredCount,
        optionCounts,
        correctAnswer: currentQuestion.correctAnswer,
        explanation: currentQuestion.explanation,
      };
    }

    const eligibleCount = playersArr.filter((p) =>
      isEligibleToAccuse(this.getPlayerEffectiveSolvedSet(room, p).size, room.questions.length),
    ).length;
    const submittedCount = playersArr.filter((p) => Boolean(p.accusationSuspectId)).length;
    const solvedCount = playersArr.filter((p) => p.accusationCorrect === true).length;
    const culprit = room.caseData.suspects.find((s) => s.id === room.culpritId) as Suspect;

    const hostHotspots: ExplorationHotspotState[] = room.hotspotAssignments.map((a) => ({
      hotspotId: a.hotspot.id,
      label: a.hotspot.label,
      roomId: a.hotspot.roomId,
      x: a.hotspot.x,
      y: a.hotspot.y,
      icon: a.hotspot.icon,
      questionId: a.questionId,
      questionNumber: a.questionNumber,
      status: 'AVAILABLE',
      lockedUntilMs: null,
    }));

    return {
      roomCode: room.roomCode,
      sessionId: room.sessionId,
      quizId: room.quizId,
      quizTitle: room.quizTitle,
      isQuickHost: room.isQuickHost,
      phase: room.phase,
      paused: room.paused,
      settings: room.settings,
      caseData: room.caseData,
      culpritId: room.culpritId,
      personalizedCulprits: true,
      hotspots: hostHotspots,
      introStartedAt: room.introStartedAt,
      explorationEndsAt:
        room.phase === 'EXPLORING' && room.paused
          ? Date.now() + (room.pauseRemainingMs ?? 60000)
          : room.explorationEndsAt,
      currentQuestionIndex: room.currentQuestionIndex,
      totalQuestions: room.questions.length,
      questionStartedAt: room.questionStartedAt,
      questionEndsAt: room.paused
        ? Date.now() + (room.pauseRemainingMs ?? 0)
        : room.questionEndsAt,
      currentQuestion,
      answeredCount: playersArr.filter((p) => p.approved && p.hasAnsweredCurrent).length,
      players: playersArr,
      peers: this.getPeers(room),
      teams,
      leaderboard,
      playerLeaderboard,
      errorReports: room.errorReports,
      tabAlerts: room.tabAlerts,
      joinUrl: room.joinUrl,
      qrDataUrl: room.qrDataUrl,
      revealStats,
      accusationSummary: { eligibleCount, submittedCount, solvedCount },
      resolutionText:
        room.phase === 'FINISHED' && culprit
          ? buildResolutionText(room.caseData, culprit)
          : undefined,
      questionSummaries: room.questions.map((q, idx) => ({
        id: q.id,
        index: idx,
        prompt: q.prompt,
        type: q.type,
        correctAnswer: q.correctAnswer,
        options: q.options,
        explanation: q.explanation,
      })),
    };
  }

  buildPlayerSnapshot(
    room: ActiveRoom,
    participantToken: string,
    opts?: { includeStatic?: boolean },
  ): PlayerRoomSnapshot | null {
    const player = room.players.get(participantToken);
    if (!player) return null;

    const includeStatic = opts?.includeStatic ?? true;
    const now = Date.now();
    const playersArr = Array.from(room.players.values());
    const teams = buildTeamsFromPlayers(playersArr, room.teamDefs);
    const isExploring = room.phase === 'EXPLORING';
    const leaderboard =
      room.settings.gameFormat === 'EXPLORATION'
        ? buildExplorationLeaderboard(playersArr, room.settings.mode, teams)
        : buildLeaderboard(playersArr, room.settings.mode, teams);
    // Anti-cheat: hide Top 5 leaderboard from students during active EXPLORING phase
    const top5 = isExploring ? [] : leaderboard.slice(0, 5);

    const indivLb =
      room.settings.gameFormat === 'EXPLORATION'
        ? buildExplorationLeaderboard(playersArr, 'INDIVIDUAL', teams)
        : buildLeaderboard(playersArr, 'INDIVIDUAL', teams);
    const myRank = indivLb.find((e) => e.id === player.id)?.rank ?? 1;

    const scenario = this.getPlayerScenario(room, player);
    const clueIdSet = new Set<string>(player.clueIds);
    let teamName: string | null = null;
    if (room.settings.mode === 'TEAM' && player.teamId) {
      const myTeam = teams.find((t) => t.id === player.teamId);
      if (myTeam) {
        teamName = myTeam.name;
        for (const cid of myTeam.clueIds) clueIdSet.add(cid);
      }
    }
    const unlockedClues = scenario.cluesPool.filter((c) => clueIdSet.has(c.id));
    const solvedSet = this.getPlayerEffectiveSolvedSet(room, player);

    const playerSlots = this.getPlayerHotspotAssignments(room, player);
    const hotspots: ExplorationHotspotState[] = playerSlots.map((a) => {
      const qId = a.question.id;
      const lockUntil = player.lockedQuestionUntil[qId] || 0;
      const isSolved = solvedSet.has(qId);
      const isLocked = !isSolved && lockUntil > now;
      return {
        hotspotId: a.hotspot.id,
        label: a.hotspot.label,
        roomId: a.hotspot.roomId,
        x: a.hotspot.x,
        y: a.hotspot.y,
        icon: a.hotspot.icon,
        questionId: qId,
        questionNumber: a.questionNumber,
        status: isSolved ? 'SOLVED' : isLocked ? 'LOCKED' : 'AVAILABLE',
        lockedUntilMs: isLocked ? lockUntil : null,
      };
    });

    const visibleKeySpots: MapKeySpotDef[] = (room.caseData.keySpots || []).filter(
      (k) => !player.collectedKeySpotIds.includes(k.id),
    );

    const q =
      room.currentQuestionIndex >= 0 && room.currentQuestionIndex < room.questions.length
        ? room.questions[room.currentQuestionIndex]
        : null;

    const currentQuestion = q
      ? {
          id: q.id,
          type: q.type,
          prompt: q.prompt,
          options:
            room.settings.shuffleOptions &&
            (q.type === 'SINGLE_CHOICE' || q.type === 'MULTI_CHOICE' || q.type === 'ORDERING')
              ? shuffleOptionsForPlayer(q.options, player.id, q.id)
              : q.options,
          timeLimitSec:
            q.timeLimitSec && q.timeLimitSec > 0
              ? q.timeLimitSec
              : room.settings.defaultTimeSec + (q.isCalculation ? room.settings.calculationExtraSec : 0),
          isCalculation: q.isCalculation,
          imageUrl: q.imageUrl,
          questionNumber: room.currentQuestionIndex + 1,
          totalQuestions: room.questions.length,
          hasMagnifier: !player.magnifierUsed,
          magnifierApplicable: isMagnifierApplicable(q),
        }
      : null;

    const currentAnswer = q ? player.answers.find((a) => a.questionId === q.id) : undefined;
    const baseEnd = room.paused
      ? now + (room.pauseRemainingMs ?? 0)
      : room.questionEndsAt;
    const playerEndsAt =
      baseEnd && player.needsExtraTime ? baseEnd + (player.extraTimeSec || 15) * 1000 : baseEnd;

    let revealResult: PlayerRoomSnapshot['revealResult'];
    if (room.phase === 'REVEAL' && q) {
      const unlockedClue = currentAnswer?.clueIdUnlocked
        ? scenario.cluesPool.find((c) => c.id === currentAnswer.clueIdUnlocked) ?? null
        : null;
      revealResult = {
        isCorrect: Boolean(currentAnswer?.isCorrect),
        wasAnswered: Boolean(currentAnswer),
        pointsEarned: currentAnswer?.pointsEarned ?? 0,
        speedBonus: currentAnswer?.speedBonus ?? 0,
        correctAnswer: q.correctAnswer,
        correctAnswerText: formatCorrectAnswerText(q),
        explanation: q.explanation,
        unlockedClue,
      };
    }

    let wrongQuestionsReview: PlayerRoomSnapshot['wrongQuestionsReview'];
    let culpritReveal: PlayerRoomSnapshot['culpritReveal'];
    if (room.phase === 'FINISHED') {
      wrongQuestionsReview = room.questions
        .map((ques, idx) => {
          const ans = player.answers.find((a) => a.questionId === ques.id);
          if (ans?.isCorrect) return null;
          return {
            questionNumber: idx + 1,
            prompt: ques.prompt,
            type: ques.type,
            yourAnswerText: formatSubmittedAnswerText(ques, ans?.submittedAnswer),
            correctAnswerText: formatCorrectAnswerText(ques),
            explanation: ques.explanation,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const playerCulprit =
        (room.caseData.suspects.find((s) => s.id === scenario.culpritId) as Suspect | undefined) ??
        (room.caseData.suspects.find((s) => s.id === room.culpritId) as Suspect);
      culpritReveal = {
        culprit: playerCulprit,
        correctEvidenceLabel: playerCulprit.contradictionLabel,
        resolutionText: buildResolutionText(room.caseData, playerCulprit),
        solvedCount: playersArr.filter((p) => p.accusationCorrect === true).length,
        totalPlayers: playersArr.length,
      };
    }

    const magnifierHint = q ? room.playerMagnifierHints.get(`${participantToken}:${q.id}`) ?? null : null;

    const snapshot: PlayerRoomSnapshot = {
      roomCode: room.roomCode,
      quizTitle: room.quizTitle,
      phase: room.phase,
      gameFormat: room.settings.gameFormat,
      paused: room.paused,
      mode: room.settings.mode,
      maxMistakes: room.settings.maxMistakes,
      caseData: includeStatic ? toPlayerCaseData(room.caseData) : (undefined as any),
      introStartedAt: room.introStartedAt,
      explorationEndsAt:
        room.phase === 'EXPLORING' && room.paused
          ? now + (room.pauseRemainingMs ?? 60000)
          : room.explorationEndsAt,
      suspectStatements: includeStatic ? scenario.suspectStatements : (undefined as any),
      evidenceOptions: includeStatic ? scenario.evidenceOptions : (undefined as any),
      hotspots,
      visibleKeySpots,
      peers: this.getPeers(room, true).filter((p) => p.id !== player.id),
      currentQuestionIndex: room.currentQuestionIndex,
      totalQuestions: room.questions.length,
      questionEndsAt: baseEnd,
      playerEndsAt,
      currentQuestion,
      me: {
        id: player.id,
        participantToken: player.participantToken,
        displayName: player.displayName,
        avatarId: player.avatarId,
        detectiveCode: player.detectiveCode,
        teamId: player.teamId,
        teamName,
        approved: player.approved,
        needsExtraTime: player.needsExtraTime,
        score: player.score,
        correctCount: player.correctCount,
        wrongCount: player.wrongCount,
        isStruckOut: player.isStruckOut,
        magnifierUsed: player.magnifierUsed,
        hasAnsweredCurrent: player.hasAnsweredCurrent,
        submittedAnswer: currentAnswer?.submittedAnswer ?? null,
        posX: player.posX,
        posY: player.posY,
        keysHeld: player.keysHeld,
        rank: myRank,
        totalPlayers: playersArr.length,
        eligibleToAccuse: isEligibleToAccuse(solvedSet.size, room.questions.length),
        waitingAfterFinish: Boolean(player.waitingAfterFinish),
        finishedAtMs: player.finishedAtMs ?? null,
        accusationSuspectId: player.accusationSuspectId,
        accusationEvidenceId: player.accusationEvidenceId,
        accusationCorrect: player.accusationCorrect,
        accusationEvidenceCorrect: player.accusationEvidenceCorrect,
        accusationBonus: player.accusationBonus,
        earnedBadges: player.earnedBadges,
        newRankTitle: player.newRankTitle,
      },
      clues: unlockedClues,
      teams,
      top5,
      revealResult,
      wrongQuestionsReview,
      culpritReveal,
      magnifierHint,
      regradedMessage: room.lastRegradedMessage,
    };
    return snapshot;
  }
}

export const roomManager = new RoomManager();

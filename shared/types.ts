export type QuestionType =
  | 'SINGLE_CHOICE'
  | 'MULTI_CHOICE'
  | 'TRUE_FALSE'
  | 'SHORT_ANSWER'
  | 'ORDERING';

export type GameMode = 'INDIVIDUAL' | 'TEAM' | 'SOLO';

export type GameFormat = 'EXPLORATION' | 'CLASSIC';

export type RoomPhase =
  | 'LOBBY'
  | 'INTRO'
  | 'EXPLORING'
  | 'QUESTION'
  | 'REVEAL'
  | 'ACCUSATION'
  | 'FINISHED';

export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';

export type QuestionSource =
  | 'BUILTIN'
  | 'MANUAL'
  | 'TEXT_PASTE'
  | 'SPREADSHEET'
  | 'GOOGLE_SHEETS'
  | 'WORD'
  | 'PDF'
  | 'OCR_IMAGE'
  | 'AI_GENERATED';

export interface DetectiveAvatarDef {
  id: string;
  label: string;
  coatColor: string;
  hatColor: string;
  accentColor: string;
}

export const DETECTIVE_AVATARS: DetectiveAvatarDef[] = [
  { id: 'classic', label: 'Thám tử Cổ điển', coatColor: '#92400E', hatColor: '#78350F', accentColor: '#F59E0B' },
  { id: 'navy', label: 'Thanh tra Xanh', coatColor: '#1B2A4A', hatColor: '#0F172A', accentColor: '#38BDF8' },
  { id: 'crimson', label: 'Nữ Thám tử Đỏ', coatColor: '#991B1B', hatColor: '#7F1D1D', accentColor: '#FBBF24' },
  { id: 'teal', label: 'Chuyên gia Pháp y', coatColor: '#0F766E', hatColor: '#115E59', accentColor: '#99F6E4' },
  { id: 'indigo', label: 'Nhà Suy luận Tím', coatColor: '#4338CA', hatColor: '#312E81', accentColor: '#C4B5FD' },
  { id: 'amber', label: 'Phóng viên Hiện trường', coatColor: '#B45309', hatColor: '#451A03', accentColor: '#FDE68A' },
];

export interface MapRoomDef {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  floorColor: string;
  isCrimeScene?: boolean;
  props?: Array<{
    kind:
      | 'desk'
      | 'sofa'
      | 'shelf'
      | 'body_outline'
      | 'tape'
      | 'table'
      | 'lab_bench'
      | 'stage'
      | 'window'
      | 'crate'
      | 'lamp'
      | 'bed'
      | 'seat'
      | 'curtain'
      | 'rug'
      | 'plant'
      | 'painting'
      | 'clock';
    x: number;
    y: number;
    w: number;
    h: number;
    label?: string;
  }>;
}

export interface MapHotspotDef {
  id: string;
  label: string;
  roomId: string;
  x: number;
  y: number;
  icon: 'evidence' | 'camera' | 'forensic' | 'document' | 'witness' | 'object';
}

export interface MapKeySpotDef {
  id: string;
  label: string;
  roomId: string;
  x: number;
  y: number;
}

export interface QuestionOption {
  id: string;
  text: string;
}

export interface QuestionData {
  id: string;
  type: QuestionType;
  prompt: string;
  options: QuestionOption[];
  correctAnswer: string | string[];
  ignoreDiacritics?: boolean;
  timeLimitSec?: number | null;
  explanation?: string;
  hintText?: string;
  isCalculation?: boolean;
  imageUrl?: string | null;
  source?: QuestionSource;
  aiReviewed?: boolean;
  orderIndex?: number;
}

export interface PublicQuestionData {
  id: string;
  type: QuestionType;
  prompt: string;
  options: QuestionOption[];
  timeLimitSec: number;
  expiresAtMs?: number | null;
  isCalculation?: boolean;
  imageUrl?: string | null;
  questionNumber: number;
  totalQuestions: number;
  hasMagnifier: boolean;
  magnifierApplicable: boolean;
}

export interface MagnifierHint {
  type: QuestionType;
  applicable: boolean;
  hiddenOptionIds?: string[];
  shortAnswerHint?: string;
  pinnedOrderItem?: { index: number; optionId: string; text: string };
  message: string;
}

export interface SuspectAttribute {
  key: string;
  label: string;
  value: string;
}

export interface Suspect {
  id: string;
  name: string;
  role: string;
  avatarKey: string;
  color: string;
  attributes: Record<string, string>;
  alibi: string;
  truthStatement?: string;
  lieStatement?: string;
  contradictionLabel?: string;
  contradictionClue?: string;
  mapPos?: { roomId: string; x: number; y: number };
}

export interface DetectiveCaseAttributeDef {
  key: string;
  label: string;
  clueTemplates: {
    positive: string;
    negative: string;
  };
}

export interface DetectiveCaseData {
  id: string;
  slug: string;
  title: string;
  theme: string;
  summary: string;
  introStory: string;
  resolutionTemplate: string;
  accentColor: string;
  attributes: DetectiveCaseAttributeDef[];
  suspects: Suspect[];
  // 2.0 Murder Mystery & 2D Crime Scene fields
  victimName?: string;
  victimRole?: string;
  crimeTime?: string;
  crimeLocation?: string;
  introScript?: string[];
  mapWidth?: number;
  mapHeight?: number;
  rooms?: MapRoomDef[];
  hotspots?: MapHotspotDef[];
  keySpots?: MapKeySpotDef[];
  accusationDesk?: { x: number; y: number; label: string; roomId: string };
  spawnPoint?: { x: number; y: number };
}

export interface ClueItem {
  id: string;
  index: number;
  attrKey: string;
  attrLabel: string;
  kind: 'POSITIVE' | 'NEGATIVE' | 'CONTRADICTION';
  value: string;
  text: string;
  unlockedAtQuestion: number;
  sourceTag?: 'Vật chứng' | 'Camera' | 'Pháp y' | 'Nhân chứng' | 'Mâu thuẫn';
}

export interface ExplorationHotspotState {
  hotspotId: string;
  label: string;
  roomId: string;
  x: number;
  y: number;
  icon: MapHotspotDef['icon'];
  questionId: string;
  questionNumber: number;
  status: 'AVAILABLE' | 'SOLVED' | 'LOCKED';
  lockedUntilMs: number | null;
}

export interface ExplorationPeerPos {
  id: string;
  displayName: string;
  avatarId: string;
  x: number;
  y: number;
  teamId?: string | null;
  finished?: boolean;
  accusationCorrect?: boolean | null;
  correctCount?: number;
}

export interface PeersDeltaPayload {
  updated: ExplorationPeerPos[];
  removedIds?: string[];
}

export interface AccusationEvidenceOption {
  id: string;
  label: string;
  description: string;
}

export interface RoomSettings {
  gameFormat: GameFormat; // 'EXPLORATION' default, 'CLASSIC' optional
  defaultTimeSec: number; // per question in CLASSIC
  explorationTimeSec: number; // total game duration in EXPLORATION (default 600s = 10m)
  calculationExtraSec: number;
  mode: 'INDIVIDUAL' | 'TEAM';
  teamCount: number;
  teamNames: string[];
  maxMistakes: number;
  allowLateJoin: boolean;
  locked: boolean;
  requireApproval: boolean;
  shuffleOptions: boolean;
}

export interface AnswerRecord {
  questionId: string;
  submittedAnswer: string | string[];
  isCorrect: boolean;
  responseTimeMs: number;
  pointsEarned: number;
  speedBonus: number;
  clueIdUnlocked?: string | null;
  usedMagnifier?: boolean;
  answeredAt: string;
}

export interface PlayerState {
  id: string;
  participantToken: string;
  displayName: string;
  avatarId: string;
  detectiveCode?: string | null;
  teamId?: string | null;
  connected: boolean;
  approved: boolean;
  needsExtraTime: boolean;
  extraTimeSec: number;
  score: number;
  correctCount: number;
  wrongCount: number;
  totalResponseTimeMs: number;
  isStruckOut: boolean;
  magnifierUsed: boolean;
  tabSwitchCount: number;
  tabPenaltyPoints?: number;
  culpritId?: string | null;
  accusationSuspectId?: string | null;
  accusationEvidenceId?: string | null;
  accusationCorrect?: boolean | null;
  accusationEvidenceCorrect?: boolean | null;
  accusationBonus: number;
  finishedAtMs?: number | null;
  waitingAfterFinish?: boolean;
  // 2D Exploration state
  posX: number;
  posY: number;
  keysHeld: number;
  solvedQuestionIds: string[];
  lockedQuestionUntil: Record<string, number>; // questionId -> epoch ms
  collectedKeySpotIds: string[];
  keyedSpotIds?: string[]; // server-only secret list of which search spots actually hold a key!
  clueIds: string[];
  lastAnswerCorrect?: boolean | null;
  hasAnsweredCurrent: boolean;
  rank?: number;
  earnedBadges?: BadgeInfo[];
  newRankTitle?: string;
  answers: AnswerRecord[];
}

export interface TeamState {
  id: string;
  name: string;
  color: string;
  memberIds: string[];
  memberCount: number;
  averageScore: number;
  totalCorrect: number;
  totalResponseTimeMs: number;
  clueIds: string[];
  solvedQuestionIds: string[];
  rank: number;
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  name: string;
  score: number;
  correctCount: number;
  totalResponseTimeMs: number;
  isTeam: boolean;
  memberCount?: number;
  accusationCorrect?: boolean | null;
  finishedAtMs?: number | null;
  isStruckOut?: boolean;
  color?: string;
  avatarId?: string;
}

export interface QuestionErrorReportItem {
  id: string;
  questionId: string;
  questionNumber: number;
  questionPrompt: string;
  playerId: string;
  playerName: string;
  note: string;
  createdAt: string;
  resolved: boolean;
}

export interface TabSwitchAlert {
  id: string;
  playerId: string;
  playerName: string;
  count: number;
  penaltyPoints?: number;
  at: string;
}

export interface QuestionValidationIssue {
  index: number;
  questionId?: string;
  severity: 'error' | 'warning';
  code:
    | 'EMPTY_PROMPT'
    | 'FEW_OPTIONS'
    | 'MISSING_CORRECT'
    | 'DUPLICATE_QUESTION'
    | 'DUPLICATE_OPTION'
    | 'INVALID_KATEX'
    | 'AI_UNREVIEWED';
  message: string;
}

export interface BadgeInfo {
  code: string;
  name: string;
  description: string;
  icon: string;
}

export interface RankInfo {
  title: string;
  minXp: number;
  nextMinXp: number | null;
  level: number;
}

export interface HostRoomSnapshot {
  roomCode: string;
  sessionId: string;
  quizId: string;
  quizTitle: string;
  isQuickHost: boolean;
  phase: RoomPhase;
  paused: boolean;
  settings: RoomSettings;
  caseData: DetectiveCaseData;
  culpritId: string;
  personalizedCulprits?: boolean;
  hotspots?: ExplorationHotspotState[];
  introStartedAt: number | null;
  explorationEndsAt: number | null;
  currentQuestionIndex: number;
  totalQuestions: number;
  questionStartedAt: number | null;
  questionEndsAt: number | null;
  currentQuestion: QuestionData | null;
  answeredCount: number;
  players: PlayerState[];
  peers: ExplorationPeerPos[];
  teams: TeamState[];
  /** Everyone, ranked: teams in team mode, otherwise players */
  leaderboard: LeaderboardEntry[];
  /** Every player on their own; differs from leaderboard only in team mode */
  playerLeaderboard: LeaderboardEntry[];
  errorReports: QuestionErrorReportItem[];
  tabAlerts: TabSwitchAlert[];
  joinUrl: string;
  qrDataUrl: string;
  revealStats?: {
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    optionCounts: Record<string, number>;
    correctAnswer: string | string[];
    explanation?: string;
  };
  accusationSummary?: {
    eligibleCount: number;
    submittedCount: number;
    solvedCount: number;
  };
  resolutionText?: string;
  questionSummaries: Array<{
    id: string;
    index: number;
    prompt: string;
    type: QuestionType;
    correctAnswer: string | string[];
    options: QuestionOption[];
    explanation?: string;
  }>;
}

export interface PlayerRoomSnapshot {
  roomCode: string;
  quizTitle: string;
  phase: RoomPhase;
  gameFormat: GameFormat;
  paused: boolean;
  mode: 'INDIVIDUAL' | 'TEAM';
  maxMistakes: number;
  caseData: DetectiveCaseData;
  introStartedAt: number | null;
  explorationEndsAt: number | null;
  suspectStatements: Record<string, string>;
  evidenceOptions: AccusationEvidenceOption[];
  hotspots: ExplorationHotspotState[];
  visibleKeySpots: MapKeySpotDef[];
  peers: ExplorationPeerPos[];
  currentQuestionIndex: number;
  totalQuestions: number;
  questionEndsAt: number | null;
  playerEndsAt: number | null;
  currentQuestion: PublicQuestionData | null;
  me: {
    id: string;
    participantToken: string;
    displayName: string;
    avatarId: string;
    detectiveCode?: string | null;
    teamId?: string | null;
    teamName?: string | null;
    approved: boolean;
    needsExtraTime: boolean;
    score: number;
    correctCount: number;
    wrongCount: number;
    isStruckOut: boolean;
    magnifierUsed: boolean;
    hasAnsweredCurrent: boolean;
    submittedAnswer?: string | string[] | null;
    posX: number;
    posY: number;
    keysHeld: number;
    rank: number;
    totalPlayers: number;
    eligibleToAccuse: boolean;
    waitingAfterFinish: boolean;
    finishedAtMs?: number | null;
    accusationSuspectId?: string | null;
    accusationEvidenceId?: string | null;
    accusationCorrect?: boolean | null;
    accusationEvidenceCorrect?: boolean | null;
    accusationBonus: number;
    earnedBadges?: BadgeInfo[];
    newRankTitle?: string;
  };
  clues: ClueItem[];
  teams: TeamState[];
  top5: LeaderboardEntry[];
  revealResult?: {
    isCorrect: boolean;
    wasAnswered: boolean;
    pointsEarned: number;
    speedBonus: number;
    correctAnswer: string | string[];
    correctAnswerText: string;
    explanation?: string;
    unlockedClue?: ClueItem | null;
  };
  wrongQuestionsReview?: Array<{
    questionNumber: number;
    prompt: string;
    type: QuestionType;
    yourAnswerText: string;
    correctAnswerText: string;
    explanation?: string;
  }>;
  culpritReveal?: {
    culprit: Suspect;
    correctEvidenceLabel?: string;
    resolutionText: string;
    solvedCount: number;
    totalPlayers: number;
  };
  magnifierHint?: MagnifierHint | null;
  regradedMessage?: string | null;
}

export interface ReportData {
  sessionId: string;
  roomCode: string;
  quizTitle: string;
  caseTitle: string;
  mode: string;
  culpritName: string;
  status: string;
  createdAt: string;
  finishedAt?: string | null;
  summary: {
    totalParticipants: number;
    totalQuestions: number;
    averageAccuracy: number;
    averageScore: number;
    solvedCaseCount: number;
    totalErrorsReported: number;
  };
  hardestQuestions: Array<{
    questionId: string;
    questionNumber: number;
    prompt: string;
    type: QuestionType;
    correctCount: number;
    wrongCount: number;
    accuracy: number;
    errorReportCount: number;
  }>;
  participants: Array<{
    id: string;
    displayName: string;
    teamName?: string | null;
    score: number;
    correctCount: number;
    wrongCount: number;
    accuracy: number;
    isStruckOut: boolean;
    needsSupport: boolean;
    accusationCorrect?: boolean | null;
    tabSwitchCount: number;
    totalResponseTimeMs: number;
  }>;
  tabSwitchLogs: Array<{
    displayName: string;
    tabSwitchCount: number;
  }>;
  errorReports: QuestionErrorReportItem[];
}

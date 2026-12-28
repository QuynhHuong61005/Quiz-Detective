import type { BadgeInfo, RankInfo } from './types';

export const RANK_LEVELS: RankInfo[] = [
  { level: 1, title: 'Tập sự', minXp: 0, nextMinXp: 300 },
  { level: 2, title: 'Điều tra viên', minXp: 300, nextMinXp: 800 },
  { level: 3, title: 'Thám tử', minXp: 800, nextMinXp: 1600 },
  { level: 4, title: 'Thám tử trưởng', minXp: 1600, nextMinXp: 2800 },
  { level: 5, title: 'Đại thám tử', minXp: 2800, nextMinXp: null },
];

export const ALL_BADGES: Record<string, BadgeInfo> = {
  FIRST_CASE: {
    code: 'FIRST_CASE',
    name: 'Vụ án đầu tiên',
    description: 'Hoàn thành ván điều tra đầu tiên',
    icon: '🔍',
  },
  CASE_SOLVED: {
    code: 'CASE_SOLVED',
    name: 'Bắt đúng thủ phạm',
    description: 'Buộc tội chính xác thủ phạm của vụ án',
    icon: '🎯',
  },
  SHARPSHOOTER: {
    code: 'SHARPSHOOTER',
    name: 'Đôi mắt tinh tường',
    description: 'Trả lời đúng từ 80% câu hỏi trở lên',
    icon: '🦅',
  },
  SPEED_DEMON: {
    code: 'SPEED_DEMON',
    name: 'Tốc độ ánh sáng',
    description: 'Trả lời đúng nhanh trong dưới 6 giây',
    icon: '⚡',
  },
  RESILIENT_SLEUTH: {
    code: 'RESILIENT_SLEUTH',
    name: 'Phá án kiên cường',
    description: 'Hết lượt tính điểm nhưng vẫn tìm đúng thủ phạm',
    icon: '🛡️',
  },
  PERFECT_STREAK: {
    code: 'PERFECT_STREAK',
    name: 'Chuỗi phá án hoàn hảo',
    description: 'Không sai câu nào trong cả vụ án',
    icon: '🏆',
  },
  BIG_IMPROVEMENT: {
    code: 'BIG_IMPROVEMENT',
    name: 'Tiến bộ vượt bậc',
    description: 'Độ chính xác cao hơn ít nhất 15% so với trung bình trước đó',
    icon: '📈',
  },
  NO_MAGNIFIER: {
    code: 'NO_MAGNIFIER',
    name: 'Trí tuệ thuần khiết',
    description: 'Phá án thành công mà không dùng Kính lúp',
    icon: '🧠',
  },
};

export function getRankFromXp(xp: number): RankInfo {
  const safeXp = Math.max(0, Math.floor(xp));
  let current = RANK_LEVELS[0];
  for (const r of RANK_LEVELS) {
    if (safeXp >= r.minXp) current = r;
  }
  return current;
}

export function evaluateGameBadges(params: {
  gamesPlayedBefore: number;
  previousAvgAccuracy: number | null;
  correctCount: number;
  wrongCount: number;
  totalQuestions: number;
  accusationCorrect: boolean | null | undefined;
  isStruckOut: boolean;
  magnifierUsed: boolean;
  fastestCorrectMs: number | null;
}): BadgeInfo[] {
  const badges: BadgeInfo[] = [];
  const accuracy = params.totalQuestions > 0 ? params.correctCount / params.totalQuestions : 0;

  if (params.gamesPlayedBefore === 0) {
    badges.push(ALL_BADGES.FIRST_CASE);
  }
  if (params.accusationCorrect === true) {
    badges.push(ALL_BADGES.CASE_SOLVED);
    if (!params.magnifierUsed) {
      badges.push(ALL_BADGES.NO_MAGNIFIER);
    }
    if (params.isStruckOut) {
      badges.push(ALL_BADGES.RESILIENT_SLEUTH);
    }
  }
  if (params.totalQuestions >= 4 && accuracy >= 0.8) {
    badges.push(ALL_BADGES.SHARPSHOOTER);
  }
  if (params.totalQuestions >= 4 && params.wrongCount === 0 && params.correctCount === params.totalQuestions) {
    badges.push(ALL_BADGES.PERFECT_STREAK);
  }
  if (params.fastestCorrectMs !== null && params.fastestCorrectMs <= 6000) {
    badges.push(ALL_BADGES.SPEED_DEMON);
  }
  if (
    params.previousAvgAccuracy !== null &&
    params.gamesPlayedBefore >= 1 &&
    accuracy - params.previousAvgAccuracy >= 0.15
  ) {
    badges.push(ALL_BADGES.BIG_IMPROVEMENT);
  }

  return badges;
}

export function generateDetectiveCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 4; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TM-${part}`;
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

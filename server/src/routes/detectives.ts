import { Router } from 'express';
import { prisma } from '../db';
import { ALL_BADGES, generateDetectiveCode, getRankFromXp } from '../../../shared/ranks';

const router = Router();

router.post('/create', async (req, res) => {
  const displayName = String(req.body?.displayName ?? 'Thám tử mới').trim().slice(0, 28) || 'Thám tử mới';
  let code = generateDetectiveCode();
  for (let i = 0; i < 6; i++) {
    const exists = await prisma.detectiveProfile.findUnique({ where: { code } });
    if (!exists) break;
    code = generateDetectiveCode();
  }
  const profile = await prisma.detectiveProfile.create({
    data: { code, displayName },
  });
  const rank = getRankFromXp(profile.xp);
  res.status(201).json({ profile: { ...profile, rank, badgeDetails: [] } });
});

router.get('/:code', async (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const profile = await prisma.detectiveProfile.findUnique({
    where: { code },
    include: {
      participants: {
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          session: {
            select: {
              roomCode: true,
              mode: true,
              createdAt: true,
              quizSet: { select: { title: true, subject: true } },
              detectiveCase: { select: { title: true } },
            },
          },
        },
      },
    },
  });
  if (!profile) {
    res.status(404).json({ error: `Không tìm thấy Mã Thám tử "${code}".` });
    return;
  }
  const rank = getRankFromXp(profile.xp);
  const badgeCodes = Array.isArray(profile.badges) ? (profile.badges as string[]) : [];
  const badgeDetails = badgeCodes.map((c) => ALL_BADGES[c]).filter(Boolean);
  const avgAccuracy =
    profile.totalAnswered > 0
      ? Math.round((profile.totalCorrect / profile.totalAnswered) * 100)
      : 0;

  res.json({
    profile: {
      id: profile.id,
      code: profile.code,
      displayName: profile.displayName,
      xp: profile.xp,
      rank,
      gamesPlayed: profile.gamesPlayed,
      casesSolved: profile.casesSolved,
      totalCorrect: profile.totalCorrect,
      totalAnswered: profile.totalAnswered,
      avgAccuracy,
      badgeDetails,
      recentGames: profile.participants.map((p) => ({
        sessionId: p.sessionId,
        quizTitle: p.session.quizSet.title,
        subject: p.session.quizSet.subject,
        caseTitle: p.session.detectiveCase.title,
        mode: p.session.mode,
        score: p.score,
        correctCount: p.correctCount,
        wrongCount: p.wrongCount,
        accusationCorrect: p.accusationCorrect,
        playedAt: p.createdAt,
      })),
    },
  });
});

export default router;

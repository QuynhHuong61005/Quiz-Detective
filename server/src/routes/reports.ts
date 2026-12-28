import { Router } from 'express';
import { prisma } from '../db';
import { requireTeacher } from '../middleware/auth';
import type { ReportData, Suspect } from '../../../shared/types';

const router = Router();

// List sessions owned by teacher
router.get('/sessions', requireTeacher, async (req, res) => {
  const sessions = await prisma.gameSession.findMany({
    where: { hostTeacherId: req.teacher!.teacherId },
    include: {
      quizSet: { select: { title: true, subject: true, _count: { select: { questions: true } } } },
      detectiveCase: { select: { title: true } },
      _count: { select: { participants: true, errorReports: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  res.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      roomCode: s.roomCode,
      quizTitle: s.quizSet.title,
      subject: s.quizSet.subject,
      caseTitle: s.detectiveCase.title,
      mode: s.mode,
      status: s.status,
      participantCount: s._count.participants,
      questionCount: s.quizSet._count.questions,
      errorReportCount: s._count.errorReports,
      createdAt: s.createdAt,
      finishedAt: s.finishedAt,
    })),
  });
});

// Get detailed report for a session
router.get('/sessions/:sessionId', requireTeacher, async (req, res) => {
  const session = await prisma.gameSession.findUnique({
    where: { id: req.params.sessionId },
    include: {
      quizSet: {
        include: { questions: { orderBy: { orderIndex: 'asc' } } },
      },
      detectiveCase: true,
      participants: { orderBy: [{ score: 'desc' }, { correctCount: 'desc' }] },
      answers: true,
      errorReports: {
        include: { question: { select: { prompt: true, orderIndex: true } } },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!session) {
    res.status(404).json({ error: 'Không tìm thấy báo cáo phiên chơi.' });
    return;
  }
  if (session.hostTeacherId && session.hostTeacherId !== req.teacher!.teacherId) {
    res.status(403).json({ error: 'Bạn không có quyền xem báo cáo này.' });
    return;
  }

  const suspects = (session.detectiveCase.suspects as unknown as Suspect[]) || [];
  const culprit = suspects.find((s) => s.id === session.culpritId);
  const totalQ = session.quizSet.questions.length;
  const totalP = session.participants.length;

  const hardestQuestions = session.quizSet.questions
    .map((q, idx) => {
      const qAnswers = session.answers.filter((a) => a.questionId === q.id);
      const correctCount = qAnswers.filter((a) => a.isCorrect).length;
      const wrongCount = qAnswers.length - correctCount;
      const errorReportCount = session.errorReports.filter((r) => r.questionId === q.id).length;
      const accuracy = qAnswers.length > 0 ? Math.round((correctCount / qAnswers.length) * 100) : 0;
      return {
        questionId: q.id,
        questionNumber: idx + 1,
        prompt: q.prompt,
        type: q.type as any,
        correctCount,
        wrongCount,
        accuracy,
        errorReportCount,
      };
    })
    .sort((a, b) => a.accuracy - b.accuracy);

  const participants = session.participants.map((p) => {
    const accuracy = totalQ > 0 ? Math.round((p.correctCount / totalQ) * 100) : 0;
    return {
      id: p.id,
      displayName: p.displayName,
      teamName: p.teamName,
      score: p.score,
      correctCount: p.correctCount,
      wrongCount: p.wrongCount,
      accuracy,
      isStruckOut: p.isStruckOut,
      needsSupport: accuracy < 50 || p.isStruckOut,
      accusationCorrect: p.accusationCorrect,
      tabSwitchCount: p.tabSwitchCount,
      totalResponseTimeMs: p.totalResponseTimeMs,
    };
  });

  const averageAccuracy =
    totalP > 0 ? Math.round(participants.reduce((s, p) => s + p.accuracy, 0) / totalP) : 0;
  const averageScore =
    totalP > 0 ? Math.round(participants.reduce((s, p) => s + p.score, 0) / totalP) : 0;
  const solvedCaseCount = participants.filter((p) => p.accusationCorrect === true).length;

  const report: ReportData = {
    sessionId: session.id,
    roomCode: session.roomCode,
    quizTitle: session.quizSet.title,
    caseTitle: session.detectiveCase.title,
    mode: session.mode,
    culpritName: culprit?.name || 'Không rõ',
    status: session.status,
    createdAt: session.createdAt.toISOString(),
    finishedAt: session.finishedAt?.toISOString() ?? null,
    summary: {
      totalParticipants: totalP,
      totalQuestions: totalQ,
      averageAccuracy,
      averageScore,
      solvedCaseCount,
      totalErrorsReported: session.errorReports.length,
    },
    hardestQuestions,
    participants,
    tabSwitchLogs: participants
      .filter((p) => p.tabSwitchCount > 0)
      .map((p) => ({ displayName: p.displayName, tabSwitchCount: p.tabSwitchCount })),
    errorReports: session.errorReports.map((r) => ({
      id: r.id,
      questionId: r.questionId,
      questionNumber: (r.question.orderIndex ?? 0) + 1,
      questionPrompt: r.question.prompt,
      playerId: '',
      playerName: r.playerName,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
      resolved: r.resolved,
    })),
  };

  res.json({ report });
});

// Export CSV report
router.get('/sessions/:sessionId/csv', requireTeacher, async (req, res) => {
  const session = await prisma.gameSession.findUnique({
    where: { id: req.params.sessionId },
    include: {
      quizSet: { include: { _count: { select: { questions: true } } } },
      participants: { orderBy: [{ score: 'desc' }, { correctCount: 'desc' }] },
    },
  });
  if (!session || (session.hostTeacherId && session.hostTeacherId !== req.teacher!.teacherId)) {
    res.status(404).json({ error: 'Không tìm thấy phiên chơi.' });
    return;
  }
  const totalQ = session.quizSet._count.questions;
  const header = ['Hạng', 'Tên hiển thị', 'Đội', 'Điểm', 'Số câu đúng', 'Số câu sai', 'Tỷ lệ đúng (%)', 'Phá án', 'Số lần chuyển tab'];
  const rows = session.participants.map((p, idx) => [
    idx + 1,
    `"${(p.displayName || '').replace(/"/g, '""')}"`,
    `"${(p.teamName || '').replace(/"/g, '""')}"`,
    p.score,
    p.correctCount,
    p.wrongCount,
    totalQ > 0 ? Math.round((p.correctCount / totalQ) * 100) : 0,
    p.accusationCorrect === true ? 'Đúng' : p.accusationCorrect === false ? 'Sai' : 'Chưa đủ ĐK',
    p.tabSwitchCount,
  ]);
  const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="bao-cao-${session.roomCode}.csv"`);
  res.send(csv);
});

// Delete a single session (privacy control)
router.delete('/sessions/:sessionId', requireTeacher, async (req, res) => {
  const session = await prisma.gameSession.findUnique({ where: { id: req.params.sessionId } });
  if (!session || session.hostTeacherId !== req.teacher!.teacherId) {
    res.status(403).json({ error: 'Không có quyền xóa dữ liệu phiên chơi này.' });
    return;
  }
  await prisma.gameSession.delete({ where: { id: session.id } });
  res.json({ ok: true });
});

// Delete all class session data owned by teacher (privacy control)
router.delete('/all-class-data', requireTeacher, async (req, res) => {
  const result = await prisma.gameSession.deleteMany({
    where: { hostTeacherId: req.teacher!.teacherId },
  });
  res.json({ deletedCount: result.count });
});

export default router;

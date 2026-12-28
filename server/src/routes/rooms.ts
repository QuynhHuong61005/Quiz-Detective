import { Router } from 'express';
import { attachTeacherOptional } from '../middleware/auth';
import { roomManager } from '../services/roomManager';

const router = Router();

// Create a live game room (works for both logged-in teachers and Quick Host without login!)
router.post('/create', attachTeacherOptional, async (req, res) => {
  try {
    const { quizId, caseId, settings, isQuickHost } = req.body || {};
    if (!quizId) {
      res.status(400).json({ error: 'Vui lòng chọn bộ câu hỏi.' });
      return;
    }

    const hostHeader = req.get('x-forwarded-host') || req.get('host') || 'localhost:3001';
    const protoHeader = req.get('x-forwarded-proto') || req.protocol || 'http';
    const originHeader = req.get('origin');
    const baseUrl = originHeader && !originHeader.includes('undefined')
      ? originHeader
      : `${protoHeader}://${hostHeader}`;

    const { room, hostToken } = await roomManager.createRoom({
      quizId: String(quizId),
      caseId: caseId ? String(caseId) : undefined,
      hostTeacherId: req.teacher?.teacherId ?? null,
      isQuickHost: isQuickHost ?? !req.teacher,
      settings: settings || {},
      baseUrl,
    });

    res.status(201).json({
      roomCode: room.roomCode,
      sessionId: room.sessionId,
      hostToken,
      snapshot: roomManager.buildHostSnapshot(room),
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Không thể mở phòng chơi.' });
  }
});

// Check basic room info before student joins
router.get('/:roomCode/info', (req, res) => {
  const room = roomManager.getRoom(req.params.roomCode);
  if (!room) {
    res.status(404).json({ error: 'Không tìm thấy phòng chơi. Hãy kiểm tra lại mã phòng 6 ký tự.' });
    return;
  }
  res.json({
    roomCode: room.roomCode,
    quizTitle: room.quizTitle,
    caseTitle: room.caseData.title,
    mode: room.settings.mode,
    phase: room.phase,
    locked: room.settings.locked,
    allowLateJoin: room.settings.allowLateJoin,
    teams: room.teamDefs,
    playerCount: room.players.size,
  });
});

export default router;

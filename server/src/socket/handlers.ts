import type { Server, Socket } from 'socket.io';
import { roomManager, type ActiveRoom } from '../services/roomManager';

export function registerSocketHandlers(io: Server) {
  function broadcastRoom(room: ActiveRoom, opts?: { includeStatic?: boolean; onlyHost?: boolean }) {
    if (room.hostSocketId) {
      io.to(room.hostSocketId).emit('room:host_state', roomManager.buildHostSnapshot(room));
    }
    if (opts?.onlyHost) return;
    const includeStatic = opts?.includeStatic ?? true;
    for (const [token, sockId] of room.playerSockets.entries()) {
      const snap = roomManager.buildPlayerSnapshot(room, token, { includeStatic });
      if (snap) {
        io.to(sockId).emit('room:player_state', snap);
      }
    }
  }

  function sendPlayerState(room: ActiveRoom, participantToken: string, includeStatic = false) {
    const sockId = room.playerSockets.get(participantToken);
    if (!sockId) return;
    const snap = roomManager.buildPlayerSnapshot(room, participantToken, { includeStatic });
    if (snap) {
      io.to(sockId).emit('room:player_state', snap);
    }
  }

  function broadcastPeers(room: ActiveRoom) {
    if (room.hostSocketId) {
      io.to(room.hostSocketId).emit('room:peers', { peers: roomManager.getPeers(room, false) });
    }
    const studentPeers = roomManager.getPeers(room, true);
    for (const sockId of room.playerSockets.values()) {
      io.to(sockId).emit('room:peers', { peers: studentPeers });
    }
  }

  function broadcastPeersDelta(
    room: ActiveRoom,
    hostUpdated: ReturnType<typeof roomManager.getPeers>,
    studentUpdated: ReturnType<typeof roomManager.getPeers>,
  ) {
    if (room.hostSocketId) {
      io.to(room.hostSocketId).emit('room:peers_delta', { updated: hostUpdated });
    }
    if (studentUpdated.length > 0) {
      io.to(`room:${room.roomCode}:students`).emit('room:peers_delta', { updated: studentUpdated });
    }
  }

  roomManager.setOnChange(broadcastRoom);
  roomManager.setOnPlayerState(sendPlayerState);
  roomManager.setOnPeersChange(broadcastPeers);
  roomManager.setOnPeersDelta(broadcastPeersDelta);

  io.on('connection', (socket: Socket) => {
    socket.on('host:attach', (payload: { roomCode: string; hostToken: string }, cb) => {
      const room = roomManager.getRoom(payload?.roomCode || '');
      if (!room || room.hostToken !== payload?.hostToken) {
        cb?.({ ok: false, error: 'Phiên điều khiển giáo viên không hợp lệ hoặc phòng đã đóng.' });
        return;
      }
      room.hostSocketId = socket.id;
      socket.join(`room:${room.roomCode}`);
      cb?.({ ok: true, snapshot: roomManager.buildHostSnapshot(room) });
    });

    socket.on(
      'player:join',
      async (
        payload: {
          roomCode: string;
          displayName: string;
          avatarId?: string;
          participantToken?: string;
          teamId?: string | null;
          detectiveCode?: string | null;
        },
        cb,
      ) => {
        try {
          const { room, player, reconnected } = await roomManager.joinPlayer({
            roomCode: payload.roomCode,
            displayName: payload.displayName,
            avatarId: payload.avatarId,
            participantToken: payload.participantToken,
            teamId: payload.teamId,
            detectiveCode: payload.detectiveCode,
            socketId: socket.id,
          });
          socket.join(`room:${room.roomCode}`);
          socket.join(`room:${room.roomCode}:students`);
          socket.data.roomCode = room.roomCode;
          socket.data.participantToken = player.participantToken;
          const snapshot = roomManager.buildPlayerSnapshot(room, player.participantToken, { includeStatic: true });
          cb?.({ ok: true, reconnected, participantToken: player.participantToken, snapshot });
        } catch (err: any) {
          cb?.({ ok: false, error: err?.message || 'Không thể vào phòng chơi.' });
        }
      },
    );

    const withHost = (
      payload: { roomCode: string; hostToken: string },
      cb: any,
      fn: (room: ActiveRoom) => void | Promise<void>,
    ) => {
      const room = roomManager.getRoom(payload?.roomCode || '');
      if (!room || room.hostToken !== payload?.hostToken) {
        cb?.({ ok: false, error: 'Không có quyền điều khiển phòng này.' });
        return;
      }
      Promise.resolve(fn(room))
        .then(() => cb?.({ ok: true }))
        .catch((err) => cb?.({ ok: false, error: err?.message || 'Thao tác thất bại.' }));
    };

    socket.on('host:start_intro', (payload, cb) =>
      withHost(payload, cb, (room) => roomManager.startIntro(room.roomCode)),
    );
    socket.on('host:start_exploration', (payload, cb) =>
      withHost(payload, cb, (room) => roomManager.startExploration(room.roomCode)),
    );
    socket.on('host:next_question', (payload, cb) =>
      withHost(payload, cb, (room) => roomManager.startNextQuestion(room.roomCode)),
    );
    socket.on('host:reveal', (payload, cb) =>
      withHost(payload, cb, (room) => roomManager.revealCurrentQuestion(room.roomCode)),
    );
    socket.on('host:toggle_pause', (payload, cb) =>
      withHost(payload, cb, (room) => roomManager.pauseOrResume(room.roomCode)),
    );
    socket.on('host:add_time', (payload, cb) =>
      withHost(payload, cb, (room) => roomManager.addTimeAll(room.roomCode, payload.seconds ?? 15)),
    );
    socket.on('host:start_accusation', (payload, cb) =>
      withHost(payload, cb, (room) => roomManager.startAccusation(room.roomCode)),
    );
    socket.on('host:finish', (payload, cb) =>
      withHost(payload, cb, (room) => roomManager.finishGame(room.roomCode)),
    );
    socket.on('host:update_settings', (payload, cb) =>
      withHost(payload, cb, (room) => roomManager.updateSettings(room.roomCode, payload.settings || {})),
    );
    socket.on('host:player_extra_time', (payload, cb) =>
      withHost(payload, cb, (room) =>
        roomManager.togglePlayerExtraTime(room.roomCode, payload.playerId, Boolean(payload.enabled)),
      ),
    );
    socket.on('host:approve_player', (payload, cb) =>
      withHost(payload, cb, (room) =>
        roomManager.approvePlayer(room.roomCode, payload.playerId, Boolean(payload.approved)),
      ),
    );
    socket.on('host:rename_player', (payload, cb) =>
      withHost(payload, cb, (room) =>
        roomManager.renamePlayer(room.roomCode, payload.playerId, payload.newName),
      ),
    );
    socket.on('host:kick_player', (payload, cb) =>
      withHost(payload, cb, async (room) => {
        const kickedSocketId = await roomManager.kickPlayer(room.roomCode, payload.playerId);
        if (kickedSocketId) {
          io.to(kickedSocketId).emit('player:kicked', {
            message: 'Giáo viên đã mời bạn ra khỏi phòng chơi.',
          });
        }
      }),
    );
    socket.on('host:fix_question_and_regrade', (payload, cb) =>
      withHost(payload, cb, (room) =>
        roomManager.fixQuestionAndRegrade({
          roomCode: room.roomCode,
          questionId: payload.questionId,
          correctAnswer: payload.correctAnswer,
          explanation: payload.explanation,
          prompt: payload.prompt,
        }),
      ),
    );

    // 2D Exploration Player Events
    socket.on('player:move', (payload: { roomCode: string; participantToken: string; x: number; y: number }) => {
      if (payload?.roomCode && payload?.participantToken) {
        roomManager.movePlayer(payload.roomCode, payload.participantToken, payload.x, payload.y);
      }
    });

    socket.on('player:open_hotspot', (payload, cb) => {
      const res = roomManager.openHotspot(
        payload.roomCode,
        payload.participantToken,
        payload.hotspotId,
      );
      cb?.(res);
    });

    socket.on('player:answer_hotspot', async (payload, cb) => {
      try {
        const res = await roomManager.answerHotspot(
          payload.roomCode,
          payload.participantToken,
          payload.hotspotId,
          payload.answer,
          payload.responseTimeMs,
        );
        cb?.(res);
      } catch (err: any) {
        cb?.({ ok: false, error: err?.message || 'Gửi câu trả lời thất bại.' });
      }
    });

    socket.on('player:timeout_hotspot', (payload, cb) => {
      const res = roomManager.timeoutHotspot(
        payload.roomCode,
        payload.participantToken,
        payload.hotspotId,
      );
      cb?.(res);
    });

    socket.on('player:collect_key', (payload, cb) => {
      const res = roomManager.collectKey(
        payload.roomCode,
        payload.participantToken,
        payload.keySpotId,
      );
      cb?.(res);
    });

    socket.on('player:unlock_hotspot', (payload, cb) => {
      const res = roomManager.unlockHotspotWithKey(
        payload.roomCode,
        payload.participantToken,
        payload.hotspotId,
      );
      cb?.(res);
    });

    // Classic & Shared Player Events
    socket.on('player:submit_answer', async (payload, cb) => {
      try {
        const res = await roomManager.submitAnswer(
          payload.roomCode,
          payload.participantToken,
          payload.answer,
        );
        cb?.({ ok: res.accepted, earlyReveal: res.earlyReveal });
      } catch (err: any) {
        cb?.({ ok: false, error: err?.message || 'Gửi câu trả lời thất bại.' });
      }
    });

    socket.on('player:use_magnifier', (payload, cb) => {
      try {
        const hint = roomManager.useMagnifier(
          payload.roomCode,
          payload.participantToken,
          payload.questionId,
        );
        cb?.({ ok: true, hint });
      } catch (err: any) {
        cb?.({ ok: false, error: err?.message || 'Không thể dùng Kính lúp.' });
      }
    });

    socket.on('player:submit_accusation', async (payload, cb) => {
      try {
        const res = await roomManager.submitAccusation(
          payload.roomCode,
          payload.participantToken,
          payload.suspectId,
          payload.evidenceId,
        );
        cb?.({ ok: res.accepted, ...res });
      } catch (err: any) {
        cb?.({ ok: false, error: err?.message || 'Không thể gửi buộc tội.' });
      }
    });

    socket.on('player:tab_switch', (payload, cb) => {
      if (payload?.roomCode && payload?.participantToken) {
        const result = roomManager.recordTabSwitch(payload.roomCode, payload.participantToken);
        cb?.(result ? { ok: true, ...result } : { ok: false });
      }
    });

    socket.on('player:report_error', async (payload, cb) => {
      try {
        await roomManager.reportQuestionError(
          payload.roomCode,
          payload.participantToken,
          payload.questionId,
          payload.note || 'Nghi ngờ sai đáp án',
        );
        cb?.({ ok: true });
      } catch {
        cb?.({ ok: false });
      }
    });

    socket.on('disconnect', () => {
      roomManager.markDisconnected(socket.id);
    });
  });
}

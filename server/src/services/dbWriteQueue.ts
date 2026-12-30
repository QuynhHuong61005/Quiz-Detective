import { prisma } from '../db';

export interface PendingAnswerWrite {
  sessionId: string;
  participantId: string;
  questionId: string;
  submittedAnswer: any;
  isCorrect: boolean;
  responseTimeMs: number;
  pointsEarned: number;
  speedBonus: number;
  clueIdUnlocked: string | null;
  usedMagnifier: boolean;
}

export interface PendingParticipantWrite {
  sessionId: string;
  participantId: string;
  data: Record<string, any>;
}

const DEFAULT_FLUSH_MS = 800;
const MAX_CONCURRENCY = 5;

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx]);
    }
  });
  await Promise.all(workers);
}

/**
 * Deduplicating background write queue for high-frequency gameplay updates
 * (answers, participant scores, tab switches). Prevents Render Free PostgreSQL
 * connection pool saturation when 50 players answer concurrently.
 */
export class DbWriteQueue {
  private answers = new Map<string, PendingAnswerWrite>();
  private participants = new Map<string, PendingParticipantWrite>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private flushing: Promise<void> | null = null;
  private readonly flushMs: number;
  private readonly answerWriter: (item: PendingAnswerWrite) => Promise<void>;
  private readonly participantWriter: (item: PendingParticipantWrite) => Promise<void>;

  constructor(options?: {
    flushMs?: number;
    answerWriter?: (item: PendingAnswerWrite) => Promise<void>;
    participantWriter?: (item: PendingParticipantWrite) => Promise<void>;
  }) {
    this.flushMs = options?.flushMs ?? DEFAULT_FLUSH_MS;
    this.answerWriter =
      options?.answerWriter ??
      (async (item) => {
        await prisma.participantAnswer.upsert({
          where: {
            participantId_questionId: {
              participantId: item.participantId,
              questionId: item.questionId,
            },
          },
          update: {
            submittedAnswer: item.submittedAnswer,
            isCorrect: item.isCorrect,
            responseTimeMs: item.responseTimeMs,
            pointsEarned: item.pointsEarned,
            speedBonus: item.speedBonus,
            clueIdUnlocked: item.clueIdUnlocked,
            usedMagnifier: item.usedMagnifier,
          },
          create: {
            sessionId: item.sessionId,
            participantId: item.participantId,
            questionId: item.questionId,
            submittedAnswer: item.submittedAnswer,
            isCorrect: item.isCorrect,
            responseTimeMs: item.responseTimeMs,
            pointsEarned: item.pointsEarned,
            speedBonus: item.speedBonus,
            clueIdUnlocked: item.clueIdUnlocked,
            usedMagnifier: item.usedMagnifier,
          },
        });
      });

    this.participantWriter =
      options?.participantWriter ??
      (async (item) => {
        await prisma.sessionParticipant.update({
          where: { id: item.participantId },
          data: item.data,
        });
      });
  }

  private ensureTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.answers.size === 0 && this.participants.size === 0) {
        this.stopTimer();
        return;
      }
      this.flush().catch((err) => {
        console.error('[DbWriteQueue] background flush failed:', err?.message || err);
      });
    }, this.flushMs);
    if (typeof (this.timer as any).unref === 'function') {
      (this.timer as any).unref();
    }
  }

  private stopTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  enqueueAnswer(item: PendingAnswerWrite) {
    const key = `${item.participantId}:${item.questionId}`;
    this.answers.set(key, item);
    this.ensureTimer();
  }

  enqueueParticipant(sessionId: string, participantId: string, partialData: Record<string, any>) {
    const existing = this.participants.get(participantId);
    if (existing) {
      existing.data = { ...existing.data, ...partialData };
    } else {
      this.participants.set(participantId, {
        sessionId,
        participantId,
        data: { ...partialData },
      });
    }
    this.ensureTimer();
  }

  getPendingCount(): { answers: number; participants: number } {
    return {
      answers: this.answers.size,
      participants: this.participants.size,
    };
  }

  async flush(sessionId?: string): Promise<void> {
    if (this.flushing) {
      await this.flushing;
      // Drain anything enqueued while the previous flush was running
      if (this.hasPending(sessionId)) {
        return this.flush(sessionId);
      }
      return;
    }

    const answerBatch: PendingAnswerWrite[] = [];
    for (const [key, item] of this.answers.entries()) {
      if (!sessionId || item.sessionId === sessionId) {
        answerBatch.push(item);
        this.answers.delete(key);
      }
    }

    const participantBatch: PendingParticipantWrite[] = [];
    for (const [key, item] of this.participants.entries()) {
      if (!sessionId || item.sessionId === sessionId) {
        participantBatch.push(item);
        this.participants.delete(key);
      }
    }

    if (answerBatch.length === 0 && participantBatch.length === 0) {
      return;
    }

    const work = (async () => {
      await runWithConcurrency(answerBatch, MAX_CONCURRENCY, async (item) => {
        try {
          await this.answerWriter(item);
        } catch (err: any) {
          console.error('[DbWriteQueue] answer write error:', err?.message || err);
        }
      });

      await runWithConcurrency(participantBatch, MAX_CONCURRENCY, async (item) => {
        try {
          await this.participantWriter(item);
        } catch (err: any) {
          console.error('[DbWriteQueue] participant write error:', err?.message || err);
        }
      });
    })();

    this.flushing = work;
    try {
      await work;
    } finally {
      this.flushing = null;
      if (this.answers.size === 0 && this.participants.size === 0) {
        this.stopTimer();
      }
    }
  }

  private hasPending(sessionId?: string): boolean {
    if (!sessionId) return this.answers.size > 0 || this.participants.size > 0;
    for (const item of this.answers.values()) {
      if (item.sessionId === sessionId) return true;
    }
    for (const item of this.participants.values()) {
      if (item.sessionId === sessionId) return true;
    }
    return false;
  }

  dispose() {
    this.stopTimer();
    this.answers.clear();
    this.participants.clear();
  }
}

export const dbWriteQueue = new DbWriteQueue();

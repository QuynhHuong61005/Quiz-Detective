import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { attachTeacherOptional, requireTeacher } from '../middleware/auth';
import { validateQuestions } from '../../../shared/validation';
import type { QuestionData } from '../../../shared/types';

const router = Router();

const questionSchema = z.object({
  id: z.string().optional(),
  type: z.enum(['SINGLE_CHOICE', 'MULTI_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'ORDERING']),
  prompt: z.string(),
  options: z.array(z.object({ id: z.string(), text: z.string() })).default([]),
  correctAnswer: z.union([z.string(), z.array(z.string())]),
  ignoreDiacritics: z.boolean().optional().default(true),
  timeLimitSec: z.number().int().min(5).max(300).nullable().optional(),
  explanation: z.string().optional().default(''),
  hintText: z.string().optional().default(''),
  isCalculation: z.boolean().optional().default(false),
  imageUrl: z.string().nullable().optional(),
  source: z.string().optional().default('MANUAL'),
  aiReviewed: z.boolean().optional().default(true),
});

const quizPayloadSchema = z.object({
  title: z.string().min(2, 'Vui lòng nhập tên bộ câu hỏi.'),
  description: z.string().optional().default(''),
  subject: z.string().optional().default('Tổng hợp'),
  grade: z.string().optional().default('Tất cả'),
  topic: z.string().optional().default('Ôn tập chung'),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional().default('MEDIUM'),
  isPublic: z.boolean().optional().default(false),
  questions: z.array(questionSchema).min(1, 'Cần ít nhất 1 câu hỏi trong bộ đề.'),
});

function serializeQuizMeta(q: any) {
  return {
    id: q.id,
    title: q.title,
    description: q.description,
    subject: q.subject,
    grade: q.grade,
    topic: q.topic,
    difficulty: q.difficulty,
    isBuiltin: q.isBuiltin,
    isPublic: q.isPublic,
    cloneCount: q.cloneCount,
    teacherId: q.teacherId,
    teacherName: q.teacher?.name || (q.isBuiltin ? 'Kho dự phòng Phòng Thám Tử' : 'Giáo viên'),
    questionCount: q._count?.questions ?? q.questions?.length ?? 0,
    createdAt: q.createdAt,
    updatedAt: q.updatedAt,
  };
}

// List quizzes: scope=builtin | community | mine | all
router.get('/', attachTeacherOptional, async (req, res) => {
  const scope = String(req.query.scope || 'builtin');
  const subject = String(req.query.subject || '').trim();
  const grade = String(req.query.grade || '').trim();
  const topic = String(req.query.topic || '').trim();
  const difficulty = String(req.query.difficulty || '').trim();
  const q = String(req.query.q || '').trim();

  const where: any = {};

  if (scope === 'builtin') {
    where.isBuiltin = true;
  } else if (scope === 'community') {
    where.isPublic = true;
    where.isBuiltin = false;
  } else if (scope === 'mine') {
    if (!req.teacher) {
      res.json({ quizzes: [] });
      return;
    }
    where.teacherId = req.teacher.teacherId;
    where.isBuiltin = false;
  } else {
    where.OR = [
      { isBuiltin: true },
      { isPublic: true },
      ...(req.teacher ? [{ teacherId: req.teacher.teacherId }] : []),
    ];
  }

  if (subject && subject !== 'Tất cả') where.subject = subject;
  if (grade && grade !== 'Tất cả') where.grade = { contains: grade, mode: 'insensitive' };
  if (topic) where.topic = { contains: topic, mode: 'insensitive' };
  if (difficulty && difficulty !== 'Tất cả') where.difficulty = difficulty;
  if (q) {
    where.AND = [
      ...(where.AND || []),
      {
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
          { topic: { contains: q, mode: 'insensitive' } },
        ],
      },
    ];
  }

  const quizzes = await prisma.quizSet.findMany({
    where,
    include: {
      teacher: { select: { name: true } },
      _count: { select: { questions: true } },
    },
    orderBy: [{ isBuiltin: 'desc' }, { updatedAt: 'desc' }],
  });

  res.json({ quizzes: quizzes.map(serializeQuizMeta) });
});

// Get single quiz set with questions
router.get('/:id', attachTeacherOptional, async (req, res) => {
  const quiz = await prisma.quizSet.findUnique({
    where: { id: req.params.id },
    include: {
      teacher: { select: { name: true } },
      questions: { orderBy: { orderIndex: 'asc' } },
    },
  });
  if (!quiz) {
    res.status(404).json({ error: 'Không tìm thấy bộ câu hỏi.' });
    return;
  }
  const canRead =
    quiz.isBuiltin || quiz.isPublic || (req.teacher && quiz.teacherId === req.teacher.teacherId);
  if (!canRead) {
    res.status(403).json({ error: 'Bạn không có quyền xem bộ câu hỏi riêng tư này.' });
    return;
  }

  res.json({
    quiz: {
      ...serializeQuizMeta(quiz),
      questions: quiz.questions,
    },
  });
});

// Create quiz set (allows quick guest creation if not logged in only when isPublic=false, or requires teacher for permanent library)
router.post('/', attachTeacherOptional, async (req, res) => {
  const parsed = quizPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu bộ đề không hợp lệ.' });
    return;
  }

  const issues = validateQuestions(parsed.data.questions as QuestionData[]);
  const hardErrors = issues.filter((i) => i.severity === 'error');
  if (hardErrors.length > 0 && req.body.allowErrors !== true) {
    res.status(400).json({
      error: `Có ${hardErrors.length} lỗi trong bộ câu hỏi cần sửa trước khi lưu.`,
      issues,
    });
    return;
  }

  const created = await prisma.quizSet.create({
    data: {
      title: parsed.data.title.trim(),
      description: parsed.data.description.trim(),
      subject: parsed.data.subject,
      grade: parsed.data.grade,
      topic: parsed.data.topic,
      difficulty: parsed.data.difficulty,
      isBuiltin: false,
      isPublic: req.teacher ? parsed.data.isPublic : false,
      teacherId: req.teacher?.teacherId ?? null,
      questions: {
        create: parsed.data.questions.map((q, idx) => ({
          type: q.type,
          prompt: q.prompt,
          options: q.options as any,
          correctAnswer: q.correctAnswer as any,
          ignoreDiacritics: q.ignoreDiacritics ?? true,
          timeLimitSec: q.timeLimitSec ?? null,
          explanation: q.explanation ?? '',
          hintText: q.hintText ?? '',
          isCalculation: q.isCalculation ?? false,
          imageUrl: q.imageUrl ?? null,
          source: q.source ?? 'MANUAL',
          aiReviewed: q.aiReviewed ?? true,
          orderIndex: idx,
        })),
      },
    },
    include: {
      teacher: { select: { name: true } },
      questions: { orderBy: { orderIndex: 'asc' } },
    },
  });

  res.status(201).json({
    quiz: {
      ...serializeQuizMeta(created),
      questions: created.questions,
    },
    issues,
  });
});

// Update quiz set
router.put('/:id', requireTeacher, async (req, res) => {
  const existing = await prisma.quizSet.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    res.status(404).json({ error: 'Không tìm thấy bộ câu hỏi.' });
    return;
  }
  if (existing.isBuiltin || existing.teacherId !== req.teacher!.teacherId) {
    res.status(403).json({ error: 'Bạn chỉ có thể sửa bộ câu hỏi do mình tạo.' });
    return;
  }

  const parsed = quizPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' });
    return;
  }

  const issues = validateQuestions(parsed.data.questions as QuestionData[]);
  const hardErrors = issues.filter((i) => i.severity === 'error');
  if (hardErrors.length > 0) {
    res.status(400).json({
      error: `Có ${hardErrors.length} lỗi trong bộ câu hỏi cần sửa trước khi lưu.`,
      issues,
    });
    return;
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.question.deleteMany({ where: { quizSetId: existing.id } });
    return tx.quizSet.update({
      where: { id: existing.id },
      data: {
        title: parsed.data.title.trim(),
        description: parsed.data.description.trim(),
        subject: parsed.data.subject,
        grade: parsed.data.grade,
        topic: parsed.data.topic,
        difficulty: parsed.data.difficulty,
        isPublic: parsed.data.isPublic,
        questions: {
          create: parsed.data.questions.map((q, idx) => ({
            type: q.type,
            prompt: q.prompt,
            options: q.options as any,
            correctAnswer: q.correctAnswer as any,
            ignoreDiacritics: q.ignoreDiacritics ?? true,
            timeLimitSec: q.timeLimitSec ?? null,
            explanation: q.explanation ?? '',
            hintText: q.hintText ?? '',
            isCalculation: q.isCalculation ?? false,
            imageUrl: q.imageUrl ?? null,
            source: q.source ?? 'MANUAL',
            aiReviewed: q.aiReviewed ?? true,
            orderIndex: idx,
          })),
        },
      },
      include: {
        teacher: { select: { name: true } },
        questions: { orderBy: { orderIndex: 'asc' } },
      },
    });
  });

  res.json({
    quiz: {
      ...serializeQuizMeta(updated),
      questions: updated.questions,
    },
    issues,
  });
});

// Toggle share public/private
router.patch('/:id/share', requireTeacher, async (req, res) => {
  const existing = await prisma.quizSet.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.isBuiltin || existing.teacherId !== req.teacher!.teacherId) {
    res.status(403).json({ error: 'Không có quyền thay đổi trạng thái chia sẻ.' });
    return;
  }
  const updated = await prisma.quizSet.update({
    where: { id: existing.id },
    data: { isPublic: Boolean(req.body.isPublic) },
  });
  res.json({ isPublic: updated.isPublic });
});

// Clone a built-in or community quiz into teacher's library
router.post('/:id/clone', requireTeacher, async (req, res) => {
  const source = await prisma.quizSet.findUnique({
    where: { id: req.params.id },
    include: { questions: { orderBy: { orderIndex: 'asc' } } },
  });
  if (!source) {
    res.status(404).json({ error: 'Không tìm thấy bộ câu hỏi.' });
    return;
  }
  if (!source.isBuiltin && !source.isPublic && source.teacherId !== req.teacher!.teacherId) {
    res.status(403).json({ error: 'Bộ câu hỏi này đang ở chế độ riêng tư.' });
    return;
  }

  const cloned = await prisma.$transaction(async (tx) => {
    await tx.quizSet.update({
      where: { id: source.id },
      data: { cloneCount: { increment: 1 } },
    });
    return tx.quizSet.create({
      data: {
        title: `${source.title} (Bản sao)`,
        description: source.description,
        subject: source.subject,
        grade: source.grade,
        topic: source.topic,
        difficulty: source.difficulty,
        isBuiltin: false,
        isPublic: false,
        teacherId: req.teacher!.teacherId,
        questions: {
          create: source.questions.map((q, idx) => ({
            type: q.type,
            prompt: q.prompt,
            options: q.options as any,
            correctAnswer: q.correctAnswer as any,
            ignoreDiacritics: q.ignoreDiacritics,
            timeLimitSec: q.timeLimitSec,
            explanation: q.explanation,
            hintText: q.hintText,
            isCalculation: q.isCalculation,
            imageUrl: q.imageUrl,
            source: q.source,
            aiReviewed: q.aiReviewed,
            orderIndex: idx,
          })),
        },
      },
      include: {
        teacher: { select: { name: true } },
        _count: { select: { questions: true } },
      },
    });
  });

  res.status(201).json({ quiz: serializeQuizMeta(cloned) });
});

// Delete quiz set
router.delete('/:id', requireTeacher, async (req, res) => {
  const existing = await prisma.quizSet.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.isBuiltin || existing.teacherId !== req.teacher!.teacherId) {
    res.status(403).json({ error: 'Bạn chỉ có thể xóa bộ câu hỏi do mình tạo.' });
    return;
  }
  await prisma.quizSet.delete({ where: { id: existing.id } });
  res.json({ ok: true });
});

export default router;

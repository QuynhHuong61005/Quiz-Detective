import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { SEED_CASES } from './seedData/cases';
import { ENGLISH_QUIZZES } from './seedData/englishQuestions';
import { MATH_QUIZZES } from './seedData/mathQuestions';
import { HISTORY_LIFE_QUIZZES } from './seedData/historyLifeQuestions';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Đang nạp dữ liệu mẫu cho Phòng Thám Tử...');

  // 1. Sample teacher account
  const passwordHash = await bcrypt.hash('ThamTu123!', 10);
  const teacher = await prisma.teacher.upsert({
    where: { email: 'giaovien@phongthamtu.vn' },
    update: {},
    create: {
      email: 'giaovien@phongthamtu.vn',
      passwordHash,
      name: 'Cô Nguyễn Minh Anh',
      school: 'Trường THCS Phòng Thám Tử',
    },
  });
  console.log(`✅ Tài khoản giáo viên mẫu: ${teacher.email}`);

  // 2. Seed 4 murder mystery cases (with 2D map metadata)
  for (const c of SEED_CASES) {
    const metadata = {
      victimName: c.victimName,
      victimRole: c.victimRole,
      crimeTime: c.crimeTime,
      crimeLocation: c.crimeLocation,
      introScript: c.introScript,
      mapWidth: c.mapWidth,
      mapHeight: c.mapHeight,
      rooms: c.rooms,
      hotspots: c.hotspots,
      keySpots: c.keySpots,
      accusationDesk: c.accusationDesk,
      spawnPoint: c.spawnPoint,
    };
    await prisma.detectiveCase.upsert({
      where: { slug: c.slug },
      update: {
        title: c.title,
        theme: c.theme,
        summary: c.summary,
        introStory: c.introStory,
        resolutionTemplate: c.resolutionTemplate,
        accentColor: c.accentColor,
        attributes: c.attributes as any,
        suspects: c.suspects as any,
        metadata: metadata as any,
      },
      create: {
        slug: c.slug,
        title: c.title,
        theme: c.theme,
        summary: c.summary,
        introStory: c.introStory,
        resolutionTemplate: c.resolutionTemplate,
        accentColor: c.accentColor,
        attributes: c.attributes as any,
        suspects: c.suspects as any,
        metadata: metadata as any,
      },
    });
  }
  console.log(`✅ Đã nạp ${SEED_CASES.length} vụ án thám tử 2.0.`);

  // 3. Seed built-in quiz bank (~150 questions across 3 subjects)
  const allQuizzes = [...ENGLISH_QUIZZES, ...MATH_QUIZZES, ...HISTORY_LIFE_QUIZZES];
  let totalQuestions = 0;

  for (const qz of allQuizzes) {
    const existing = await prisma.quizSet.findFirst({
      where: { title: qz.title, isBuiltin: true },
    });
    if (existing) {
      totalQuestions += await prisma.question.count({ where: { quizSetId: existing.id } });
      continue;
    }

    await prisma.quizSet.create({
      data: {
        title: qz.title,
        description: qz.description,
        subject: qz.subject,
        grade: qz.grade,
        topic: qz.topic,
        difficulty: qz.difficulty,
        isBuiltin: true,
        isPublic: true,
        teacherId: teacher.id,
        questions: {
          create: qz.questions.map((q, idx) => ({
            type: q.type,
            prompt: q.prompt,
            options: q.options as any,
            correctAnswer: q.correctAnswer as any,
            ignoreDiacritics: q.ignoreDiacritics ?? true,
            timeLimitSec: q.timeLimitSec ?? null,
            explanation: q.explanation ?? '',
            hintText: q.hintText ?? '',
            isCalculation: q.isCalculation ?? false,
            source: 'BUILTIN',
            aiReviewed: true,
            orderIndex: idx,
          })),
        },
      },
    });
    totalQuestions += qz.questions.length;
  }

  console.log(`✅ Đã nạp ${allQuizzes.length} bộ đề dự phòng (${totalQuestions} câu hỏi).`);
}

main()
  .catch((err) => {
    console.error('❌ Lỗi seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

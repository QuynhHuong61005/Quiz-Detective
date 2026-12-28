import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db';
import { config } from '../config';
import { requireTeacher, signTeacherToken } from '../middleware/auth';

const router = Router();

const registerSchema = z.object({
  email: z.string().email('Email không hợp lệ.'),
  password: z.string().min(6, 'Mật khẩu tối thiểu 6 ký tự.'),
  name: z.string().min(2, 'Vui lòng nhập họ tên.'),
  school: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email('Email không hợp lệ.'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu.'),
});

function setAuthCookie(res: any, token: string) {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: 14 * 24 * 60 * 60 * 1000,
  });
}

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const exists = await prisma.teacher.findUnique({ where: { email } });
  if (exists) {
    res.status(409).json({ error: 'Email này đã được đăng ký.' });
    return;
  }
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const teacher = await prisma.teacher.create({
    data: {
      email,
      passwordHash,
      name: parsed.data.name.trim(),
      school: parsed.data.school?.trim() || null,
    },
    select: { id: true, email: true, name: true, school: true, createdAt: true },
  });

  const token = signTeacherToken({
    teacherId: teacher.id,
    email: teacher.email,
    name: teacher.name,
  });
  setAuthCookie(res, token);
  res.status(201).json({ teacher, token });
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const teacher = await prisma.teacher.findUnique({ where: { email } });
  if (!teacher) {
    res.status(401).json({ error: 'Email hoặc mật khẩu không đúng.' });
    return;
  }
  const ok = await bcrypt.compare(parsed.data.password, teacher.passwordHash);
  if (!ok) {
    res.status(401).json({ error: 'Email hoặc mật khẩu không đúng.' });
    return;
  }
  const token = signTeacherToken({
    teacherId: teacher.id,
    email: teacher.email,
    name: teacher.name,
  });
  setAuthCookie(res, token);
  res.json({
    teacher: {
      id: teacher.id,
      email: teacher.email,
      name: teacher.name,
      school: teacher.school,
      createdAt: teacher.createdAt,
    },
    token,
  });
});

router.post('/logout', (_req, res) => {
  res.clearCookie(config.cookieName);
  res.json({ ok: true });
});

router.get('/me', requireTeacher, async (req, res) => {
  const teacher = await prisma.teacher.findUnique({
    where: { id: req.teacher!.teacherId },
    select: { id: true, email: true, name: true, school: true, createdAt: true },
  });
  if (!teacher) {
    res.status(401).json({ error: 'Tài khoản không tồn tại.' });
    return;
  }
  res.json({ teacher });
});

export default router;

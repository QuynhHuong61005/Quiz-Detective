import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';

export interface AuthTeacherPayload {
  teacherId: string;
  email: string;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      teacher?: AuthTeacherPayload;
    }
  }
}

export function signTeacherToken(payload: AuthTeacherPayload): string {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '14d' });
}

export function verifyTeacherToken(token: string): AuthTeacherPayload | null {
  try {
    return jwt.verify(token, config.jwtSecret) as AuthTeacherPayload;
  } catch {
    return null;
  }
}

export function extractToken(req: Request): string | null {
  const cookieToken = req.cookies?.[config.cookieName];
  if (cookieToken && typeof cookieToken === 'string') return cookieToken;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function attachTeacherOptional(req: Request, _res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (token) {
    const payload = verifyTeacherToken(token);
    if (payload) req.teacher = payload;
  }
  next();
}

export function requireTeacher(req: Request, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Vui lòng đăng nhập tài khoản giáo viên.' });
    return;
  }
  const payload = verifyTeacherToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
    return;
  }
  req.teacher = payload;
  next();
}

import 'express-async-errors';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { Server } from 'socket.io';
import { config } from './config';
import { prisma } from './db';
import authRoutes from './routes/auth';
import casesRoutes from './routes/cases';
import quizzesRoutes from './routes/quizzes';
import importsRoutes from './routes/imports';
import detectivesRoutes from './routes/detectives';
import soloRoutes from './routes/solo';
import reportsRoutes from './routes/reports';
import roomsRoutes from './routes/rooms';
import { registerSocketHandlers } from './socket/handlers';
import { roomManager } from './services/roomManager';

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: config.isProd ? true : [config.clientUrl, 'http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true,
  },
  pingTimeout: 25000,
  pingInterval: 10000,
});

app.use(
  cors({
    origin: config.isProd ? true : [config.clientUrl, 'http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true,
  }),
);
app.use(express.json({ limit: '5mb' }));
app.use(cookieParser());

// Health endpoint for Render & monitoring
app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'ok',
      db: 'connected',
      activeRooms: roomManager.listRoomCount(),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(503).json({
      status: 'degraded',
      db: 'disconnected',
      error: err?.message,
    });
  }
});

// REST API routes
app.use('/api/auth', authRoutes);
app.use('/api/cases', casesRoutes);
app.use('/api/quizzes', quizzesRoutes);
app.use('/api/imports', importsRoutes);
app.use('/api/detectives', detectivesRoutes);
app.use('/api/solo', soloRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/rooms', roomsRoutes);

// Socket.IO realtime engine
registerSocketHandlers(io);

// Serve built frontend in production (single Render Web Service)
const candidateClientDists = [
  path.resolve(process.cwd(), 'client/dist'),
  path.resolve(__dirname, '../../../../client/dist'),
];
const clientDist = candidateClientDists.find((p) => fs.existsSync(path.join(p, 'index.html')));

if (clientDist) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
      next();
      return;
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.json({
      name: 'Phòng Thám Tử API',
      status: 'running',
      note: 'Client chưa build. Chạy `npm run build` hoặc truy cập http://localhost:5173 trong chế độ dev.',
    });
  });
}

// Global error handler
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Server Error]', err);
  const code = err?.code || err?.errorCode;
  const msg = String(err?.message || '');

  if (code === 'P1000' || msg.includes('Authentication failed against database server')) {
    res.status(503).json({
      error: 'Sai tài khoản/mật khẩu PostgreSQL trong file .env (DATABASE_URL). Vui lòng kiểm tra lại cấu hình database.',
      code: 'DB_AUTH_FAILED',
    });
    return;
  }
  if (code === 'P1001' || code === 'P1002' || msg.includes("Can't reach database server")) {
    res.status(503).json({
      error: 'Không thể kết nối tới PostgreSQL. Hãy đảm bảo dịch vụ PostgreSQL đang chạy.',
      code: 'DB_UNREACHABLE',
    });
    return;
  }
  if (code === 'P1003' || msg.includes('does not exist on the database server')) {
    res.status(503).json({
      error: 'Database chưa được tạo. Hãy tạo database "phong_tham_tu" rồi chạy npx prisma db push.',
      code: 'DB_NOT_FOUND',
    });
    return;
  }
  if (code === 'P2021' || msg.includes('does not exist in the current database')) {
    res.status(503).json({
      error: 'Bảng dữ liệu chưa được khởi tạo. Vui lòng chạy: npx prisma db push && npm run db:seed',
      code: 'DB_SCHEMA_MISSING',
    });
    return;
  }

  res.status(500).json({ error: msg || 'Đã xảy ra lỗi máy chủ.' });
});

if (require.main === module) {
  server.listen(config.port, () => {
    console.log(`🕵️ Phòng Thám Tử đang chạy tại http://localhost:${config.port} (${config.nodeEnv})`);
  });
}

export { app, server, io };

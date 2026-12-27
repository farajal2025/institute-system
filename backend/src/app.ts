import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { pool, redisClient } from './config/database';
import { authRouter } from './routes/auth';
import { settingsRouter } from './routes/settings';
import { departmentsRouter } from './routes/departments';
import { semestersRouter } from './routes/semesters';
import { subjectsRouter } from './routes/subjects';
import { studentsRouter } from './routes/students';
import { instructorsRouter } from './routes/instructors';
import { offeringsRouter } from './routes/offerings';
import { schedulesRouter } from './routes/schedules';
import { enrollmentsRouter } from './routes/enrollments';
import { gradesRouter } from './routes/grades';
import { attendanceRouter } from './routes/attendance';

export const app = express();

app.use(helmet());
app.use(
  cors({
    origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', async (_req: Request, res: Response) => {
  let dbStatus = 'ok';
  let redisStatus = 'ok';

  try {
    await pool.query('SELECT 1');
  } catch {
    dbStatus = 'error';
  }

  try {
    if (!redisClient.isOpen) {
      redisStatus = 'disconnected';
    } else {
      await redisClient.ping();
    }
  } catch {
    redisStatus = 'error';
  }

  const healthy = dbStatus === 'ok' && redisStatus === 'ok';
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    services: {
      postgres: dbStatus,
      redis: redisStatus,
    },
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/departments', departmentsRouter);
app.use('/api/semesters', semestersRouter);
app.use('/api/subjects', subjectsRouter);
app.use('/api/students', studentsRouter);
app.use('/api/instructors', instructorsRouter);
app.use('/api/offerings', offeringsRouter);
app.use('/api/schedules', schedulesRouter);
app.use('/api/enrollments', enrollmentsRouter);
app.use('/api/grades', gradesRouter);
app.use('/api/attendance', attendanceRouter);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

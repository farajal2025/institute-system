import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const schedulesRouter = Router();

const classroomSchema = z.object({
  code: z.string().min(1).max(30),
  nameAr: z.string().min(2).max(100),
  capacity: z.coerce.number().int().min(1).max(1000).default(30),
  roomType: z.enum(['lecture', 'lab', 'hall']).default('lecture'),
});

const scheduleSchema = z.object({
  offeringId: z.string().uuid(),
  classroomId: z.string().uuid().nullable().optional(),
  day: z.enum(['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday']),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  endTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
});

// GET /api/schedules/classrooms
schedulesRouter.get('/classrooms', authenticate, async (_req: Request, res: Response) => {
  try {
    const result = await pool.query('SELECT * FROM classrooms ORDER BY code ASC');
    res.json({ classrooms: result.rows });
  } catch (err) {
    console.error('List classrooms error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/schedules/classrooms (Admin / Registrar)
schedulesRouter.post('/classrooms', authenticate, requireRole('admin', 'registrar'), async (req: Request, res: Response) => {
  const parsed = classroomSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const d = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO classrooms (code, name_ar, capacity, room_type)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [d.code.toUpperCase(), d.nameAr, d.capacity, d.roomType]
    );
    res.status(201).json({ classroom: result.rows[0] });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Classroom code already exists' });
      return;
    }
    console.error('Create classroom error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/schedules?semesterId=&departmentId=&instructorId=
schedulesRouter.get('/', authenticate, async (req: Request, res: Response) => {
  const { semesterId, departmentId, instructorId } = req.query;
  const conditions: string[] = [];
  const params: any[] = [];

  if (semesterId) {
    params.push(semesterId);
    conditions.push(`co.semester_id = $${params.length}`);
  }
  if (departmentId) {
    params.push(departmentId);
    conditions.push(`sub.department_id = $${params.length}`);
  }
  if (instructorId) {
    params.push(instructorId);
    conditions.push(`co.instructor_id = $${params.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT sc.id, sc.day, sc.start_time, sc.end_time,
              co.id AS offering_id, co.section_code, co.semester_id,
              sub.code AS subject_code, sub.name_ar AS subject_name, sub.semester_number,
              c.code AS classroom_code, c.name_ar AS classroom_name,
              u.full_name AS instructor_name
       FROM schedules sc
       JOIN course_offerings co ON co.id = sc.offering_id
       JOIN subjects sub ON sub.id = co.subject_id
       LEFT JOIN classrooms c ON c.id = sc.classroom_id
       LEFT JOIN instructors i ON i.id = co.instructor_id
       LEFT JOIN users u ON u.id = i.user_id
       ${where}
       ORDER BY sc.day, sc.start_time ASC`,
      params
    );
    res.json({ schedules: result.rows });
  } catch (err) {
    console.error('List schedules error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/schedules (with classroom & instructor time-overlap conflict check)
schedulesRouter.post('/', authenticate, requireRole('admin', 'registrar', 'head_of_department'), async (req: Request, res: Response) => {
  const parsed = scheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { offeringId, classroomId, day, startTime, endTime } = parsed.data;
  if (endTime <= startTime) {
    res.status(400).json({ error: 'endTime must be after startTime' });
    return;
  }

  try {
    const offeringRes = await pool.query(
      'SELECT semester_id, instructor_id FROM course_offerings WHERE id = $1',
      [offeringId]
    );
    const offering = offeringRes.rows[0];
    if (!offering) {
      res.status(404).json({ error: 'Course offering not found' });
      return;
    }

    // 1) Classroom conflict check
    if (classroomId) {
      const roomConflict = await pool.query(
        `SELECT sc.id, sub.name_ar AS subject_name
         FROM schedules sc
         JOIN course_offerings co ON co.id = sc.offering_id
         JOIN subjects sub ON sub.id = co.subject_id
         WHERE co.semester_id = $1
           AND sc.classroom_id = $2
           AND sc.day = $3
           AND sc.start_time < $5::time
           AND sc.end_time > $4::time
         LIMIT 1`,
        [offering.semester_id, classroomId, day, startTime, endTime]
      );
      if (roomConflict.rows[0]) {
        res.status(409).json({
          error: `تعارض في القاعة مع مادة: ${roomConflict.rows[0].subject_name}`,
        });
        return;
      }
    }

    // 2) Instructor conflict check (if instructor is assigned)
    if (offering.instructor_id) {
      const instConflict = await pool.query(
        `SELECT sc.id, sub.name_ar AS subject_name
         FROM schedules sc
         JOIN course_offerings co ON co.id = sc.offering_id
         JOIN subjects sub ON sub.id = co.subject_id
         WHERE co.semester_id = $1
           AND co.instructor_id = $2
           AND sc.day = $3
           AND sc.start_time < $5::time
           AND sc.end_time > $4::time
         LIMIT 1`,
        [offering.semester_id, offering.instructor_id, day, startTime, endTime]
      );
      if (instConflict.rows[0]) {
        res.status(409).json({
          error: `تعارض في وقت عضو هيئة التدريس مع مادة: ${instConflict.rows[0].subject_name}`,
        });
        return;
      }
    }

    const result = await pool.query(
      `INSERT INTO schedules (offering_id, classroom_id, day, start_time, end_time)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [offeringId, classroomId ?? null, day, startTime, endTime]
    );
    res.status(201).json({ schedule: result.rows[0] });
  } catch (err) {
    console.error('Create schedule error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/schedules/:id
schedulesRouter.delete('/:id', authenticate, requireRole('admin', 'registrar', 'head_of_department'), async (req: Request, res: Response) => {
  try {
    const result = await pool.query('DELETE FROM schedules WHERE id = $1 RETURNING id', [req.params.id]);
    if (!result.rows[0]) {
      res.status(404).json({ error: 'Schedule slot not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    console.error('Delete schedule error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

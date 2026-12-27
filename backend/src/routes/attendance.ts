import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const attendanceRouter = Router();

const attendanceItemSchema = z.object({
  enrollmentId: z.string().uuid(),
  sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['present', 'absent', 'excused', 'late']),
  notes: z.string().max(300).optional(),
});

const bulkAttendanceSchema = z.object({
  sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  records: z.array(
    z.object({
      enrollmentId: z.string().uuid(),
      status: z.enum(['present', 'absent', 'excused', 'late']),
      notes: z.string().max(300).optional(),
    })
  ).min(1),
});

// POST /api/attendance (تسجيل حضور لطالب واحد)
attendanceRouter.post('/', authenticate, requireRole('admin', 'registrar', 'head_of_department', 'instructor'), async (req: Request, res: Response) => {
  const parsed = attendanceItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { enrollmentId, sessionDate, status, notes } = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO attendance (enrollment_id, session_date, status, notes, recorded_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (enrollment_id, session_date) DO UPDATE
       SET status = EXCLUDED.status,
           notes = EXCLUDED.notes,
           recorded_by = EXCLUDED.recorded_by
       RETURNING *`,
      [enrollmentId, sessionDate, status, notes ?? null, req.user!.userId]
    );
    res.status(200).json({ attendance: result.rows[0] });
  } catch (err) {
    console.error('Record attendance error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/attendance/bulk (تسجيل حضور دفعة واحدة لمحاضرة كاملة)
attendanceRouter.post('/bulk', authenticate, requireRole('admin', 'registrar', 'head_of_department', 'instructor'), async (req: Request, res: Response) => {
  const parsed = bulkAttendanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { sessionDate, records } = parsed.data;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const saved = [];
    for (const r of records) {
      const resItem = await client.query(
        `INSERT INTO attendance (enrollment_id, session_date, status, notes, recorded_by)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (enrollment_id, session_date) DO UPDATE
         SET status = EXCLUDED.status,
             notes = EXCLUDED.notes,
             recorded_by = EXCLUDED.recorded_by
         RETURNING *`,
        [r.enrollmentId, sessionDate, r.status, r.notes ?? null, req.user!.userId]
      );
      saved.push(resItem.rows[0]);
    }
    await client.query('COMMIT');
    res.status(200).json({ count: saved.length, records: saved });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Bulk attendance error:', err);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

// GET /api/attendance/offering/:offeringId?sessionDate=
attendanceRouter.get('/offering/:offeringId', authenticate, requireRole('admin', 'registrar', 'head_of_department', 'instructor'), async (req: Request, res: Response) => {
  const { sessionDate } = req.query;
  const params: any[] = [req.params.offeringId];
  let dateFilter = '';
  if (sessionDate) {
    params.push(sessionDate);
    dateFilter = `AND a.session_date = $2`;
  }
  try {
    const result = await pool.query(
      `SELECT a.id, a.session_date, a.status, a.notes,
              e.id AS enrollment_id, st.student_number, u.full_name AS student_name
       FROM enrollments e
       JOIN students st ON st.id = e.student_id
       LEFT JOIN users u ON u.id = st.user_id
       LEFT JOIN attendance a ON a.enrollment_id = e.id ${dateFilter}
       WHERE e.offering_id = $1 AND e.status <> 'dropped'
       ORDER BY a.session_date DESC NULLS LAST, st.student_number ASC`,
      params
    );
    res.json({ attendance: result.rows });
  } catch (err) {
    console.error('List offering attendance error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

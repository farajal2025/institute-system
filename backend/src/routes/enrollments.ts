import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const enrollmentsRouter = Router();

const enrollSchema = z.object({
  studentId: z.string().uuid(),
  offeringId: z.string().uuid(),
});

// GET /api/enrollments?studentId=&offeringId=&semesterId=
enrollmentsRouter.get('/', authenticate, async (req: Request, res: Response) => {
  const { studentId, offeringId, semesterId } = req.query;
  const conditions: string[] = [];
  const params: any[] = [];

  if (studentId) {
    params.push(studentId);
    conditions.push(`e.student_id = $${params.length}`);
  }
  if (offeringId) {
    params.push(offeringId);
    conditions.push(`e.offering_id = $${params.length}`);
  }
  if (semesterId) {
    params.push(semesterId);
    conditions.push(`co.semester_id = $${params.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT e.id, e.status, e.enrolled_at,
              st.id AS student_id, st.student_number, u_st.full_name AS student_name,
              co.id AS offering_id, co.section_code, co.semester_id,
              sub.code AS subject_code, sub.name_ar AS subject_name, sub.credit_units,
              sem.name_ar AS semester_name
       FROM enrollments e
       JOIN students st ON st.id = e.student_id
       LEFT JOIN users u_st ON u_st.id = st.user_id
       JOIN course_offerings co ON co.id = e.offering_id
       JOIN subjects sub ON sub.id = co.subject_id
       JOIN semesters sem ON sem.id = co.semester_id
       ${where}
       ORDER BY e.enrolled_at DESC`,
      params
    );
    res.json({ enrollments: result.rows });
  } catch (err) {
    console.error('List enrollments error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/enrollments (Admin / Registrar / Student)
enrollmentsRouter.post('/', authenticate, requireRole('admin', 'registrar', 'student'), async (req: Request, res: Response) => {
  const parsed = enrollSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { studentId, offeringId } = parsed.data;

  try {
    const capRes = await pool.query(
      `SELECT co.capacity,
              COUNT(e.id) FILTER (WHERE e.status = 'enrolled')::int AS current_count
       FROM course_offerings co
       LEFT JOIN enrollments e ON e.offering_id = co.id
       WHERE co.id = $1
       GROUP BY co.id`,
      [offeringId]
    );
    if (!capRes.rows[0]) {
      res.status(404).json({ error: 'Course offering not found' });
      return;
    }
    if (capRes.rows[0].current_count >= capRes.rows[0].capacity) {
      res.status(409).json({ error: 'الشعبة ممتلئة ولا توجد مقاعد متاحة' });
      return;
    }

    const result = await pool.query(
      `INSERT INTO enrollments (student_id, offering_id, status)
       VALUES ($1, $2, 'enrolled')
       RETURNING *`,
      [studentId, offeringId]
    );
    res.status(201).json({ enrollment: result.rows[0] });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'الطالب مسجل في هذه المادة مسبقاً' });
      return;
    }
    console.error('Create enrollment error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/enrollments/:id/drop (إسقاط مادة)
enrollmentsRouter.patch('/:id/drop', authenticate, requireRole('admin', 'registrar', 'student'), async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `UPDATE enrollments SET status = 'dropped' WHERE id = $1 RETURNING *`,
      [req.params.id]
    );
    if (!result.rows[0]) {
      res.status(404).json({ error: 'Enrollment not found' });
      return;
    }
    res.json({ enrollment: result.rows[0] });
  } catch (err) {
    console.error('Drop enrollment error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

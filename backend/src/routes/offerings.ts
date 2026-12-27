import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const offeringsRouter = Router();

const offeringSchema = z.object({
  subjectId: z.string().uuid(),
  semesterId: z.string().uuid(),
  sectionCode: z.string().min(1).max(20).default('A'),
  instructorId: z.string().uuid().nullable().optional(), // اختياري
  capacity: z.coerce.number().int().min(1).max(500).default(40),
});

const assignInstructorSchema = z.object({
  instructorId: z.string().uuid().nullable(),
});

// GET /api/offerings?semesterId=&departmentId=
offeringsRouter.get('/', authenticate, async (req: Request, res: Response) => {
  const { semesterId, departmentId } = req.query;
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

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT co.*,
              sub.code AS subject_code, sub.name_ar AS subject_name, sub.credit_units, sub.semester_number,
              sem.name_ar AS semester_name, sem.term, sem.academic_year,
              u.full_name AS instructor_name
       FROM course_offerings co
       JOIN subjects sub ON sub.id = co.subject_id
       JOIN semesters sem ON sem.id = co.semester_id
       LEFT JOIN instructors i ON i.id = co.instructor_id
       LEFT JOIN users u ON u.id = i.user_id
       ${where}
       ORDER BY sub.semester_number ASC, sub.code ASC, co.section_code ASC`,
      params
    );
    res.json({ offerings: result.rows });
  } catch (err) {
    console.error('List offerings error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/offerings (Admin / Registrar / Head of Department)
offeringsRouter.post('/', authenticate, requireRole('admin', 'registrar', 'head_of_department'), async (req: Request, res: Response) => {
  const parsed = offeringSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const d = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO course_offerings (subject_id, semester_id, section_code, instructor_id, capacity)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [d.subjectId, d.semesterId, d.sectionCode.toUpperCase(), d.instructorId ?? null, d.capacity]
    );
    res.status(201).json({ offering: result.rows[0] });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'This subject section is already offered in the selected semester' });
      return;
    }
    console.error('Create offering error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/offerings/:id/instructor (إسناد أو تغيير أو إلغاء الأستاذ لهذا الفصل فقط)
offeringsRouter.patch('/:id/instructor', authenticate, requireRole('admin', 'registrar', 'head_of_department'), async (req: Request, res: Response) => {
  const parsed = assignInstructorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  try {
    const result = await pool.query(
      'UPDATE course_offerings SET instructor_id = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [parsed.data.instructorId, req.params.id]
    );
    if (!result.rows[0]) {
      res.status(404).json({ error: 'Course offering not found' });
      return;
    }
    res.json({ offering: result.rows[0] });
  } catch (err) {
    console.error('Assign instructor error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const studentsRouter = Router();

const studentSchema = z.object({
  userId: z.string().uuid().nullable().optional(),
  studentNumber: z.string().min(3).max(40),
  departmentId: z.string().uuid(),
  specializationId: z.string().uuid().nullable().optional(),
  currentSemester: z.coerce.number().int().min(1).max(12).default(1),
  admissionYear: z.coerce.number().int().min(1990).max(2100).optional(),
  status: z.enum(['active', 'suspended', 'graduated', 'withdrawn']).default('active'),
});

// GET /api/students?departmentId=&status=&q=
studentsRouter.get('/', authenticate, requireRole('admin', 'registrar', 'head_of_department', 'instructor'), async (req: Request, res: Response) => {
  const { departmentId, status, q } = req.query;
  const conditions: string[] = [];
  const params: any[] = [];

  if (departmentId) {
    params.push(departmentId);
    conditions.push(`st.department_id = $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`st.status = $${params.length}`);
  }
  if (q) {
    params.push(`%${String(q).trim()}%`);
    conditions.push(`(st.student_number ILIKE $${params.length} OR u.full_name ILIKE $${params.length})`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT st.*, u.full_name, u.email, u.phone,
              d.name_ar AS department_name, sp.name_ar AS specialization_name
       FROM students st
       LEFT JOIN users u ON u.id = st.user_id
       JOIN departments d ON d.id = st.department_id
       LEFT JOIN specializations sp ON sp.id = st.specialization_id
       ${where}
       ORDER BY st.student_number ASC`,
      params
    );
    res.json({ students: result.rows });
  } catch (err) {
    console.error('List students error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/students (Admin / Registrar)
studentsRouter.post('/', authenticate, requireRole('admin', 'registrar'), async (req: Request, res: Response) => {
  const parsed = studentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const d = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO students (user_id, student_number, department_id, specialization_id, current_semester, admission_year, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [d.userId ?? null, d.studentNumber, d.departmentId, d.specializationId ?? null, d.currentSemester, d.admissionYear ?? null, d.status]
    );
    res.status(201).json({ student: result.rows[0] });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Student number already exists' });
      return;
    }
    console.error('Create student error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/students/:id (Admin / Registrar)
studentsRouter.put('/:id', authenticate, requireRole('admin', 'registrar'), async (req: Request, res: Response) => {
  const parsed = studentSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const d = parsed.data;
  try {
    const result = await pool.query(
      `UPDATE students
       SET department_id = COALESCE($1, department_id),
           specialization_id = COALESCE($2, specialization_id),
           current_semester = COALESCE($3, current_semester),
           admission_year = COALESCE($4, admission_year),
           status = COALESCE($5, status),
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [d.departmentId ?? null, d.specializationId ?? null, d.currentSemester ?? null, d.admissionYear ?? null, d.status ?? null, req.params.id]
    );
    if (!result.rows[0]) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }
    res.json({ student: result.rows[0] });
  } catch (err) {
    console.error('Update student error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
